/* Secret-free, owner-RPC evidence projection shared by browser and native. No IO. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();else root.LynxrSocialEvidence=factory();
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const fields=['id','create_time','share_url','video_description','duration','title','view_count','like_count','comment_count','share_count'];
  const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const keys=(v,names)=>object(v)&&Object.keys(v).length===names.length&&Object.keys(v).every(k=>names.includes(k));
  const count=v=>v===null||Number.isSafeInteger(v)&&v>=0;
  const date=v=>typeof v==='string'&&v.length<=40&&/^\d{4}-\d{2}-\d{2}T.+(Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
  function parseEvidence(raw){
    const fail=()=>{throw Error('Connected account evidence is incompatible. Refresh or update Lynxr.');};
    if(!keys(raw,['version','accounts'])||raw.version!==1||!Array.isArray(raw.accounts)||raw.accounts.length>20)fail();
    const accounts=new Set();
    return raw.accounts.map(a=>{
      if(!keys(a,['platform','handle','snapshot'])||a.platform!=='tiktok'||typeof a.handle!=='string'||!/^[a-z0-9._]{1,30}$/.test(a.handle)||accounts.has(a.platform+':'+a.handle))fail();
      accounts.add(a.platform+':'+a.handle);
      const s=a.snapshot,c=s?.coverage,p=s?.account;
      if(!keys(s,['version','provider','observedAt','account','videos','coverage'])||s.version!==1||s.provider!=='tiktok_display_v2'||!date(s.observedAt)||!keys(p,['followers','following','likes','publicVideos'])||!Object.values(p).every(count)||!Array.isArray(s.videos)||s.videos.length>100)fail();
      if(!keys(c,['scope','limit','pages','hasMore','fields','statisticsAuthorized'])||c.scope!=='authorized_account_public_videos'||c.limit!==100||!Number.isSafeInteger(c.pages)||c.pages<1||c.pages>5||typeof c.hasMore!=='boolean'||typeof c.statisticsAuthorized!=='boolean'||!Array.isArray(c.fields)||c.fields.length!==fields.length||c.fields.some((f,i)=>f!==fields[i])||!c.statisticsAuthorized&&Object.values(p).some(v=>v!==null))fail();
      const ids=new Set();
      for(const v of s.videos){
        if(!keys(v,['id','url','caption','publishedAt','durationSeconds','views','likes','comments','shares'])||typeof v.id!=='string'||!/^\d{1,32}$/.test(v.id)||ids.has(v.id)||v.caption!==null&&(typeof v.caption!=='string'||v.caption.length>5000)||v.publishedAt!==null&&!date(v.publishedAt)||v.durationSeconds!==null&&(!Number.isFinite(v.durationSeconds)||v.durationSeconds<0||v.durationSeconds>86400)||['views','likes','comments','shares'].some(k=>!count(v[k])))fail();
        ids.add(v.id);
        if(v.url!==null){
          if(typeof v.url!=='string')fail();
          let u;try{u=new URL(v.url);}catch{fail();}
          if(u.protocol!=='https:'||u.hostname!=='www.tiktok.com'||u.username||u.password||u.port||u.search||u.hash||!new RegExp('^/@[^/]+/video/'+v.id+'/?$').test(u.pathname))fail();
        }
      }
      // Return a detached allowlisted tree; never forward the original response.
      return JSON.parse(JSON.stringify(a));
    });
  }
  return Object.freeze({parseEvidence});
});
