"""Prepare licensed speech fixtures for the actual native Studio exporter, not an alternate renderer.

Uses the existing local MLX Whisper implementation/model, never hosted inference.
The untouched interview and separate POV reference remain retained with their licenses.
"""
from pathlib import Path
import hashlib
import json
import os
import subprocess
import time
import uuid

BASE = Path(__file__).resolve().parent
SOURCE = BASE / 'source_media/wikimania_interview_part_one.webm'
OUTPUT = BASE / 'source_media' / ('creator_native_attempt_' + uuid.uuid4().hex)
MODEL = 'mlx-community/whisper-small-mlx'


def main():
    os.environ['HF_HUB_OFFLINE'] = '1'
    os.environ['TRANSFORMERS_OFFLINE'] = '1'
    import mlx_whisper
    OUTPUT.mkdir(parents=True, exist_ok=True)
    clips = []
    for index, (start, end) in enumerate([(270, 295), (330, 355)]):
        clip = OUTPUT / f'creator-{index + 1}.mp4'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(start), '-i', str(SOURCE), '-t', str(end-start), '-map', '0:v:0', '-map', '0:a:0', '-c:v', 'libx264', '-preset', 'fast', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', str(clip)], check=True)
        began = time.monotonic()
        result = mlx_whisper.transcribe(str(clip), path_or_hf_repo=MODEL, word_timestamps=True, verbose=False)
        if result.get('language') != 'en':
            raise RuntimeError('This fixture is not recognized as English; do not force an English transcript or claim caption acceptance.')
        cues = []
        for segment in result.get('segments', []):
            for word in segment.get('words', []):
                a, b, text = float(word['start']), min(25., float(word['end'])), str(word['word']).strip()
                if not text or b <= a:
                    continue
                if cues and a < cues[-1]['end']:
                    a = cues[-1]['end']
                if b <= a:
                    continue
                last = cues[-1] if cues else None
                if last and a-last['end'] < .5 and b-last['start'] <= 2.5 and len(last['text'].split()) < 6 and len(last['text']+' '+text) <= 180:
                    last['text'] += ' '+text
                    last['end'] = b
                else:
                    cues.append({'start': a, 'end': b, 'text': text})
        assert cues, 'No actual speech was recognized; do not fabricate captions.'
        (OUTPUT / f'creator-{index+1}-raw-transcript.json').write_text(json.dumps(result, indent=2)+'\n')
        clips.append({'file': clip.name, 'sha256': hashlib.sha256(clip.read_bytes()).hexdigest(), 'sourceRange': [start, end], 'speech': {'engine': 'local_mlx_whisper_small', 'locale': 'en-US', 'cues': cues}, 'transcriptionProcessingSeconds': time.monotonic()-began})
    (OUTPUT / 'creator-fixtures.json').write_text(json.dumps({'version': 1, 'sourceSHA256': hashlib.sha256(SOURCE.read_bytes()).hexdigest(), 'source': 'https://commons.wikimedia.org/wiki/File:Wikimania_2014_Interview_-_Part_One_(CC-BY-SA).webm', 'author': 'Nkansah Rexford', 'license': 'CC BY 3.0', 'licenseURL': 'https://creativecommons.org/licenses/by/3.0/', 'changes': 'Two continuous 25-second excerpts, H.264/AAC re-encoding; local machine transcription. No generated speech or manually authored captions.', 'hostedInferenceCalls': 0, 'clips': clips}, indent=2)+'\n')
    print('Two real speech fixtures prepared for native Studio; no final export or UI acceptance claimed.')


if __name__ == '__main__':
    main()
