import AVFoundation

/// Reversible export-only PCM processing. The imported/captured file is never changed.
enum StudioAudioRender {
  static func reader(_ asset: AVAsset) async throws -> (AVAssetReader, AVAssetReaderTrackOutput) {
    guard let track = try await asset.loadTracks(withMediaType:.audio).first else {throw StudioError("Audio track is unavailable.")}
    let reader = try AVAssetReader(asset:asset)
    let output = AVAssetReaderTrackOutput(track:track,outputSettings:[AVFormatIDKey:kAudioFormatLinearPCM,AVLinearPCMBitDepthKey:32,AVLinearPCMIsFloatKey:true,AVLinearPCMIsBigEndianKey:false,AVLinearPCMIsNonInterleaved:false,AVSampleRateKey:44100,AVNumberOfChannelsKey:1])
    guard reader.canAdd(output) else {throw StudioError("Audio processing is unavailable for this format.")};reader.add(output)
    guard reader.startReading() else {throw StudioError("Cannot open audio for processing.")};return (reader,output)
  }
  static func samples(_ buffer: CMSampleBuffer, _ body:(UnsafePointer<Float>,Int)throws->Void) throws {
    guard let block=CMSampleBufferGetDataBuffer(buffer) else {throw StudioError("Audio samples unavailable.")}
    var length=0;var pointer:UnsafeMutablePointer<Int8>?
    guard CMBlockBufferGetDataPointer(block,atOffset:0,lengthAtOffsetOut:nil,totalLengthOut:&length,dataPointerOut:&pointer)==kCMBlockBufferNoErr,let pointer=pointer else {throw StudioError("Audio samples unavailable.")}
    try body(UnsafeRawPointer(pointer).assumingMemoryBound(to:Float.self),length/MemoryLayout<Float>.size)
  }
  static func process(_ source:URL, destination:URL, gain:Double, gateDB:Double?, voiceEnhance:Bool = false, store:StudioStore, owner:String) async throws -> URL {
    let epoch=StudioAnalysis.snapshot()
    let asset=AVURLAsset(url:source)
    let (peakReader,peakOutput)=try await reader(asset);defer{peakReader.cancelReading()}
    var peak=0.0
    while let buffer=peakOutput.copyNextSampleBuffer(){try StudioAnalysis.checkpoint(store,owner,epoch);try samples(buffer){values,count in for i in 0..<count{let value=Double(values[i]);guard value.isFinite else{throw StudioError("Invalid audio sample.")};peak=max(peak,abs(value))}}}
    guard peakReader.status == .completed else{throw StudioError("Audio measurement interrupted.")}
    // Re-measure full-rate peak before boosting; the analysis proxy is never a clipping guarantee.
    let applied=min(gain,peak>0 ? 0.89/peak : 1)
    let format=AVAudioFormat(standardFormatWithSampleRate:44100,channels:1)!
    let writer=try AVAudioFile(forWriting:destination,settings:format.settings)
    let (audioReader,output)=try await reader(asset);defer{audioReader.cancelReading()}
    var detector=0.0,envelope=1.0
    // 1-pole high-pass (~85 Hz) and gentle presence emphasis state for optional voice clarity.
    var hpPrevIn=0.0,hpPrevOut=0.0,lpMid=0.0
    let hpAlpha=exp(-2.0*Double.pi*85.0/44100.0)
    let midAlpha=exp(-2.0*Double.pi*1800.0/44100.0)
    let threshold=gateDB.map{pow(10,$0/20)}
    while let sample=output.copyNextSampleBuffer(){
      try StudioAnalysis.checkpoint(store,owner,epoch)
      try samples(sample){values,count in
        guard count>0,let pcm=AVAudioPCMBuffer(pcmFormat:format,frameCapacity:AVAudioFrameCount(count)),let target=pcm.floatChannelData?[0] else{throw StudioError("Cannot prepare audio processing buffer.")};pcm.frameLength=AVAudioFrameCount(count)
        for i in 0..<count{
          let raw=Double(values[i]);guard raw.isFinite else{throw StudioError("Invalid audio sample.")}
          var value=raw
          if voiceEnhance {
            let hp=hpAlpha*(hpPrevOut+value-hpPrevIn)
            hpPrevIn=value;hpPrevOut=hp
            lpMid=midAlpha*lpMid+(1-midAlpha)*hp
            // Subtle high-mid presence lift (+20%) without harshness.
            value=hp+0.20*(hp-lpMid)
          }
          let magnitude=abs(value),coefficient=magnitude>detector ? exp(-1/(44100*0.005)) : exp(-1/(44100*0.08))
          detector=coefficient*detector+(1-coefficient)*magnitude
          let desired=threshold.map{detector < $0 ? 0.25 : 1.0} ?? 1
          let smoothing=desired>envelope ? exp(-1/(44100*0.005)) : exp(-1/(44100*0.12))
          envelope=smoothing*envelope+(1-smoothing)*desired
          var out=value*applied*envelope
          if voiceEnhance {
            // Soft-knee limiter keeping peaks safely below 0 dBFS.
            out=out*1.12
            if abs(out)>0.75 {
              let sign=out>=0 ? 1.0 : -1.0
              let excess=(abs(out)-0.75)/0.25
              out=sign*(0.75+0.20*tanh(excess))
            }
          }
          target[i]=Float(max(-0.98,min(0.98,out)))
        };try writer.write(from:pcm)
      }
    }
    guard audioReader.status == .completed else{throw StudioError("Audio processing interrupted. Original retained.")}
    try FileManager.default.setAttributes([.protectionKey:FileProtectionType.completeUntilFirstUserAuthentication],ofItemAtPath:destination.path)
    return destination
  }
}
