const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const P=require('../../shared/product');
const now='2026-12-13T01:00:00Z',url='https://www.instagram.com/reel/CDUMkliABpa/';
const request={id:'request-a',url,brandId:'brand',consent:true};
const fixture=()=>({unknown:{provenance:'retained'},brands:[{id:'brand',name:'Fixture'}],library:[],adaptations:[]});
test('web/native intake uses the existing worker link-shape fixtures',()=>{
  const browser={URL};vm.runInNewContext(fs.readFileSync(require.resolve('../../shared/product'),'utf8'),browser);
  for(const c of require('../../pipeline/link_shapes.json')) {
    assert.equal(P.generationLinkShape(c.url),c.expect==='off_platform' ? 'page' : c.expect,c.why);
    assert.equal(browser.LynxrProduct.generationLinkShape(c.url),c.expect==='off_platform' ? 'page' : c.expect,c.why);
    if(c.expect==='ok') assert.equal(P.generationLinkShape(P.generationVideoUrl(c.url)),'ok',c.why);
    else assert.throws(()=>P.generationVideoUrl(c.url),c.why);
  }
  for(const raw of ['https://instagram.com.evil.invalid/reel/CDUMkliABpa/','https://name:secret@instagram.com/reel/CDUMkliABpa/',url+' '+url,'file:///a'])assert.throws(()=>P.generationVideoUrl(raw));
  assert.equal(P.generationVideoUrl('instagram.com/reels/CDUMkliABpa/?tracking=removed'),url);
  assert.equal(P.generationVideoUrl('http://instagram.com/reel/CDUMkliABpa/'),url);
});
test('generation queue preserves unknown data and creates worker-readable owner content only',()=>{
  const before=fixture(),next=P.queueCreatorGeneration(before,request,now);
  assert.equal(before.adaptations.length,0);assert.equal(next.created,true);assert.deepEqual(next.data.unknown,before.unknown);
  const job=next.data.adaptations[0];assert.equal(job.status,'queued');assert.equal(job.brandId,'brand');assert.equal(job.sourceUrl,url);
  assert.equal(job.generationRequest.consent,'content-processing-v1');assert.equal(next.data.library[0].id,job.libraryId);
  assert.equal(Object.hasOwn(job,'userId'),false);assert.equal(Object.hasOwn(job,'allowance'),false);
});
test('lost-response retry is idempotent after worker completion; conflicting reuse fails',()=>{
  const first=P.queueCreatorGeneration(fixture(),request,now);first.data.adaptations[0].status='done';
  const retry=P.queueCreatorGeneration(first.data,request,now);assert.equal(retry.created,false);assert.equal(retry.id,'request-a');assert.equal(retry.data.adaptations.length,1);
  for(const changed of [{url:'https://www.instagram.com/reel/Other123456/'},{brandId:null}])assert.throws(()=>P.queueCreatorGeneration(first.data,{...request,...changed},now),/different submission/);
  const trashed=structuredClone(first.data);trashed.trash=trashed.adaptations;trashed.adaptations=[];
  assert.throws(()=>P.queueCreatorGeneration(trashed,request,now),/moved to Trash/);
});
test('source/brand duplicates return the prior job; original and another owned brand remain distinct',()=>{
  const first=P.queueCreatorGeneration(fixture(),request,now);
  const duplicate=P.queueCreatorGeneration(first.data,{...request,id:'request-b',url:url+'?x=1'},now);
  assert.equal(duplicate.created,false);assert.equal(duplicate.id,'request-a');
  const original=P.queueCreatorGeneration(first.data,{...request,id:'request-original',brandId:null},now);
  assert.equal(original.created,true);assert.equal(original.data.library.length,1);assert.equal(original.data.adaptations[0].brandId,null);
});
test('missing consent, foreign brand/library, malformed collections and unsafe IDs fail closed',()=>{
  for(const patch of [{consent:false},{brandId:'foreign'},{libraryId:'foreign'},{id:'../bad'},{brandId:false}])
    assert.throws(()=>P.queueCreatorGeneration(fixture(),{...request,...patch},now));
  assert.throws(()=>P.queueCreatorGeneration({...fixture(),adaptations:{private:'keep'}},request,now),/incompatible/);
});
