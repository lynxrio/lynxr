import test from 'node:test';
import assert from 'node:assert/strict';
import {feedbackEnvelope} from '../../shared/product';
test('general, billing and account feedback require consent and do not attach diagnostics implicitly',()=>{
 for(const category of ['general','billing','account'] as const){
  assert.equal(feedbackEnvelope({category,message:'Synthetic report',consent:true}).category,category);
  assert.throws(()=>feedbackEnvelope({category,message:'Synthetic report',consent:false}));
  assert.equal(feedbackEnvelope({category,message:'Synthetic report',consent:true,context:{build:'22'}}).context,undefined);
 }
});
test('feedback requires explicit consent and never implicitly attaches context',()=>{
 assert.throws(()=>feedbackEnvelope({category:'bug',message:'Bug',consent:false}));
 const result=feedbackEnvelope({category:'correction',message:'Correct this hook',consent:true,context:{generationId:'owned-id',modelVersion:'sk_secret'}});
 assert.equal(result.context,undefined);
 assert.equal(result.message,'Correct this hook');
});
test('feedback allowlists context, bounds content and ratings',()=>{
 const result=feedbackEnvelope({category:'rating',message:'Useful',rating:4,consent:true,includeContext:true,context:{stage:'script',platform:'ios',generationId:'owned-id',modelVersion:'sb_secret_bad',appVersion:'1.0.0',build:'16',email:'private@example.com',url:'https://secret'} as any});
 assert.deepEqual(result.context,{stage:'script',platform:'ios',generationId:'owned-id',appVersion:'1.0.0',build:'16'});
 assert.throws(()=>feedbackEnvelope({category:'rating',message:'x',rating:6,consent:true}));
 assert.throws(()=>feedbackEnvelope({category:'bug',message:'x'.repeat(2001),consent:true}));
});

import {mobileTransport} from '../src/client';
test('native transport admits only bounded consented feedback inserts', async()=>{
  const calls:string[]=[];
  const transport=mobileTransport('https://example.invalid',async(input)=>{calls.push(String(input));return new Response('',{status:201});});
  const row={id:'11111111-1111-4111-8111-111111111111',creator_id:'22222222-2222-4222-8222-222222222222',email:'',kind:'broken',page:'',message:JSON.stringify(feedbackEnvelope({consent:true,category:'bug',message:'Synthetic boundary fixture'}))};
  const url='https://example.invalid/rest/v1/lynxr_feedback';
  await transport(url,{method:'POST',body:JSON.stringify(row)});
  assert.equal(calls.length,1);
  for(const [target,method,body] of [[url,'GET',undefined],[url,'PATCH',JSON.stringify(row)],[url+'?select=*','POST',JSON.stringify(row)],[url,'POST',JSON.stringify({...row,media:'private'})],[url,'POST',JSON.stringify({...row,message:'{}'})],[url,'POST',JSON.stringify({...row,email:'private@example.invalid'})]] as const) {
    await assert.rejects(transport(target,{method,body}));
  }
  assert.equal(calls.length,1);
});
