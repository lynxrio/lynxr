"""Exact feedback migrations against the fixed local Docker DB, always rolled back.

No production config, real staff membership, credentials or media are accessed.
"""
import sys
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'mobile/backend/tests'))
from bootstrap_local import sql  # noqa: E402

BASE=ROOT/'supabase/migrations/20261217171500_feedback_triage_and_resolution.sql'
WORKFLOW=ROOT/'supabase/migrations/20261220173054_feedback_assignment_and_categories.sql'

def without_transaction(source):
    return '\n'.join(line for line in source.splitlines() if line.strip().lower() not in ('begin;','commit;'))


class Workflow(unittest.TestCase):
    def execute(self,body):
        schema=without_transaction(BASE.read_text())+'\n'+WORKFLOW.read_text()
        setup="""
          insert into auth.users(id,is_anonymous) values
            ('10000000-0000-4000-8000-000000000001',false),
            ('10000000-0000-4000-8000-000000000002',false),
            ('10000000-0000-4000-8000-000000000003',false);
          insert into public.lynxr_staff(id,feedback_label) values
            ('10000000-0000-4000-8000-000000000002','Synthetic triage owner'),
            ('10000000-0000-4000-8000-000000000003','Synthetic engineer');
          insert into public.lynxr_feedback(id,creator_id,kind,message) values
            ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','broken','Synthetic report'),
            ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','idea','Related synthetic report');
        """
        sql('begin;\n'+schema+'\n'+WORKFLOW.read_text()+'\n'+setup+'\n'+body+'\nrollback;')

    def test_staff_assignment_related_report_resolution_and_stale_revision(self):
        self.execute("""
          set local role authenticated;
          select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
          do $test$ declare result jsonb; row jsonb; begin
            result:=public.staff_update_feedback_v2('20000000-0000-4000-8000-000000000001',1,'in_progress','high','Private internal note','LYN-4','10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000002');
            if result->>'ok'<>'true' or result->>'revision'<>'2' then raise exception 'first update failed'; end if;
            perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
            result:=public.staff_update_feedback_v2('20000000-0000-4000-8000-000000000001',1,'resolved','urgent','STALE NOTE','PR #7',null,null);
            if result->>'why'<>'conflict' then raise exception 'stale update accepted'; end if;
            select value into row from jsonb_array_elements(public.staff_feedback_list(null,null,200)) where value->>'id'='20000000-0000-4000-8000-000000000001';
            if row->>'resolution_note'<>'Private internal note' or row->>'status'<>'in_progress' or row->>'assigned_to'<>'10000000-0000-4000-8000-000000000003' then raise exception 'stale mutation changed original'; end if;
            result:=public.staff_update_feedback_v2('20000000-0000-4000-8000-000000000001',2,'resolved','high','Fixed','PR #7',null,null);
            if result->>'revision'<>'3' or result->>'resolved_at' is null then raise exception 'resolution tracking failed'; end if;
          end $test$;
        """)

    def test_creators_cannot_forge_assignment_or_read_staff_directory(self):
        self.execute("""
          set local role authenticated;
          select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
          insert into public.lynxr_feedback(id,creator_id,kind,message,revision,assigned_to,related_to,status,resolution_note)
            values('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','idea',
              '{"version":1,"category":"billing","message":"Synthetic billing issue","consent":true}',99,
              '10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000002','resolved','forged');
          do $test$ begin
            if (select count(*) from public.lynxr_feedback)<>0 then raise exception 'creator read feedback'; end if;
            begin perform public.staff_feedback_assignees(); raise exception 'directory leaked';
              exception when insufficient_privilege then if SQLERRM<>'forbidden' then raise; end if; end;
            begin perform public.staff_update_feedback_v2('20000000-0000-4000-8000-000000000001',1,'resolved','normal','','',null,null); raise exception 'creator updated triage';
              exception when insufficient_privilege then if SQLERRM<>'forbidden' then raise; end if; end;
          end $test$;
          reset role;
          do $test$ declare row public.lynxr_feedback; begin
            select * into row from public.lynxr_feedback where id='20000000-0000-4000-8000-000000000003';
            if row.assigned_to is not null or row.related_to is not null or row.revision<>1 or row.resolution_note<>'' or row.status<>'new' or row.category<>'billing' then raise exception 'creator forged staff data'; end if;
          end $test$;
        """)

    def test_invalid_assignees_links_values_and_legacy_updates_never_write(self):
        self.execute("""
          set local role authenticated;
          select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
          do $test$ declare result jsonb; begin
            result:=public.staff_update_feedback_v2('20000000-0000-4000-8000-000000000001',1,'triaged','normal','','','10000000-0000-4000-8000-000000000001',null);
            if result->>'why'<>'bad_assignee' then raise exception 'non-staff assigned'; end if;
            result:=public.staff_update_feedback_v2('20000000-0000-4000-8000-000000000001',1,'triaged','normal','','',null,'20000000-0000-4000-8000-000000000001');
            if result->>'why'<>'bad_related_report' then raise exception 'self relation accepted'; end if;
            result:=public.staff_update_feedback_v2('20000000-0000-4000-8000-000000000001',1,'triaged','normal','','',null,'20000000-0000-4000-8000-000000000099');
            if result->>'why'<>'bad_related_report' then raise exception 'missing relation accepted'; end if;
            result:=public.staff_update_feedback_v2('20000000-0000-4000-8000-000000000001',1,null,'normal','','',null,null);
            if result->>'why'<>'bad_status' then raise exception 'null status accepted'; end if;
            result:=public.staff_update_feedback_v2('20000000-0000-4000-8000-000000000001',null,'triaged','normal','','',null,null);
            if result->>'why'<>'bad_revision' then raise exception 'missing revision accepted'; end if;
            result:=public.staff_update_feedback('20000000-0000-4000-8000-000000000001','resolved');
            if result->>'why'<>'client_update_required' then raise exception 'legacy revisionless writer accepted'; end if;
            begin
              update public.lynxr_feedback set resolution_note='bypass' where id='20000000-0000-4000-8000-000000000001';
              if found then raise exception 'direct table update bypassed revision checks'; end if;
            exception when insufficient_privilege then null; end;
            if exists(select 1 from public.lynxr_feedback where revision<>1) then raise exception 'invalid call mutated report'; end if;
          end $test$;
        """)

    def test_directory_labels_are_staff_only_and_membership_removal_clears_assignment(self):
        self.execute("""
          set local role authenticated;
          select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
          do $test$ declare directory jsonb; begin
            directory:=public.staff_feedback_assignees();
            if jsonb_array_length(directory)<2 or directory::text like '%email%' then raise exception 'unsafe directory'; end if;
          end $test$;
          select public.staff_update_feedback_v2('20000000-0000-4000-8000-000000000001',1,'triaged','normal','','','10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000002');
          reset role;
          delete from public.lynxr_staff where id='10000000-0000-4000-8000-000000000003';
          delete from public.lynxr_feedback where id='20000000-0000-4000-8000-000000000002';
          do $test$ declare row public.lynxr_feedback; begin
            select * into row from public.lynxr_feedback where id='20000000-0000-4000-8000-000000000001';
            if row.assigned_to is not null or row.related_to is not null or row.revision<>4 then raise exception 'FK cleanup/revision failed'; end if;
          end $test$;
        """)

    def test_new_categories_and_owner_deletion_retain_privacy(self):
        self.execute("""
          set local role authenticated;
          select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
          insert into public.lynxr_feedback(creator_id,kind,message) values
            ('10000000-0000-4000-8000-000000000001','idea','{"version":1,"category":"account","message":"Synthetic account issue","consent":true}'),
            ('10000000-0000-4000-8000-000000000001','idea','{"version":1,"category":"general","message":"Synthetic feedback","consent":true}');
          reset role;
          do $test$ begin
            if (select count(*) from public.lynxr_feedback where category in ('account','general'))<>2 then raise exception 'category not derived'; end if;
          end $test$;
          set local role authenticated;
          select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
          select public.delete_own_account();
          reset role;
          do $test$ begin
            if exists(select 1 from public.lynxr_feedback where creator_id='10000000-0000-4000-8000-000000000001' or message like 'Synthetic%') then raise exception 'linked report survived deletion'; end if;
          end $test$;
        """)

    def test_anonymous_and_staff_self_promotion_are_denied(self):
        self.execute("""
          set local role anon;
          do $test$ begin
            begin perform public.staff_feedback_assignees(); raise exception 'anon directory access'; exception when insufficient_privilege then null; end;
          end $test$;
          reset role;
          set local role authenticated;
          select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
          do $test$ begin
            if has_table_privilege(current_user,'public.lynxr_staff','TRUNCATE') then raise exception 'staff truncate privilege'; end if;
            begin update public.lynxr_staff set feedback_label='forged'; exception when insufficient_privilege then null; end;
            if exists(select 1 from public.lynxr_staff where feedback_label='forged') then raise exception 'staff label forged'; end if;
          end $test$;
        """)

    def test_canonical_source_matches_migration(self):
        self.assertEqual(WORKFLOW.read_text(),(ROOT/'supabase/feedback_workflow.sql').read_text())


if __name__=='__main__':unittest.main()
