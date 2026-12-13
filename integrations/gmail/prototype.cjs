'use strict';
// Contract prototype only. No fetch, OAuth endpoint, persistent storage or live credentials.
const scope='https://www.googleapis.com/auth/gmail.readonly';
function gmailPrototype({mode,transport,now=Date.now,nonce}){
  if(mode!=='mock'||transport?.fixture!==true||typeof nonce!=='function')throw Error('Live Gmail is unavailable. Approved server OAuth and data controls are required.');
  let pending=null,connection=null,epoch=0,retained=[];
  const same=(owner,stamp)=>connection?.owner===owner&&epoch===stamp;
  return {
    begin({owner,consent}){
      if(typeof owner!=='string'||!owner||consent!==true)throw Error('Separate Gmail consent is required.');
      if((connection&&connection.owner!==owner)||(pending&&pending.owner!==owner))throw Error('This Gmail connection belongs to another account.');
      const state=nonce();if(typeof state!=='string'||state.length<24)throw Error('A fresh unpredictable state is required.');
      epoch++;connection=null;retained=[];pending={owner,state,expires:now()+300000};
      return {mode:'mock',state,scopes:[scope],notice:'Fixture OAuth contract; no real authorization URL or mailbox access'};
    },
    async complete({owner,state,code}){
      const attempt=pending;pending=null;
      if(!attempt||attempt.owner!==owner||attempt.state!==state||now()>=attempt.expires||typeof code!=='string'||!code)throw Error('Expired or mismatched Gmail authorization.');
      const stamp=epoch,handle=await transport.exchange({code,scopes:[scope]});
      if(epoch!==stamp)throw Error('Gmail authorization was cancelled.');
      if(!handle||handle.fixture!==true||typeof handle.id!=='string')throw Error('Invalid fixture authorization.');
      connection={owner,handle:handle.id};return {mode:'mock',connected:true};
    },
    async read({owner,confirmRead,limit=10}){
      if(!connection||connection.owner!==owner||confirmRead!==true)throw Error('Authorize this mailbox read explicitly.');
      if(!Number.isSafeInteger(limit)||limit<1||limit>10)throw Error('Import at most ten selected fixture messages.');
      const stamp=epoch,handle=connection.handle;
      const messages=await transport.messages({handle,limit});
      if(!same(owner,stamp))throw Error('Gmail was disconnected. No messages retained.');
      if(!Array.isArray(messages)||messages.length>limit||messages.some(m=>m?.fixture!==true||typeof m.id!=='string'||typeof m.text!=='string'||m.text.length>60000))throw Error('Incompatible fixture messages.');
      retained=messages.map(m=>({...m}));return retained.map(m=>({...m,sourceKind:'gmail_mock'}));
    },
    async disconnect({owner}){
      if((connection&&connection.owner!==owner)||(pending&&pending.owner!==owner))throw Error('This Gmail connection belongs to another account.');
      const handle=connection?.handle;epoch++;pending=null;connection=null;const deleted=retained.length;retained=[];
      if(handle)await transport.revoke({handle});
      return {mode:'mock',connected:false,rawMessagesDeleted:deleted,notice:'Only fixture memory was used. Explicitly saved creator content is separate.'};
    },
    deleteImportedData({owner}){
      if((connection&&connection.owner!==owner)||(pending&&pending.owner!==owner))throw Error('This mailbox belongs to another account.');
      epoch++;const deleted=retained.length;retained=[];return {mode:'mock',rawMessagesDeleted:deleted};
    },
    status:()=>({mode:'mock',connected:!!connection,rawMessagesRetained:retained.length}),
  };
}
module.exports={scope,gmailPrototype};
