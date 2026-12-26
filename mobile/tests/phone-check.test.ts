import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {HeldError,holdMessage,holdOf,phoneCheck,proHelps,type Answer,type Parts} from '../src/phone-check';
import {mobileTransport} from '../src/client';
import {registrationError,signUpTurnedAway} from '../src/registration';
import {parseAllowance} from '../../shared/product';
const ok=(state:string):Answer=>({status:200,body:{state}});
function fixture(answers:(Answer|Error)[],change:Partial<Parts>&{holds?:unknown[]}={}){
 const sent:object[]=[],kept=new Set<string>();let made=0;const holds=[...change.holds??[]];
 const it=phoneCheck({ask:async(_,body)=>{sent.push(body);const a=answers.shift();if(!a)throw Error('asked too often');if(a instanceof Error)throw a;return a;},token:async()=>'dG9rZW4'+ ++made,
  settled:{get:async o=>kept.has(o),set:async o=>{kept.add(o);}},allowance:async()=>{if(!holds.length)throw Error('offline');return holds.length>1?holds.shift():holds[0];},...change},50);
 return {it,sent,kept,made:()=>made};
}
test('a phone that was not checked sends two different tokens, and the answer is final for that account only',async()=>{
 const f=fixture([ok('needed'),ok('fresh'),ok('used')]);
 assert.equal(await f.it.check('a'),true);assert.deepEqual(f.sent,[{},{token:'dG9rZW41',token2:'dG9rZW42'}]);assert.deepEqual([...f.kept],['a']);
 assert.equal(await f.it.check('a'),true);assert.equal(f.sent.length,2);
 assert.equal(await f.it.check('b'),true);assert.equal(f.sent.length,3);assert.equal(f.made(),2);
});
test('refused tokens are replaced once, never sent twice, and then left alone',async()=>{
 const bad:Answer={status:400,body:{error:'bad_token'}};
 const f=fixture([ok('needed'),bad,ok('used')]);assert.equal(await f.it.check('a'),true);assert.deepEqual(f.sent,[{},{token:'dG9rZW41',token2:'dG9rZW42'},{token:'dG9rZW43',token2:'dG9rZW44'}]);
 const g=fixture([ok('needed'),bad,bad]);assert.equal(await g.it.check('a'),false);assert.equal(g.sent.length,3);assert.equal(g.kept.size,0);
});
test('no function yet, a busy one, no connection or no token changes nothing and is asked again next time',async()=>{
 for(const a of [{status:404,body:{code:'NOT_FOUND'}},{status:503,body:{error:'try_later'}},{status:401,body:null},{status:200,body:null},Error('offline')]){const f=fixture([a]);assert.equal(await f.it.check('a'),false);assert.equal(f.kept.size,0);assert.equal(f.made(),0);}
 const f=fixture([ok('needed')],{token:async()=>null});assert.equal(await f.it.check('a'),false);assert.equal(f.sent.length,1);
 const twice=fixture([ok('needed')],{token:async()=>'dG9rZW4='});assert.equal(await twice.it.check('a'),false);assert.equal(twice.sent.length,1);
 let left=1;const half=fixture([ok('needed')],{token:async()=>left-->0?'dG9rZW4=':null});assert.equal(await half.it.check('a'),false);assert.equal(half.sent.length,1);
});
test('two asks at once are one',async()=>{const f=fixture([ok('used')]);assert.deepEqual(await Promise.all([f.it.check('a'),f.it.check('a')]),[true,true]);assert.equal(f.sent.length,1);});
test('a server without holds, one it does not know, and one that cannot be read all let a script through',async()=>{
 for(const holds of [[{used:0}],[{hold:null}],[{hold:'later_idea'}],[]]){const f=fixture([],{holds});await f.it.clear('a');assert.equal(f.sent.length,0);}
 await fixture([],{allowance:()=>new Promise(()=>{})}).it.clear('a');
});
test('an unchecked phone is checked first, even if it was settled before, and only then is anything said',async()=>{
 const f=fixture([ok('needed'),ok('fresh')],{holds:[{hold:'phone_unchecked'},{hold:null}]});f.kept.add('a');await f.it.clear('a');assert.equal(f.sent.length,2);
 const used=fixture([ok('needed'),ok('used')],{holds:[{hold:'phone_unchecked'},{hold:'phone_used'}]});
 await assert.rejects(used.it.clear('a'),(e:unknown)=>e instanceof HeldError&&e.hold==='phone_used'&&proHelps(e.hold));
 await assert.rejects(fixture([Error('offline')],{holds:[{hold:'phone_unchecked'}]}).it.clear('a'),{message:holdMessage.phone_unchecked});
 await assert.rejects(fixture([],{holds:[{hold:'paused'}]}).it.clear('a'),{message:holdMessage.paused});
 assert.equal(proHelps('paused'),false);assert.equal(proHelps('phone_unchecked'),false);
});
test('the allowance is read with and without a hold',()=>{
 const base={used:0,granted:3,period_days:7,used_24h:0,daily_max:0,plan:'free',features:[],next_room_at:null};
 assert.equal(holdOf(parseAllowance(base)),null);assert.equal(holdOf(parseAllowance({...base,hold:'free_used'})),'free_used');assert.equal(holdOf(parseAllowance({...base,hold:null})),null);
});
test('only this one function can be called, with nothing or two tokens',async()=>{
 const seen:string[]=[],request=mobileTransport('https://example.invalid',async input=>{seen.push(String(input));return Response.json({state:'needed'});}),at='https://example.invalid/functions/v1/phone-check',one='YWJj+/'.repeat(4)+'==',two='ZGVm'.repeat(6);
 for(const body of ['{}',`{"token":"${one}","token2":"${two}"}`])await request(at,{method:'POST',body});assert.equal(seen.length,2);
 for(const [url,init] of [[at,{method:'GET'}],[at,{method:'POST'}],[at+'?a=1',{method:'POST',body:'{}'}],[at,{method:'POST',body:'{"token":""}'}],[at,{method:'POST',body:`{"token":"${one}"}`}],[at,{method:'POST',body:`{"token":"${one}","token2":"${one}"}`}],[at,{method:'POST',body:`{"token":"${one}","token2":"a b"}`}],[at,{method:'POST',body:'{"token":"a b"}'}],[at,{method:'POST',body:`{"token":"${one}","token2":"${two}","owner":"x"}`}],[at,{method:'POST',body:'[]'}],['https://example.invalid/functions/v1/other',{method:'POST',body:'{}'}],['https://other.invalid/functions/v1/phone-check',{method:'POST',body:'{}'}]] as const)
  await assert.rejects(request(url,init),/outside the mobile contract/);
 assert.equal(seen.length,2);
});
test('the two sign-up answers get through and nothing else the server says does',()=>{
 assert.equal(registrationError(403,'hook_error',"Temporary email addresses don't work here. Use your regular email."),'Temporary email addresses don’t work here. Use your regular email.');
 assert.equal(registrationError(429,'','Too many new accounts from this connection. Try again later.'),'Too many new accounts from this connection. Try again later.');
 assert.match(registrationError(429,'over_request_rate_limit','Too many requests'),/Wait a minute/);
 assert.equal(signUpTurnedAway('Something private'),null);assert.equal(signUpTurnedAway(undefined),null);
});
test('the token is never kept, shown or logged',()=>{
 for(const file of ['../src/phone.ts','../src/phone-check.ts'])assert.doesNotMatch(readFileSync(new URL(file,import.meta.url),'utf8'),/console\.|analytics|setItem\([^)]*token/);
});
