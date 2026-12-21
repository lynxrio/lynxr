'use strict';
// Server-side contract prototype. There is deliberately no live transport or credential input.
const {createHash}=require('node:crypto');
const permissions=Object.freeze({tiktok:['video.upload'],instagram:['instagram_business_basic','instagram_business_content_publish']});
const copy=v=>JSON.parse(JSON.stringify(v));
const identifier=v=>typeof v==='string'&&/^[A-Za-z0-9_.~-]{1,160}$/.test(v);
const instagramID=v=>typeof v==='string'&&/^\d{1,40}$/.test(v);
const publicPostID=v=>typeof v==='string'&&/^\d{1,40}$/.test(v)?v:Number.isSafeInteger(v)&&v>0?String(v):null;
const uploadHosts=new Set(['open-upload.tiktokapis.com','upload.us.tiktokapis.com']);
function uploadURL(raw){
  let url;try{url=new URL(raw);}catch{throw Error('Unsupported upload location.');}
  if(url.protocol!=='https:'||url.port||url.username||url.password||url.hash||!uploadHosts.has(url.hostname)||url.pathname!=='/video/')throw Error('Unsupported upload location.');
  return url.href;
}
function socialAdapters({mode,transport,currentOwner,nonce,now=Date.now,instagramVersion,mediaOrigins=[],onCheckpoint=()=>{}}){
  if(mode!=='mock'||transport?.fixture!==true||typeof currentOwner!=='function'||typeof nonce!=='function')throw Error('Live social publishing is unavailable.');
  let epoch=0;const pending=new Map(),accounts=new Map(),jobs=new Map(),usedStates=new Set();
  const owner=id=>{if(!identifier(id)||currentOwner()!==id)throw Error('Your account changed.');};
  const provider=p=>{if(!Object.hasOwn(permissions,p))throw Error('Unsupported provider.');};
  const key=(id,p)=>id+':'+p;
  const safeJob=j=>copy({mode:'mock',id:j.id,provider:j.provider,state:j.state,published:j.state==='published',mediaId:j.mediaId||null,transferredBytes:j.transferredBytes||0,totalBytes:j.totalBytes||null,notice:j.provider==='tiktok'?'Finish editing and choose privacy in TikTok. An inbox upload is not a public post.':'Container preparation is not publication. Explicit publication consent is required.'});
  const checkpoint=j=>{
    // Trusted server journal only. Never include caption, hosted URL or token-bearing upload URL.
    const receipt={version:1,id:j.id,owner:j.owner,provider:j.provider,accountId:j.accountId,state:j.state,remoteId:j.remoteId||null,mediaId:j.mediaId||null,transferredBytes:j.transferredBytes||0,totalBytes:j.totalBytes||null,sha256:j.sha256||null};
    if(onCheckpoint(copy(receipt))?.then)throw Error('The durable checkpoint must complete synchronously.');
    return receipt;
  };
  function account(id,p){owner(id);provider(p);const a=accounts.get(key(id,p));if(!a||a.expires<=now()||!permissions[p].every(s=>a.scopes.includes(s)))throw Error('Reconnect this account with the required publishing permissions.');return a;}
  function active(id,stamp){owner(id);if(epoch!==stamp)throw Error('Social connection changed. Check status before retrying.');}
  function job(id,jobId,p){owner(id);const j=jobs.get(key(id,jobId));if(!j||j.owner!==id||p&&j.provider!==p)throw Error('This upload belongs to another account or is missing.');return j;}
  function igURL(path){if(!/^v[0-9]{2}\.0$/.test(instagramVersion||''))throw Error('A reviewed Instagram API version is required.');return 'https://graph.instagram.com/'+instagramVersion+'/'+path;}
  async function request(id,a,url,method,body,stamp){
    active(id,stamp);let response;
    try{response=await transport.request({credentialRef:a.handle,url,method,body,redirect:'error'});}catch{throw Error('Provider response was not confirmed. Check status before retrying.');}
    active(id,stamp);return response;
  }
  return {
    mode:'mock',
    // Rehydration accepts only the server's allowlisted local journal, never client JSON.
    restore(receipt){
      const r=receipt||{},a=account(r.owner,r.provider);
      if(Object.keys(r).length!==11||r.version!==1||!identifier(r.id)||r.accountId!==a.accountId||!identifier(r.remoteId)||r.provider==='instagram'&&!/^\d{1,40}$/.test(r.remoteId)||!['processing','awaiting_creator','ready_to_publish','published','unknown','publish_unknown','failed'].includes(r.state)||r.mediaId!==null&&!publicPostID(r.mediaId)||r.state==='published'&&!publicPostID(r.mediaId)||r.sha256!==null&&!/^[a-f0-9]{64}$/.test(r.sha256)||r.totalBytes!==null&&(!Number.isSafeInteger(r.totalBytes)||r.totalBytes<1||r.totalBytes>64*1024*1024)||!Number.isSafeInteger(r.transferredBytes)||r.transferredBytes<0||r.transferredBytes>(r.totalBytes||0))throw Error('Invalid durable provider receipt.');
      const existing=jobs.get(key(r.owner,r.id));
      if(existing&&(existing.remoteId!==r.remoteId||existing.accountId!==r.accountId))throw Error('Operation identity conflict.');
      jobs.set(key(r.owner,r.id),{...copy(r)});return safeJob(r);
    },
    begin({ownerId,provider:p,consent}){
      owner(ownerId);provider(p);if(consent!==true)throw Error('Separate account connection consent is required.');
      const state=nonce();if(typeof state!=='string'||!/^[A-Za-z0-9_-]{32,128}$/.test(state)||usedStates.has(state))throw Error('Fresh unpredictable OAuth state is required.');
      usedStates.add(state);pending.set(state,{owner:ownerId,provider:p,expires:now()+300000});return {mode:'mock',state,scopes:[...permissions[p]],notice:'Fixture OAuth only; no provider authorization URL or account access'};
    },
    async complete({ownerId,provider:p,state,code}){
      owner(ownerId);provider(p);const attempt=pending.get(state);pending.delete(state);
      if(!attempt||attempt.owner!==ownerId||attempt.provider!==p||now()>=attempt.expires||typeof code!=='string'||!code)throw Error('Expired or mismatched authorization.');
      const stamp=epoch;let a;try{a=await transport.exchange({provider:p,code,scopes:[...permissions[p]]});}catch{throw Error('Account connection was not confirmed.');}active(ownerId,stamp);
      if(a?.fixture!==true||!identifier(a.accountId)||!identifier(a.handle)||!Array.isArray(a.scopes)||!permissions[p].every(s=>a.scopes.includes(s))||!Number.isFinite(a.expires)||a.expires<=now()||p==='instagram'&&(a.professional!==true||!/^\d{1,40}$/.test(a.accountId)))throw Error('Publishing permissions or professional account eligibility are missing.');
      accounts.set(key(ownerId,p),copy(a));return {mode:'mock',connected:true,provider:p,accountId:a.accountId};
    },
    connection({ownerId,provider:p}){try{const a=account(ownerId,p);return {mode:'mock',connected:true,accountId:a.accountId};}catch{owner(ownerId);return {mode:'mock',connected:false};}},
    async disconnect({ownerId,provider:p}){
      owner(ownerId);provider(p);epoch++;for(const [s,a]of pending)if(a.owner===ownerId&&a.provider===p)pending.delete(s);
      const a=accounts.get(key(ownerId,p));accounts.delete(key(ownerId,p));
      // Existing/ambiguous receipts remain available; revoking access cannot undo a remote upload.
      if(a)try{await transport.revoke({provider:p,credentialRef:a.handle});}catch{throw Error('Local access removed; provider revocation is not confirmed.');}
      return {mode:'mock',connected:false};
    },
    async uploadTikTok({ownerId,id,media,consent,onProgress}){
      const a=account(ownerId,'tiktok');if(consent!==true)throw Error('Confirm sending this video to your TikTok inbox.');
      if(!identifier(id))throw Error('A stable operation ID is required.');
      const previous=jobs.get(key(ownerId,id));if(previous){if(previous.provider!=='tiktok'||previous.sha256!==media?.sha256||previous.totalBytes!==media?.size)throw Error('Operation identity conflict.');return safeJob(previous);}
      if(media?.mime!=='video/mp4'||!Number.isSafeInteger(media.size)||media.size<1||media.size>64*1024*1024||!/^[a-f0-9]{64}$/.test(media.sha256||'')||typeof media.read!=='function')throw Error('This prototype supports whole MP4 uploads up to 64 MB only.');
      const j={id,owner:ownerId,provider:'tiktok',accountId:a.accountId,state:'initializing',totalBytes:media.size,transferredBytes:0,sha256:media.sha256};jobs.set(key(ownerId,id),j);const stamp=epoch;
      try{
        const bytes=await media.read();active(ownerId,stamp);if(!(bytes instanceof Uint8Array)||bytes.byteLength!==media.size||createHash('sha256').update(bytes).digest('hex')!==media.sha256)throw Error('Video changed. Original retained.');
        const init=await request(ownerId,a,'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/','POST',{source_info:{source:'FILE_UPLOAD',video_size:media.size,chunk_size:media.size,total_chunk_count:1}},stamp);
        if(init?.error?.code!=='ok'||!identifier(init?.data?.publish_id))throw Error('Upload initialization was not confirmed.');
        j.remoteId=init.data.publish_id;checkpoint(j);const url=uploadURL(init.data.upload_url);active(ownerId,stamp);
        j.state='uploading';const uploaded=await transport.upload({url,method:'PUT',redirect:'error',credentials:'omit',headers:{'Content-Type':'video/mp4','Content-Length':String(media.size),'Content-Range':'bytes 0-'+(media.size-1)+'/'+media.size},bytes,onProgress:count=>{
          active(ownerId,stamp);if(j.state!=='uploading'||!Number.isSafeInteger(count)||count<j.transferredBytes||count>media.size)throw Error('Upload byte progress was not confirmed.');j.transferredBytes=count;if(onProgress)onProgress({transferredBytes:count,totalBytes:media.size});
        }});active(ownerId,stamp);
        if(uploaded?.status!==201)throw Error('Upload transfer was not confirmed.');j.transferredBytes=media.size;j.state='processing';checkpoint(j);return safeJob(j);
      }catch{j.state='unknown';throw Error('Upload outcome is uncertain. Original retained; check status before starting another upload.');}
    },
    async prepareInstagram({ownerId,id,videoURL,caption='',consent,hostingConsent}){
      const a=account(ownerId,'instagram');if(consent!==true||hostingConsent!==true)throw Error('Confirm sending this video and its hosted copy to Instagram.');
      if(!identifier(id)||typeof caption!=='string'||caption.length>2200)throw Error('Invalid media request.');
      const previous=jobs.get(key(ownerId,id));if(previous){if(previous.provider!=='instagram'||previous.videoURL!==videoURL||previous.caption!==caption)throw Error('Operation identity conflict.');return safeJob(previous);}
      let url;try{url=new URL(videoURL);}catch{throw Error('Approved media hosting is unavailable.');}
      if(url.protocol!=='https:'||url.username||url.password||url.hash||url.port||!mediaOrigins.includes(url.origin)||/^\d|localhost$|\.local$|\.internal$/.test(url.hostname))throw Error('Approved media hosting is unavailable.');
      const endpoint=igURL(a.accountId+'/media'),j={id,owner:ownerId,provider:'instagram',accountId:a.accountId,state:'preparing',videoURL,caption};jobs.set(key(ownerId,id),j);const stamp=epoch;
      try{const result=await request(ownerId,a,endpoint,'POST',{media_type:'REELS',video_url:url.href,caption},stamp);if(!instagramID(result?.id))throw Error('Missing container.');j.remoteId=result.id;j.state='processing';checkpoint(j);return safeJob(j);}
      catch{j.state='unknown';throw Error('Container outcome is uncertain. Original retained; check status before retrying.');}
    },
    async status({ownerId,id}){
      const j=job(ownerId,id),a=account(ownerId,j.provider),stamp=epoch;if(!j.remoteId)return safeJob(j);
      const response=await request(ownerId,a,j.provider==='tiktok'?'https://open.tiktokapis.com/v2/post/publish/status/fetch/':igURL(j.remoteId+'?fields=status_code'),j.provider==='tiktok'?'POST':'GET',j.provider==='tiktok'?{publish_id:j.remoteId}:undefined,stamp);
      if(j.provider==='tiktok'){
        if(response?.error?.code!=='ok')throw Error('Status is unavailable; original retained.');
        const state=response.data?.status;
        if(state==='SEND_TO_USER_INBOX')j.state='awaiting_creator';else if(state==='FAILED')j.state='failed';
        else if(state==='PUBLISH_COMPLETE'&&Array.isArray(response.data?.publicaly_available_post_id)&&publicPostID(response.data.publicaly_available_post_id[0])){j.state='published';j.mediaId=publicPostID(response.data.publicaly_available_post_id[0]);}
        else if(['PROCESSING_UPLOAD','PROCESSING_DOWNLOAD'].includes(state))j.state='processing';else j.state='unknown';
      }else{
        const state=response?.status_code;
        if(!['FINISHED','ERROR','EXPIRED','PUBLISHED','IN_PROGRESS'].includes(state))throw Error('Status is unavailable; original retained.');
        if(state==='FINISHED'&&!['publishing','published','publish_unknown'].includes(j.state))j.state='ready_to_publish';
        else if(['ERROR','EXPIRED'].includes(state))j.state='failed';
        else if(state==='PUBLISHED'&&j.mediaId)j.state='published';
        else if(state==='PUBLISHED')j.state='publish_unknown';
        else if(state==='IN_PROGRESS'&&!['publishing','published','publish_unknown'].includes(j.state))j.state='processing';
      }
      checkpoint(j);return safeJob(j);
    },
    async publishInstagram({ownerId,id,confirmPublish}){
      const j=job(ownerId,id,'instagram'),a=account(ownerId,'instagram');if(confirmPublish!==true)throw Error('Confirm publishing this prepared video to Instagram.');
      if(j.state==='published')return safeJob(j);if(j.state!=='ready_to_publish')throw Error('Wait for a ready container; uncertain publication cannot be retried automatically.');
      j.state='publishing';checkpoint(j);const stamp=epoch;
      try{const response=await request(ownerId,a,igURL(a.accountId+'/media_publish'),'POST',{creation_id:j.remoteId},stamp);if(!instagramID(response?.id))throw Error('Missing publication receipt.');j.mediaId=response.id;j.state='published';checkpoint(j);return safeJob(j);}
      catch{j.state='publish_unknown';throw Error('Publication was not confirmed. Check the destination account before retrying.');}
    },
    receipt({ownerId,id}){return safeJob(job(ownerId,id));},
  };
}
module.exports={permissions,uploadURL,socialAdapters};
