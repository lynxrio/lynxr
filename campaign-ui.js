/* Unmerged creator campaign prototype. Raw brief text is memory-only. */
const CAMPAIGN_LOCAL_TEST = false; // Isolated QA server changes this in memory only.
let CAMPAIGN_FORM = null;
function clearCampaignForm(){CAMPAIGN_FORM=null;}
function assertCampaignOwner(form){assertCreatorOwner(form.owner);if(form!==CAMPAIGN_FORM)throw Error('This brief view was closed. No further action was started.');}
function campaignForm(){
  if(!CAMPAIGN_FORM||CAMPAIGN_FORM.owner!==SB_UID)CAMPAIGN_FORM={owner:SB_UID,text:'',kind:'manual_email',name:'Pasted brief',analysis:null,values:{},brandId:'',reviewed:false,consent:false,busy:false,error:'',selected:null};
  return CAMPAIGN_FORM;
}
async function campaignDigest(text){const bytes=new TextEncoder().encode(text),digest=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');}
function renderDiscover(head,body){
  const form=campaignForm(),esc=escapeHtml,allowed=LynxrProduct.writerReleaseAvailable(SB_URL,CAMPAIGN_LOCAL_TEST,false);
  const stored=Array.isArray(ME.campaigns)?ME.campaigns:[];
  const campaigns=stored.filter(c=>{try{LynxrCampaign.validateCampaign(c,SB_UID);return true;}catch{return false;}});
  const saved=campaigns.find(c=>c.id===form.selected&&c.ownerId===SB_UID);
  let ideas=[];if(saved)try{ideas=LynxrCampaign.concepts(saved,SB_UID,[],new Date().toISOString());}catch(e){form.error=e.message;}
  head.innerHTML=`${paneBarHtml('Discover')}<div class="pane-title"><h1>Campaigns & ideas</h1></div><p class="pane-sub">Review a brief, explore several concepts, then record in native Creator Studio.</p>`;
  head.querySelector('#side-open')?.addEventListener('click',event=>{
    const expanded=document.body.classList.toggle('side-open');event.currentTarget.setAttribute('aria-expanded',String(expanded));
  });
  body.innerHTML=`<div class="campaign-flow">
    <section class="campaign-card"><h2>Import a brief</h2><p>Paste only creative brief content. Remove credentials and codes. Raw text stays in this view until you leave or clear it; cloud saves contain reviewed values and relevant quoted evidence.</p>
      <label for="campaign-kind">Source</label><select id="campaign-kind" ${form.busy?'disabled':''}><option value="manual_email" ${form.kind==='manual_email'?'selected':''}>Manual email paste</option><option value="forwarded_brief" ${form.kind==='forwarded_brief'?'selected':''}>Forwarded brief text</option><option value="uploaded_text" ${form.kind==='uploaded_text'?'selected':''}>Uploaded text document</option></select>
      <label for="campaign-file">Upload UTF-8 .txt, .md or .eml · 180 KB maximum</label><input id="campaign-file" type="file" accept=".txt,.md,.eml,text/plain,message/rfc822" ${form.busy?'disabled':''}>
      <p>PDF, Word and image parsing are not supported in this prototype. Paste their extracted brief text.</p>
      <label for="campaign-text">Brief text</label><textarea id="campaign-text" rows="10" maxlength="60000" ${form.busy?'disabled':''}>${esc(form.text)}</textarea>
      <button class="btn" id="campaign-analyze" ${form.busy||!form.text.trim()?'disabled':''}>${form.busy?'Working…':'Analyze brief locally'}</button><button class="ghost" id="campaign-clear" ${form.busy?'disabled':''}>Clear current form</button>
    </section>
    <p role="alert" class="campaign-error">${esc(form.error)}</p>
    ${form.analysis?`<section class="campaign-card" id="campaign-review"><h2>Review extracted candidates</h2><p>Explicit labels and keywords only. Sender identity and meaning are unverified. This review does not accept an agreement.</p><p>Source: ${esc(form.analysis.source.name)} · SHA-256 ${esc(form.analysis.source.sha256)}</p>
      <p>${form.analysis.classifications.length?form.analysis.classifications.map(c=>esc(c.label)+' · candidate').join('; '):'Unclassified inquiry'}</p>
      ${form.analysis.warnings.map(w=>`<p>${esc(w)}</p>`).join('')}
      <label for="campaign-brand">Your workspace brand</label><select id="campaign-brand"><option value="">Choose an owned brand</option>${(ME.brands||[]).map(b=>`<option value="${esc(b.id)}" ${form.brandId===b.id?'selected':''}>${esc(b.name)}</option>`).join('')}</select>
      ${Object.entries(LynxrCampaign.fields).map(([key,label])=>`<div class="campaign-field"><label for="campaign-field-${key}">${esc(label)}</label><textarea id="campaign-field-${key}" data-campaign-field="${key}" rows="2" maxlength="4000">${esc(form.values[key]||'')}</textarea><p>${form.analysis.candidates[key].length?form.analysis.candidates[key].map(c=>`${esc(c.quote)} <small>· source characters ${c.start}–${c.end}</small>`).join('<br>'):'Not supplied · leave blank to preserve unknown'}</p>${form.analysis.ambiguous.includes(key)?'<p>Conflicting values: choose or correct deliberately.</p>':''}</div>`).join('')}
      <label><input type="checkbox" id="campaign-reviewed" ${form.reviewed?'checked':''}> I reviewed every field, conflicts and missing conditions. This is a brief review, not agreement acceptance.</label>
      <label><input type="checkbox" id="campaign-consent" ${form.consent?'checked':''}> Save the reviewed fields and quoted evidence to my Lynxr workspace.</label>
      ${!allowed?'<p>Cloud saving is unavailable in this build. You can review the brief here; its source has not been uploaded.</p>':''}
      <button class="btn" id="campaign-save" ${form.busy||!allowed||!form.reviewed||!form.consent||!form.brandId?'disabled':''}>Save reviewed campaign</button>
    </section>`:''}
    <section class="campaign-card"><h2>Reviewed campaigns</h2>${stored.length>campaigns.length?'<p>Some stored campaigns are incompatible with this prototype. They remain unchanged in your workspace.</p>':''}${campaigns.length?campaigns.filter(c=>c.ownerId===SB_UID).map(c=>`<button class="ghost" data-campaign-open="${esc(c.id)}">${esc(c.fields?.brand?.value||'Campaign')} · ${esc(c.fields?.product?.value||'Product unknown')}</button>`).join(''):'<p>No reviewed campaigns yet. Import a brief above.</p>'}</section>
    ${saved?`<section class="campaign-card" id="campaign-concepts"><h2>Eight authored concepts</h2><p>Missing conditions: ${esc(saved.missing.length?saved.missing.map(k=>LynxrCampaign.fields[k]).join(', '):'none recorded')}. No automatic compliance guarantee.</p>${ideas.map(idea=>`<article class="campaign-idea"><h3>${idea.rank}. ${esc(idea.title)}</h3><p>${esc(idea.direction)}</p><p>${esc(idea.rankBasis)}</p><p>${esc(idea.evidenceStatus)}</p><p>Mandatory: ${esc(idea.mandatory||'Not supplied')}</p><p>Prohibited: ${esc(idea.prohibited||'Not supplied')}</p><button class="btn" data-campaign-script="${esc(idea.id)}" ${form.busy||!allowed?'disabled':''}>Create ${esc(idea.title)} template</button></article>`).join('')}</section>`:''}
    <section class="campaign-card"><h2>Campaign template scripts</h2><p>Authored templates, not AI-generated or evidence of performance. Review and edit before filming.</p>${(ME.adaptations||[]).filter(a=>a.noteKind==='campaign_template').map(a=>`<article class="campaign-idea"><h3>${esc(a.title)}</h3>${(a.adaptation?.beats||[]).map(b=>`<p>${esc(b.say||'')}</p>`).join('')}<button class="ghost" data-campaign-brand="${esc(a.brandId)}">Read and edit in brand library</button><a class="btn" href="${esc(LynxrProduct.recordingLink(a.id))}">Record in Lynxr for iPhone</a></article>`).join('')||'<p>No campaign templates saved yet.</p>'}</section>
    <section class="campaign-card"><h2>Intelligence availability</h2><p>No permitted live, narrative, music, visual or meme feed is configured. Authored concepts below are not live trends or virality predictions.</p><p>Historical research remains separate from current evidence.</p></section>
    <section class="campaign-card"><h2>Gmail</h2><p>Gmail import is unavailable in this build. Paste or upload a brief instead. Google sign-in does not grant mailbox access; no email has been read.</p><button class="ghost" type="button" disabled>Connect Gmail · unavailable</button></section>
  </div>`;
  const reRender=()=>{if(form===CAMPAIGN_FORM&&form.owner===SB_UID&&VIEW.kind==='discover')renderPane();};
  async function run(action){if(form.busy)return;form.busy=true;form.error='';reRender();try{await action();}catch(e){if(form===CAMPAIGN_FORM&&form.owner===SB_UID)form.error=e instanceof Error?e.message:'Couldn’t complete the campaign operation. Your form is retained.';}finally{form.busy=false;reRender();}}
  const invalidate=()=>{form.analysis=null;form.reviewed=false;form.consent=false;form.selected=null;form.campaignId=null;};
  body.querySelector('#campaign-text').oninput=e=>{form.text=e.target.value;invalidate();for(const id of ['campaign-review','campaign-concepts']){const stale=body.querySelector('#'+id);if(stale)stale.hidden=true;}const button=body.querySelector('#campaign-analyze');button.disabled=!form.text.trim();};
  body.querySelector('#campaign-kind').onchange=e=>{form.kind=e.target.value;invalidate();reRender();};
  body.querySelector('#campaign-clear').onclick=()=>{clearCampaignForm();reRender();renderPane();};
  body.querySelector('#campaign-file').onchange=e=>{const file=e.target.files?.[0];if(!file)return;void run(async()=>{if(file.size>180000||!/\.(txt|md|eml)$/i.test(file.name))throw Error('Choose a UTF-8 .txt, .md or .eml file up to 180 KB.');const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());assertCampaignOwner(form);if(text.length>60000)throw Error('Use at most 60,000 text characters.');form.text=text;form.kind='uploaded_text';form.name=file.name.slice(0,120);invalidate();});};
  body.querySelector('#campaign-analyze').onclick=()=>void run(async()=>{const result=await LynxrCampaign.analyzeBrief({kind:form.kind,name:form.name,text:form.text},campaignDigest);assertCampaignOwner(form);form.analysis=result;form.values=LynxrCampaign.initialValues(result);});
  if(form.analysis){
    body.querySelector('#campaign-brand').onchange=e=>{form.brandId=e.target.value;form.reviewed=false;reRender();};
    body.querySelectorAll('[data-campaign-field]').forEach(el=>el.oninput=()=>{form.values[el.dataset.campaignField]=el.value;form.reviewed=false;const check=body.querySelector('#campaign-reviewed');check.checked=false;body.querySelector('#campaign-save').disabled=true;});
    for(const key of ['reviewed','consent'])body.querySelector('#campaign-'+key).onchange=e=>{form[key]=e.target.checked;reRender();};
    body.querySelector('#campaign-save').onclick=()=>void run(async()=>{
      if(!allowed)throw Error('Campaign cloud saving awaits the reviewed writer release.');
      const id=form.campaignId||(form.campaignId=newId());
      const campaign=await LynxrCampaign.confirmCampaign(form.analysis,{id,ownerId:form.owner,brandId:form.brandId,values:form.values,reviewed:form.reviewed,storageConsent:form.consent},new Date().toISOString(),campaignDigest);
      assertCampaignOwner(form);ME=LynxrCampaign.saveCampaign(ME,campaign,form.owner);await save({now:true});assertCampaignOwner(form);
      if(!SYNC_OK||SYNC_CONFLICT||!CLOUD_BASE?.campaigns?.some(c=>LynxrCampaign.reviewMatches(campaign,c)))throw Error('Cloud save is not confirmed. Your reviewed draft remains on this device; retry or reload before continuing.');
      form.selected=id;
    });
  }
  body.querySelectorAll('[data-campaign-open]').forEach(el=>el.onclick=()=>{form.selected=el.dataset.campaignOpen;reRender();});
  body.querySelectorAll('[data-campaign-script]').forEach(el=>el.onclick=()=>void run(async()=>{
    if(!allowed)throw Error('Template saving awaits the reviewed writer release.');assertCampaignOwner(form);
    const result=LynxrCampaign.createCampaignScript(ME,form.selected,el.dataset.campaignScript,form.owner,new Date().toISOString());ME=result.data;await save({now:true});assertCampaignOwner(form);
    if(!SYNC_OK||SYNC_CONFLICT||!CLOUD_BASE?.adaptations?.some(a=>a.id===result.id))throw Error('Template cloud save is not confirmed. Your draft remains on this device.');
  }));
  body.querySelectorAll('[data-campaign-brand]').forEach(el=>el.onclick=()=>go({kind:'brand',id:el.dataset.campaignBrand}));
}
