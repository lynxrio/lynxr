(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./product'));else root.LynxrCreatorSources=factory(root.LynxrProduct);})(typeof globalThis==='object'?globalThis:this,function(P){
 'use strict';
 const object=v=>v&&typeof v==='object'&&!Array.isArray(v),clone=v=>JSON.parse(JSON.stringify(v));
 function states(data){
  const s=data.sourceStates;if(s==null)return {version:1,items:{}};
  if(!object(s)||s.version!==1||!object(s.items))throw Error('Saved source actions need a newer version of Lynxr.');
  return clone(s);
 }
 function sourceState(data,id){const item=states(data).items[id];return ['saved','dismissed'].includes(item?.state)?item.state:null;}
 function setSourceState(data,id,state,now){
  if(!['saved','dismissed',null].includes(state)||typeof now!=='string'||!Number.isFinite(Date.parse(now))||!Array.isArray(data.library)||!data.library.some(l=>l?.id===id))throw Error('This source is no longer in your library. Refresh before saving.');
  const next=clone(data),s=states(data);
  if(state===null)delete s.items[id];else Object.defineProperty(s.items,id,{value:{state,updatedAt:now},enumerable:true,writable:true,configurable:true});
  next.sourceStates=s;return next;
 }
 function addSource(data,input,now){
  if(!object(data)||!object(input)||typeof input.id!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(input.id)||typeof now!=='string'||!Number.isFinite(Date.parse(now)))throw Error('Invalid saved source.');
  const url=P.generationVideoUrl(input.url),next=clone(data),library=Array.isArray(next.library)?next.library:[];
  const existing=library.find(l=>{try{return P.generationVideoUrl(l.url)===url;}catch{return false;}});
  if(existing)return {data:next,id:existing.id,created:false};
  if(library.some(l=>l?.id===input.id))throw Error('Source identity already exists. Refresh before saving.');
  const platform=new URL(url).hostname.includes('instagram')?'instagram':'tiktok';
  next.library=[...library,{id:input.id,url,canon:url,platform,addedAt:now}];
  return {data:next,id:input.id,created:true};
 }
 return Object.freeze({sourceState,setSourceState,addSource});
});
