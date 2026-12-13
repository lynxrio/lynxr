/* Shared campaign prototype. Pure data processing; no network, storage or model. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();else root.LynxrCampaign=factory();
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const fields=Object.freeze({brand:'Brand',product:'Product',compensation:'Compensation',deliverables:'Deliverables',deadline:'Deadline',mandatory:'Mandatory messaging',prohibited:'Prohibited claims',rights:'Usage rights',approval:'Approval requirements'});
  const labels={brand:'brand|company',product:'product',compensation:'compensation|payment|fee|budget',deliverables:'deliverables',deadline:'deadlines?|due date',mandatory:'mandatory messaging|required messaging|must include',prohibited:'prohibited claims|do not claim|must not include',rights:'usage rights|licensing',approval:'approval requirements|approval'};
  const kinds=Object.freeze({paid:'Paid sponsorship',gifted:'Gifted collaboration',affiliate:'Affiliate opportunity',brief:'Campaign brief',negotiation:'Negotiation',approval:'Approval request',suspicious:'Suspicious offer'});
  const rules={paid:/\b(?:paid sponsorship|paid collaboration|sponsorship fee)\b/ig,gifted:/\b(?:gifted|free product|product exchange)\b/ig,affiliate:/\b(?:affiliate|commission|referral code)\b/ig,brief:/\b(?:campaign brief|deliverables|mandatory messaging)\b/ig,negotiation:/\b(?:negotiate|negotiation|counteroffer|rate proposal)\b/ig,approval:/\b(?:approval request|approve the draft|approval required|for approval)\b/ig,suspicious:/\b(?:upfront fee|pay to participate|wire transfer|send your password|verification code|guaranteed income)\b/ig};
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
  const copy=v=>JSON.parse(JSON.stringify(v));
  const normalizePhrase=value=>value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const identity=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
  const text=(v,max)=>{if(typeof v!=='string'||v.length>max)throw Error('The brief contains an unsupported or oversized text field.');return v;};
  function sourceText(value){
    const s=text(value,60000);if(!s.trim())throw Error('Paste or upload a text brief first.');
    if(/(?:^|\n)\s*(?:password|api[ _-]?key|access[ _-]?token|refresh[ _-]?token|verification[ _-]?code|one[ -]?time[ _-]?code)\s*[:=]\s*\S/im.test(s)||/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(s))
      throw Error('Remove credentials or verification codes before importing a brief. Nothing has been saved.');
    return s;
  }
  async function analyzeBrief(input,sha256){
    if(!object(input)||!['manual_email','forwarded_brief','uploaded_text','gmail_mock'].includes(input.kind)||typeof sha256!=='function')throw Error('Unsupported brief source.');
    const body=sourceText(input.text),name=text(input.name||'Pasted brief',120),hash=await sha256(body);
    if(typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))throw Error('Couldn’t fingerprint the brief. Nothing has been saved.');
    const candidates={},warnings=[];
    for(const key of Object.keys(fields))candidates[key]=[];
    for(const line of body.matchAll(/[^\r\n]+/g)){
      for(const [key,aliases] of Object.entries(labels)){
        const match=line[0].match(new RegExp('^\\s*(?:'+aliases+')\\s*:\\s*(.+?)\\s*$','i'));
        if(!match)continue;
        if(match[1].length>4000||line[0].length>5000||candidates[key].length>=8){warnings.push('Some '+fields[key].toLowerCase()+' lines exceed prototype limits. Review the source manually.');continue;}
        candidates[key].push({value:match[1],quote:line[0],start:line.index,end:line.index+line[0].length,uncertainty:'Explicit label; meaning and sender unverified'});
      }
    }
    const classifications=[];
    for(const [kind,pattern] of Object.entries(rules)){
      pattern.lastIndex=0;const matches=[...body.matchAll(pattern)].filter(m=>!candidates.prohibited.some(c=>m.index>=c.start&&m.index<c.end)).slice(0,8);
      if(matches.length)classifications.push({kind,label:kinds[kind],evidence:matches.map(m=>({quote:m[0],start:m.index,end:m.index+m[0].length})),uncertainty:'Keyword candidate, not a verified offer'});
    }
    const missing=Object.keys(fields).filter(k=>!candidates[k].length);
    const ambiguous=Object.keys(fields).filter(k=>new Set(candidates[k].map(c=>c.value)).size>1);
    return {version:1,source:{kind:input.kind,name,sha256:hash,length:body.length},text:body,candidates,classifications,missing,ambiguous,warnings:[...new Set(warnings)]};
  }
  function initialValues(analysis){
    return Object.fromEntries(Object.keys(fields).map(k=>[k,analysis.candidates[k]?.length===1?analysis.candidates[k][0].value:'']));
  }
  async function confirmCampaign(analysis,review,now,sha256){
    if(!object(analysis)||analysis.version!==1||!object(review)||!identity(review.id)||!identity(review.ownerId)||!identity(review.brandId)||review.reviewed!==true||review.storageConsent!==true||!Number.isFinite(Date.parse(now)))
      throw Error('Review all fields, choose your brand and consent before saving the brief.');
    analysis=copy(analysis);review=copy(review);
    const checked=await analyzeBrief({kind:analysis.source?.kind,name:analysis.source?.name,text:analysis.text},sha256);
    if(checked.source.sha256!==analysis.source.sha256||JSON.stringify(checked.candidates)!==JSON.stringify(analysis.candidates)||JSON.stringify(checked.classifications)!==JSON.stringify(analysis.classifications))throw Error('Brief provenance changed. Analyze it again.');
    analysis=checked;
    if(!/^[a-f0-9]{64}$/.test(analysis.source?.sha256||'')||analysis.source.length!==analysis.text.length)throw Error('Brief provenance changed. Analyze it again.');
    const reviewedFields={};
    for(const k of Object.keys(fields)){
      const value=text(review.values?.[k],4000).trim();const evidence=analysis.candidates[k];
      if(!Array.isArray(evidence)||evidence.length>8||evidence.some(e=>!Number.isSafeInteger(e.start)||!Number.isSafeInteger(e.end)||e.start<0||e.end>analysis.text.length||analysis.text.slice(e.start,e.end)!==e.quote))throw Error('Brief evidence changed. Analyze it again.');
      reviewedFields[k]={value,origin:evidence.some(e=>e.value===value)?'source_quote':'creator_edit',evidence:copy(evidence),reviewed:true};
    }
    return {version:1,id:review.id,ownerId:review.ownerId,brandId:review.brandId,state:'creator_confirmed_brief',source:copy(analysis.source),fields:reviewedFields,classifications:copy(analysis.classifications),missing:Object.keys(fields).filter(k=>!reviewedFields[k].value),ambiguous:copy(analysis.ambiguous),warnings:copy(analysis.warnings),confirmedAt:now};
  }
  function validateCampaign(c,owner){
    if(!object(c)||c.version!==1||!identity(c.id)||c.ownerId!==owner||!identity(owner)||!identity(c.brandId)||c.state!=='creator_confirmed_brief'||!object(c.source)||!/^[a-f0-9]{64}$/.test(c.source.sha256||'')||!Number.isSafeInteger(c.source.length)||c.source.length<1||c.source.length>60000||!object(c.fields))throw Error('This campaign is incompatible or belongs to another account.');
    if(own(c.source,'text')||own(c,'text'))throw Error('Raw source text must not be stored in the cloud campaign.');
    if(!['manual_email','forwarded_brief','uploaded_text','gmail_mock'].includes(c.source.kind)||typeof c.source.name!=='string'||c.source.name.length>120||!Number.isFinite(Date.parse(c.confirmedAt)))throw Error('Campaign source metadata is incompatible.');
    for(const key of ['missing','ambiguous'])if(!Array.isArray(c[key])||new Set(c[key]).size!==c[key].length||c[key].some(k=>!own(fields,k)))throw Error('Campaign missing/conflicting fields are incompatible.');
    if(!Array.isArray(c.warnings)||c.warnings.length>20||c.warnings.some(w=>typeof w!=='string'||w.length>500)||!Array.isArray(c.classifications)||c.classifications.length>7)throw Error('Campaign classifications are incompatible.');
    for(const item of c.classifications){
      if(!object(item)||!own(kinds,item.kind)||item.label!==kinds[item.kind]||typeof item.uncertainty!=='string'||!Array.isArray(item.evidence)||item.evidence.length>8)throw Error('Campaign classification evidence is incompatible.');
      for(const span of item.evidence)if(!object(span)||typeof span.quote!=='string'||!Number.isSafeInteger(span.start)||!Number.isSafeInteger(span.end)||span.start<0||span.end>c.source.length||span.end-span.start!==span.quote.length)throw Error('Campaign classification span is incompatible.');
    }

    for(const k of Object.keys(fields)){
      const f=c.fields[k];if(!object(f)||f.reviewed!==true||!['source_quote','creator_edit'].includes(f.origin)||!Array.isArray(f.evidence)||f.evidence.length>8)throw Error('Review the campaign fields again.');text(f.value,4000);
      for(const e of f.evidence)if(!object(e)||typeof e.value!=='string'||e.value.length>4000||typeof e.uncertainty!=='string'||typeof e.quote!=='string'||e.quote.length>5000||!Number.isSafeInteger(e.start)||!Number.isSafeInteger(e.end)||e.start<0||e.end>c.source.length||e.end-e.start!==e.quote.length)throw Error('Campaign evidence is incompatible.');
    }
    if(JSON.stringify([...c.missing].sort())!==JSON.stringify(Object.keys(fields).filter(k=>!c.fields[k].value.trim()).sort()))throw Error('Campaign missing conditions changed. Review the brief.');
    return c;
  }
  function collection(data,key){const list=data[key]??[];if(!Array.isArray(list)||list.some(x=>!object(x)||typeof x.id!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(x.id))||new Set(list.map(x=>x.id)).size!==list.length)throw Error('The workspace collection is incompatible. Existing data retained.');return list;}
  function canonical(v){return Array.isArray(v)?v.map(canonical):object(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;}
  const spanView=e=>Object.fromEntries(['value','quote','start','end','uncertainty'].filter(k=>own(e,k)).map(k=>[k,e[k]]));
  function reviewMatches(expected,actual){
    try {validateCampaign(expected,expected.ownerId);validateCampaign(actual,expected.ownerId);}catch{return false;}
    const projection=c=>({version:c.version,id:c.id,ownerId:c.ownerId,brandId:c.brandId,state:c.state,confirmedAt:c.confirmedAt,missing:c.missing,ambiguous:c.ambiguous,warnings:c.warnings,
      source:Object.fromEntries(['kind','name','sha256','length'].map(k=>[k,c.source[k]])),
      fields:Object.fromEntries(Object.keys(fields).map(k=>[k,{value:c.fields[k].value,origin:c.fields[k].origin,reviewed:c.fields[k].reviewed,evidence:c.fields[k].evidence.map(spanView)}])),
      classifications:c.classifications.map(item=>({kind:item.kind,label:item.label,uncertainty:item.uncertainty,evidence:item.evidence.map(spanView)}))});
    return JSON.stringify(canonical(projection(expected)))===JSON.stringify(canonical(projection(actual)));
  }
  const mergeSpans=(before=[],after=[])=>after.map(span=>({...before.find(e=>e.start===span.start&&e.end===span.end&&e.quote===span.quote),...span}));
  function saveCampaign(document,campaign,owner){
    validateCampaign(campaign,owner);if(!object(document))throw Error('Workspace is unavailable.');
    const next=copy(document),brands=collection(next,'brands');if(!brands.some(b=>b.id===campaign.brandId))throw Error('Choose an existing brand from your workspace.');
    const campaigns=collection(next,'campaigns'),existing=campaigns.find(c=>c.id===campaign.id);
    if(existing&&(existing.ownerId!==owner||existing.version!==1||existing.source?.sha256!==campaign.source.sha256))throw Error('This campaign identity already belongs to a different brief. Existing data retained.');
    if(existing)validateCampaign(existing,owner);
    const value={...(existing||{}),...copy(campaign),source:{...existing?.source,...campaign.source},
      fields:{...existing?.fields,...Object.fromEntries(Object.keys(fields).map(k=>[k,{...existing?.fields[k],...copy(campaign.fields[k]),evidence:mergeSpans(existing?.fields[k]?.evidence,campaign.fields[k].evidence)}]))},
      classifications:campaign.classifications.map(item=>{const previous=existing?.classifications.find(c=>c.kind===item.kind);return {...previous,...copy(item),evidence:mergeSpans(previous?.evidence,item.evidence)};})};next.campaigns=existing?campaigns.map(c=>c.id===value.id?value:c):[...campaigns,value];return next;
  }
  const structures=Object.freeze([
    ['show-and-tell','Show and tell','Show the product clearly, then explain the brief’s main point.'],
    ['three-details','Three details','Use three close-ups to organize a factual product introduction.'],
    ['routine','A place in a routine','Place the product in an ordinary sequence without promising results.'],
    ['behind-scenes','Behind the scenes','Show how you prepare the shot and then the product itself.'],
    ['question','One honest question','Open with a question the brief can answer without inventing a claim.'],
    ['checklist','Creator checklist','Walk through a short visual checklist drawn from the brief.'],
    ['first-look','First look','Reveal the product and separate visible details from personal opinion.'],
    ['one-shot','One-shot walkthrough','Use a continuous demonstration with a clear beginning and ending.']
  ]);
  function eligibleEvidence(records,now){
    const clock=Date.parse(now);if(!Number.isFinite(clock))throw Error('A valid review time is required.');
    if(!Array.isArray(records))throw Error('Trend evidence is incompatible.');
    const candidates=records.flatMap(e=>{
      if(!object(e)||e.evidenceType!=='measured'||e.permittedUse!==true||typeof e.id!=='string'||!e.id.trim()||typeof e.provenance!=='string'||!e.provenance.trim()||!Array.isArray(e.tags)||e.tags.some(t=>typeof t!=='string'))return [];
      let url;try{url=new URL(e.url);}catch{return [];}if(url.protocol!=='https:'||url.username||url.password)return [];
      if(e.kind==='historical')return [{...copy(e),window:'historical baseline',ageHours:null}];
      if(e.kind!=='live')return [];const age=(clock-Date.parse(e.publishedAt))/3600000;
      if(!Number.isFinite(age)||age<0||age>=72)return [];
      return [{...copy(e),ageHours:age,window:age<24?'0–24h':age<48?'24–48h':'48–72h'}];
    });
    const counts=new Map();
    for(const evidence of candidates)counts.set(evidence.id,(counts.get(evidence.id)||0)+1);
    return candidates.filter(evidence=>counts.get(evidence.id)===1);
  }
  function concepts(campaign,owner,evidence,now){
    validateCampaign(campaign,owner);const permitted=eligibleEvidence(evidence,now),f=campaign.fields;
    const words=new Set([f.brand.value,f.product.value,f.deliverables.value].join(' ').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>=3));
    const coverage=Object.keys(fields).filter(k=>f[k].value.trim()).length;
    const signals={'show-and-tell':['show and tell','demonstration'],'three-details':['three','details','close-up'],routine:['routine','daily'],'behind-scenes':['behind the scenes','preparation'],question:['question','q&a'],checklist:['checklist','steps'],'first-look':['first look','unboxing'],'one-shot':['one shot','walkthrough','continuous']};
    const brief=[f.deliverables.value,f.mandatory.value].join(' ').toLowerCase();
    return structures.map(([id,title,direction],index)=>{
      const matches=signals[id].filter(word=>brief.includes(word));
      const relevant=permitted.filter(e=>e.tags.some(tag=>words.has(tag.toLowerCase())||signals[id].includes(tag.toLowerCase()))).sort((a,b)=>a.kind!==b.kind?(a.kind==='live'?-1:1):(a.ageHours??Infinity)-(b.ageHours??Infinity));
      return {id,title,direction,rank:0,briefMatches:matches.length,authoredOrder:index,rankBasis:matches.length+' brief wording matches; '+coverage+'/9 reviewed fields; '+relevant.length+' permitted evidence records. Ties use authored order. No virality prediction.',kind:'authored_concept',mandatory:f.mandatory.value,prohibited:f.prohibited.value,missing:Object.keys(fields).filter(k=>!f[k].value.trim()),evidence:copy(relevant),evidenceStatus:relevant.length?'Permitted supplied evidence; structure remains authored':'No permitted supporting trend evidence supplied',disclosure:'Creator review required; exact-text checks do not establish semantic or legal compliance.'};
    }).sort((a,b)=>b.briefMatches-a.briefMatches||b.evidence.length-a.evidence.length||a.authoredOrder-b.authoredOrder).map((idea,index)=>({...idea,rank:index+1}));
  }
  function createCampaignScript(document,campaignId,ideaId,owner,now){
    if(!object(document)||!identity(campaignId)||!Number.isFinite(Date.parse(now)))throw Error('Invalid campaign selection.');
    const campaign=collection(document,'campaigns').find(c=>c.id===campaignId);validateCampaign(campaign,owner);
    if(!collection(document,'brands').some(b=>b.id===campaign.brandId))throw Error('The campaign brand is no longer available.');
    const idea=concepts(campaign,owner,[],now).find(i=>i.id===ideaId);if(!idea)throw Error('Choose one of the reviewed concepts.');
    const f=campaign.fields;if(!f.brand.value.trim()||!f.product.value.trim())throw Error('Confirm a brand and product before creating the template.');
    const id='campaign_'+campaign.id+'_'+idea.id,adaptations=collection(document,'adaptations');
    const prior=adaptations.find(a=>a.id===id);if(prior){if(prior.noteKind!=='campaign_template'||prior.status!=='done'||prior.brandId!==campaign.brandId||prior.campaignSource?.campaignId!==campaign.id||prior.campaignSource?.ideaId!==idea.id||prior.campaignSource?.sha256!==campaign.source.sha256)throw Error('A different script already uses this identity.');return {data:copy(document),id,created:false};}
    if(Array.isArray(document.trash)&&document.trash.some(a=>a?.id===id))throw Error('This template is in Trash. Restore it instead of creating a duplicate.');
    const hook='Here’s '+f.product.value+' from '+f.brand.value+'.';
    const beats=[{say:hook,do:idea.direction,show:f.product.value},{say:f.mandatory.value||'Let’s take a closer look.',do:'Show only visible details you can demonstrate. Review the brief’s deliverables and approval requirements.',show:''},{say:'What would you like to know about '+f.product.value+'?',do:'Finish on a clear product shot.',show:''}];
    const scriptText=normalizePhrase(JSON.stringify({hook,beats}));
    const forbidden=f.prohibited.value.split(/[;,\n]+/).map(normalizePhrase).filter(Boolean);
    if(forbidden.some(phrase=>(' '+scriptText+' ').includes(' '+phrase+' ')))throw Error('Mandatory text or product wording conflicts with a prohibited phrase. Review the brief before creating a script.');
    const job={id,brandId:campaign.brandId,brandName:f.brand.value,title:'Template — '+idea.title,status:'done',addedAt:now,noteKind:'campaign_template',format:{name:'Authored campaign template · not AI generated'},adaptation:{delivery:'spoken',hook,beats,cta:beats[2].say,caption:''},campaignSource:{version:1,campaignId,ideaId,sha256:campaign.source.sha256,sourceKind:campaign.source.kind,kind:'creator_confirmed_template',missing:Object.keys(fields).filter(k=>!f[k].value.trim()),disclosure:idea.disclosure,constraints:Object.fromEntries(Object.keys(fields).map(k=>[k,{value:f[k].value,origin:f[k].origin}]))}};
    const next=copy(document);next.adaptations=[...adaptations,job];return {data:next,id,created:true};
  }
  function templateContext(job){
    if(job?.noteKind!=='campaign_template')return null;
    const context=job.campaignSource;
    const rows=Object.entries(fields).flatMap(([key,label])=>typeof context?.constraints?.[key]?.value==='string'&&context.constraints[key].value.length<=4000?[{key,label,value:context.constraints[key].value||'Not supplied',origin:context.constraints[key].origin}]:[]);
    return {rows,campaignId:identity(context?.campaignId)?context.campaignId:null,ideaId:identity(context?.ideaId)?context.ideaId:null,sourceSha256:typeof context?.sha256==='string'?context.sha256:'Unavailable',notice:rows.length===9?'Reviewed brief snapshot · not an accepted agreement or automatic compliance check.':'Older template lacks the full constraint snapshot. Reopen the reviewed campaign before filming.'};
  }
  return {templateContext,reviewMatches,fields,kinds,analyzeBrief,initialValues,confirmCampaign,validateCampaign,saveCampaign,eligibleEvidence,concepts,createCampaignScript};
});
