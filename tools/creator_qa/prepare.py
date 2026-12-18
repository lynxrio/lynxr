"""Create new disposable QA accounts in the existing local stack; never reset it."""
import argparse
import json
import subprocess
import uuid
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from serve import LOCAL, ROOT, local_status

CONTAINER='supabase_db_lynxr-ios-local'
# Public disposable test input, not a private account credential.
PASSWORD='LynxrQaLocalOnly42!'

def sql(statement):
    r=subprocess.run(['docker','exec','-i',CONTAINER,'psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-At'],input=statement,text=True,capture_output=True,check=True)
    return r.stdout.strip()

def prepare(backend):
    status=local_status(backend)
    # Apply only existing checked-in contracts to the explicitly named local DB.
    for name in ('feedback_table.sql','profiles.sql','delete_account.sql','post_tracking.sql','ops_table.sql','platform_insights.sql'):
        sql((ROOT/'supabase'/name).read_text())
    results=[]
    for role in ('a','b','delete','staff'):
        email=f'creator-p0-web-{role}@example.invalid'
        req=Request(LOCAL+'/auth/v1/admin/users',method='POST',headers={'apikey':status['SERVICE_ROLE_KEY'],'Authorization':'Bearer '+status['SERVICE_ROLE_KEY'],'Content-Type':'application/json'},data=json.dumps({'email':email,'password':PASSWORD,'email_confirm':True}).encode())
        try:
            with urlopen(req,timeout=10) as r:owner=json.load(r)['id']
        except HTTPError as e:
            if e.code != 422:raise RuntimeError('Local QA account creation failed') from None
            owner=sql("select id from auth.users where email='"+email+"'")
        owner=str(uuid.UUID(owner))
        brand='creator-p0-brand-'+role
        source='creator-p0-source-'+role
        script='creator-p0-script-'+role
        data={'name':'Creator P0 QA '+role,'niches':['tech'],'brands':[{'id':brand,'name':'QA Test Brand','description':'A disposable local account. No product efficacy claims.'}],
              'adaptations':[{'id':script,'status':'done','brandId':brand,'brandName':'QA Test Brand','libraryId':source,'sourceUrl':'https://www.tiktok.com/@lynxr_qa/video/9000000000000000001','title':'QA fixture — not AI generated','addedAt':'2026-12-11T12:00:00Z','source':{'script':{'segments':[[0,3,'Authored original fixture words.']]},'shots':[{'t':0,'visual':'Authored test frame.'}]},'adaptation':{'hook':'This is an authored QA opening.','beats':[{'t':'0-5s','say':'These are disposable test words.','do':'A plain test card.'}],'cta':'Review the next step.','caption':'QA only'}}],
              'library':[{'id':source,'url':'https://www.tiktok.com/@lynxr_qa/video/9000000000000000001','title':'QA fixture — unavailable source','platform':'tiktok','addedAt':'2026-12-11T12:00:00Z'}],
              'trash':[{'id':'creator-p0-trash-'+role,'status':'done','title':'QA deleted script','deletedAt':'2026-12-11T12:00:00Z','adaptation':{'hook':'Restore QA','beats':[],'cta':'End'}}],
              'about':'QA only','never':'Do not claim this is a real generated script.','askDone':['about','never'],
              'priority':'deals','goal':{'metric':'deals','target':2,'at':'2026-12-11T12:00:00Z'},'deals':[],
              'setup':{'v':2,'steps':{'profile':'done','goal':'done','brand':'done','social':'skipped'}},'tour':{'at':'2026-12-11T12:00:00Z','how':'skipped'}}
        encoded=json.dumps(data).replace("'","''")
        # Do not overwrite an existing fixture or its newly tested edits.
        sql(f"insert into public.lynxr_creators(id,data) values('{owner}','{encoded}'::jsonb) on conflict(id) do nothing; insert into public.lynxr_allowance(id,granted,note) values('{owner}',50,'Creator P0 disposable QA only') on conflict(id) do nothing;")
        if role == 'a':
            for n in range(11, 20):
                url=f'https://www.tiktok.com/@lynxr_qa/video/90000000000000000{n}'
                sql(f"insert into public.lynxr_posts(creator_id,platform,origin,url,canonical_url,caption,posted_at) values('{owner}','tiktok','pasted','{url}','{url}','Creator P0 unavailable QA fixture {n-10}','2026-12-11T12:00:00Z') on conflict(creator_id,canonical_url) do nothing;")
        if role == 'b':
            # Synthetic entitlement: no payment provider IDs or API requests.
            sql(f"insert into public.lynxr_billing(creator_id,status,plan_code,current_period_end) values('{owner}','active','pro','2027-01-11T00:00:00Z') on conflict(creator_id) do nothing;")
        if role=='staff':sql(f"insert into public.lynxr_staff(id,email) values('{owner}','{email}') on conflict(id) do nothing;")
        results.append({'role':role,'email':email})
    sql("insert into public.lynxr_ops(key,value) values('insights.platforms','{\"instagram\":true,\"tiktok\":true}'::jsonb) on conflict(key) do nothing;")
    sql("notify pgrst,'reload schema'")
    print(json.dumps({'local_only':True,'accounts':results,'production_writes':0,'provider_calls':0}))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--mobile-backend',type=Path,required=True);prepare(p.parse_args().mobile_backend)
