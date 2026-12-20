-- Web & native feedback triage, categorization, resolution tracking, and safe retention.
-- Additive and idempotent: preserves creator write-only privacy and staff read RLS.
begin;

alter table public.lynxr_feedback
  add column if not exists category text not null default 'legacy',
  add column if not exists status text not null default 'new',
  add column if not exists priority text not null default 'normal',
  add column if not exists resolution_note text not null default '',
  add column if not exists action_ref text not null default '',
  add column if not exists resolved_at timestamptz,
  add column if not exists resolved_by uuid references auth.users(id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'lynxr_feedback_category_chk' and conrelid = 'public.lynxr_feedback'::regclass) then
    alter table public.lynxr_feedback
      add constraint lynxr_feedback_category_chk
      check (category in ('bug', 'correction', 'rating', 'request', 'legacy'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'lynxr_feedback_status_chk' and conrelid = 'public.lynxr_feedback'::regclass) then
    alter table public.lynxr_feedback
      add constraint lynxr_feedback_status_chk
      check (status in ('new', 'triaged', 'in_progress', 'resolved', 'wont_fix'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'lynxr_feedback_priority_chk' and conrelid = 'public.lynxr_feedback'::regclass) then
    alter table public.lynxr_feedback
      add constraint lynxr_feedback_priority_chk
      check (priority in ('low', 'normal', 'high', 'urgent'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'lynxr_feedback_resolution_len_chk' and conrelid = 'public.lynxr_feedback'::regclass) then
    alter table public.lynxr_feedback
      add constraint lynxr_feedback_resolution_len_chk
      check (char_length(resolution_note) <= 2000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'lynxr_feedback_action_len_chk' and conrelid = 'public.lynxr_feedback'::regclass) then
    alter table public.lynxr_feedback
      add constraint lynxr_feedback_action_len_chk
      check (char_length(action_ref) <= 200);
  end if;
end $$;

create index if not exists lynxr_feedback_status_created_idx
  on public.lynxr_feedback (status, created_at desc);

create index if not exists lynxr_feedback_category_created_idx
  on public.lynxr_feedback (category, created_at desc);

-- Derive normalized category cleanly from structured v1 envelopes when valid.
create or replace function public.feedback_category_for(p_message text, p_kind text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_doc jsonb;
  v_cat text;
begin
  begin
    v_doc := p_message::jsonb;
  exception when others then
    v_doc := null;
  end;
  if v_doc is not null and jsonb_typeof(v_doc) = 'object' and (v_doc->>'version') = '1' then
    v_cat := v_doc->>'category';
    if v_cat in ('bug', 'correction', 'rating', 'request') then
      return v_cat;
    end if;
  end if;
  if p_kind = 'broken' then
    return 'bug';
  end if;
  return 'legacy';
end
$$;

-- Backfill existing rows cleanly without modifying created_at or message bodies.
update public.lynxr_feedback
   set category = public.feedback_category_for(message, kind)
 where category = 'legacy';

-- Prevent creators from forging triage/resolution fields on INSERT.
create or replace function public.lynxr_feedback_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_cat text;
begin
  v_cat := nullif(trim(coalesce(new.category, '')), '');
  if v_cat is null or v_cat = 'legacy' then
    new.category := public.feedback_category_for(new.message, new.kind);
  elsif v_cat not in ('bug', 'correction', 'rating', 'request') then
    raise exception 'invalid_feedback_category';
  end if;
  new.status := 'new';
  new.priority := 'normal';
  new.resolution_note := '';
  new.action_ref := '';
  new.resolved_at := null;
  new.resolved_by := null;
  new.updated_at := now();
  return new;
end
$$;

create or replace function public.lynxr_feedback_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.status in ('resolved', 'wont_fix') then
    new.resolved_at := coalesce(old.resolved_at, now());
    new.resolved_by := coalesce(old.resolved_by, auth.uid());
  else
    new.resolved_at := null;
    new.resolved_by := null;
  end if;
  return new;
end
$$;

drop trigger if exists lynxr_feedback_bi on public.lynxr_feedback;
create trigger lynxr_feedback_bi
  before insert on public.lynxr_feedback
  for each row execute function public.lynxr_feedback_before_insert();

drop trigger if exists lynxr_feedback_bu on public.lynxr_feedback;
create trigger lynxr_feedback_bu
  before update on public.lynxr_feedback
  for each row execute function public.lynxr_feedback_before_update();

-- Staff-only read RPC returning bounded rows ordered with active work first.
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
    raise exception 'forbidden';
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
        f.updated_at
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

-- Staff-only triage and resolution tracking mutation.
create or replace function public.staff_update_feedback(
  p_id uuid,
  p_status text,
  p_priority text default 'normal',
  p_resolution_note text default '',
  p_action_ref text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.lynxr_feedback%rowtype;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;
  if p_status not in ('new', 'triaged', 'in_progress', 'resolved', 'wont_fix') then
    return jsonb_build_object('ok', false, 'why', 'bad_status');
  end if;
  if p_priority not in ('low', 'normal', 'high', 'urgent') then
    return jsonb_build_object('ok', false, 'why', 'bad_priority');
  end if;
  if char_length(coalesce(p_resolution_note, '')) > 2000 then
    return jsonb_build_object('ok', false, 'why', 'note_too_long');
  end if;
  if char_length(coalesce(p_action_ref, '')) > 200 then
    return jsonb_build_object('ok', false, 'why', 'ref_too_long');
  end if;

  update public.lynxr_feedback
     set status = p_status,
         priority = p_priority,
         resolution_note = trim(coalesce(p_resolution_note, '')),
         action_ref = trim(coalesce(p_action_ref, ''))
   where id = p_id
   returning * into v_row;

  if not found then
    return jsonb_build_object('ok', false, 'why', 'not_found');
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'status', v_row.status,
    'priority', v_row.priority,
    'resolution_note', v_row.resolution_note,
    'action_ref', v_row.action_ref,
    'resolved_at', v_row.resolved_at,
    'updated_at', v_row.updated_at
  );
end
$$;

revoke all on function public.staff_update_feedback(uuid, text, text, text, text) from public, anon;
grant execute on function public.staff_update_feedback(uuid, text, text, text, text) to authenticated;

-- Explicit staff retention cleanup for detached legacy feedback (never auto-runs).
create or replace function public.staff_purge_detached_feedback(p_older_than_days int default 90)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted int := 0;
begin
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;
  if coalesce(p_older_than_days, 0) < 30 then
    return jsonb_build_object('ok', false, 'why', 'min_30_days');
  end if;
  delete from public.lynxr_feedback
   where creator_id is null
     and created_at < now() - make_interval(days => p_older_than_days);
  get diagnostics v_deleted = row_count;
  return jsonb_build_object('ok', true, 'deleted', v_deleted);
end
$$;

revoke all on function public.staff_purge_detached_feedback(int) from public, anon;
grant execute on function public.staff_purge_detached_feedback(int) to authenticated;

notify pgrst, 'reload schema';
commit;
