-- Additive workflow after 20261217171500_feedback_triage_and_resolution.
-- No membership grants, media uploads, training consent or production execution.
alter table public.lynxr_staff add column if not exists feedback_label text not null default ''
  check(char_length(feedback_label)<=80);
revoke insert,update,delete,truncate,references,trigger on public.lynxr_staff from public,anon,authenticated;

alter table public.lynxr_feedback
  add column if not exists assigned_to uuid references public.lynxr_staff(id) on delete set null,
  add column if not exists related_to uuid references public.lynxr_feedback(id) on delete set null,
  add column if not exists revision bigint not null default 1 check(revision>0);
alter table public.lynxr_feedback drop constraint if exists lynxr_feedback_category_chk;
alter table public.lynxr_feedback add constraint lynxr_feedback_category_chk
  check(category in ('bug','correction','rating','request','general','billing','account','legacy'));
do $$ begin
  if not exists(select 1 from pg_constraint where conname='lynxr_feedback_related_self_chk' and conrelid='public.lynxr_feedback'::regclass) then
    alter table public.lynxr_feedback add constraint lynxr_feedback_related_self_chk check(related_to is distinct from id);
  end if;
end $$;
create index if not exists lynxr_feedback_assigned_status_idx on public.lynxr_feedback(assigned_to,status,created_at desc);
create index if not exists lynxr_feedback_related_idx on public.lynxr_feedback(related_to) where related_to is not null;

create or replace function public.feedback_category_for(p_message text,p_kind text)
returns text language plpgsql immutable set search_path='' as $$
declare doc jsonb; category text;
begin
  begin doc:=p_message::jsonb; exception when others then doc:=null; end;
  if jsonb_typeof(doc)='object' and doc->>'version'='1' then
    category:=doc->>'category';
    if category in ('bug','correction','rating','request','general','billing','account') then return category; end if;
  end if;
  return case when p_kind='broken' then 'bug' else 'legacy' end;
end $$;

create or replace function public.lynxr_feedback_before_insert()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.category is null or trim(new.category) in ('','legacy') then
    new.category:=public.feedback_category_for(new.message,new.kind);
  elsif new.category not in ('bug','correction','rating','request','general','billing','account') then
    raise exception 'invalid_feedback_category';
  end if;
  new.status:='new';new.priority:='normal';new.resolution_note:='';new.action_ref:='';
  new.resolved_at:=null;new.resolved_by:=null;new.assigned_to:=null;new.related_to:=null;
  new.revision:=1;new.updated_at:=now();
  return new;
end $$;

create or replace function public.lynxr_feedback_before_update()
returns trigger language plpgsql set search_path='' as $$
begin
  new.revision:=old.revision+1;
  new.updated_at:=clock_timestamp();
  if new.status in ('resolved','wont_fix') then
    new.resolved_at:=coalesce(old.resolved_at,now());new.resolved_by:=coalesce(old.resolved_by,auth.uid());
  else new.resolved_at:=null;new.resolved_by:=null;
  end if;
  return new;
end $$;

create or replace function public.staff_feedback_assignees()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'label',coalesce(nullif(trim(s.feedback_label),''),'Staff '||left(s.id::text,8))) order by s.id),'[]'::jsonb)
    into result from (select id,feedback_label from public.lynxr_staff order by id limit 200) s;
  return result;
end $$;
revoke all on function public.staff_feedback_assignees() from public,anon;
grant execute on function public.staff_feedback_assignees() to authenticated;

create or replace function public.staff_update_feedback_v2(
  p_id uuid,p_expected_revision bigint,p_status text,p_priority text,
  p_resolution_note text,p_action_ref text,p_assigned_to uuid,p_related_to uuid
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result public.lynxr_feedback%rowtype;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_expected_revision is null or p_expected_revision<1 then return jsonb_build_object('ok',false,'why','bad_revision'); end if;
  if p_status is null or p_status not in ('new','triaged','in_progress','resolved','wont_fix') then return jsonb_build_object('ok',false,'why','bad_status'); end if;
  if p_priority is null or p_priority not in ('low','normal','high','urgent') then return jsonb_build_object('ok',false,'why','bad_priority'); end if;
  if char_length(coalesce(p_resolution_note,''))>2000 or char_length(coalesce(p_action_ref,''))>200 then return jsonb_build_object('ok',false,'why','text_too_long'); end if;
  if p_assigned_to is not null then
    -- Keep assignment valid while this update commits; removal uses FK cleanup.
    perform 1 from public.lynxr_staff where id=p_assigned_to for key share;
    if not found then return jsonb_build_object('ok',false,'why','bad_assignee'); end if;
  end if;
  if p_related_to is not null then
    if p_related_to=p_id then return jsonb_build_object('ok',false,'why','bad_related_report'); end if;
    perform 1 from public.lynxr_feedback where id=p_related_to for key share;
    if not found then return jsonb_build_object('ok',false,'why','bad_related_report'); end if;
  end if;
  update public.lynxr_feedback set status=p_status,priority=p_priority,
    resolution_note=trim(coalesce(p_resolution_note,'')),action_ref=trim(coalesce(p_action_ref,'')),
    assigned_to=p_assigned_to,related_to=p_related_to
    where id=p_id and revision=p_expected_revision returning * into result;
  if not found then return jsonb_build_object('ok',false,'why','conflict'); end if;
  return jsonb_build_object('ok',true,'id',result.id,'revision',result.revision,
    'status',result.status,'priority',result.priority,'resolution_note',result.resolution_note,
    'action_ref',result.action_ref,'assigned_to',result.assigned_to,'related_to',result.related_to,
    'resolved_at',result.resolved_at,'updated_at',result.updated_at);
end $$;
revoke all on function public.staff_update_feedback_v2(uuid,bigint,text,text,text,text,uuid,uuid) from public,anon;
grant execute on function public.staff_update_feedback_v2(uuid,bigint,text,text,text,text,uuid,uuid) to authenticated;

-- Older staff clients receive an explicit upgrade response, never revisionless success.
create or replace function public.staff_update_feedback(p_id uuid,p_status text,p_priority text default 'normal',p_resolution_note text default '',p_action_ref text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode='42501'; end if;
  return jsonb_build_object('ok',false,'why','client_update_required');
end $$;

create or replace function public.staff_feedback_list(
  p_status text default null,
  p_category text default null,
  p_limit int default 100
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := greatest(1, least(coalesce(p_limit, 100), 200));
  v_rows jsonb;
begin
  if not public.is_staff() then
    raise exception 'forbidden' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows
    from (
      select
        f.id,
        (f.creator_id is not null) as has_creator,
        f.creator_id,
        f.email,
        f.kind,
        f.category,
        f.status,
        f.priority,
        f.message,
        f.page,
        f.resolution_note,
        f.action_ref,
        f.resolved_at,
        f.resolved_by,
        f.created_at,
        f.updated_at,
        f.assigned_to,
        f.related_to,
        f.revision
      from public.lynxr_feedback f
      where (p_status is null or p_status = '' or f.status = p_status)
        and (p_category is null or p_category = '' or f.category = p_category)
      order by
        case f.status
          when 'new' then 1
          when 'triaged' then 2
          when 'in_progress' then 3
          else 4
        end asc,
        case f.priority
          when 'urgent' then 1
          when 'high' then 2
          when 'normal' then 3
          else 4
        end asc,
        f.created_at desc
      limit v_limit
    ) t;
  return v_rows;
end
$$;

revoke all on function public.staff_feedback_list(text, text, int) from public, anon;
grant execute on function public.staff_feedback_list(text, text, int) to authenticated;


notify pgrst,'reload schema';
