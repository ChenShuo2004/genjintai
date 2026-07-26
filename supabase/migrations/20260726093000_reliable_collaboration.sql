begin;

create extension if not exists pg_cron with schema pg_catalog;

create table if not exists public.members (
  id text primary key,
  name text not null unique,
  role text not null default 'member' check (role in ('member', 'observer')),
  participates_in_daily boolean not null default true,
  is_active boolean not null default true,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.members (id, name, role, participates_in_daily)
values
  ('1', '火华', 'member', true),
  ('2', '麦橙', 'member', true),
  ('3', '佳昌', 'member', true),
  ('4', '大昌', 'member', true),
  ('5', '小昌', 'member', true),
  ('6', '阿宝', 'member', true),
  ('7', '陈硕', 'member', true),
  ('8', '清源', 'member', true),
  ('observer-thinking', '思考中', 'observer', false)
on conflict (id) do update
set
  name = excluded.name,
  role = excluded.role,
  participates_in_daily = excluded.participates_in_daily,
  updated_at = now();

alter table public.daily_entries
  add column if not exists revision bigint not null default 1,
  add column if not exists updated_by_member_id text,
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by_member_id text,
  add column if not exists blocker_status text not null default 'open',
  add column if not exists blocker_assignee_id text,
  add column if not exists blocker_read_at timestamptz,
  add column if not exists blocker_status_updated_at timestamptz,
  add column if not exists blocker_resolved_at timestamptz,
  add column if not exists blocker_resolved_by text,
  add column if not exists blocker_resolution_note text;

alter table public.long_term_items
  add column if not exists revision bigint not null default 1,
  add column if not exists updated_by_member_id text,
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by_member_id text;

alter table public.social_accounts
  add column if not exists revision bigint not null default 1,
  add column if not exists updated_by_member_id text,
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by_member_id text;

update public.daily_entries
set
  revision = greatest(coalesce(revision, 1), 1),
  blocker_assignee_id = nullif(payload->>'blockerAssigneeId', ''),
  blocker_status = case
    when coalesce(payload->>'blockerType', 'none') = 'none' then 'resolved'
    else coalesce(nullif(payload->>'blockerStatus', ''), 'open')
  end
where true;

update public.long_term_items set revision = greatest(coalesce(revision, 1), 1) where true;
update public.social_accounts set revision = greatest(coalesce(revision, 1), 1) where true;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'daily_entries_blocker_status_check'
  ) then
    alter table public.daily_entries
      add constraint daily_entries_blocker_status_check
      check (blocker_status in ('open', 'in_progress', 'resolved'));
  end if;
end $$;

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('daily_entry', 'long_term_item', 'social_account')),
  entity_key text not null,
  actor_member_id text not null,
  action text not null check (action in ('create', 'update', 'force_overwrite', 'delete', 'restore', 'blocker_update', 'move')),
  before_payload jsonb,
  after_payload jsonb,
  changed_fields text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists daily_entries_active_date_idx
  on public.daily_entries (entry_date desc, member_id)
  where deleted_at is null;
create index if not exists daily_entries_deleted_idx
  on public.daily_entries (deleted_at desc)
  where deleted_at is not null;
create index if not exists daily_entries_blocker_idx
  on public.daily_entries (blocker_assignee_id, blocker_status, blocker_read_at)
  where deleted_at is null;
create index if not exists long_term_items_deleted_idx
  on public.long_term_items (deleted_at desc)
  where deleted_at is not null;
create index if not exists social_accounts_deleted_idx
  on public.social_accounts (deleted_at desc)
  where deleted_at is not null;
create index if not exists audit_events_entity_idx
  on public.audit_events (entity_type, entity_key, created_at desc);

create or replace function public.jsonb_changed_fields(p_before jsonb, p_after jsonb)
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(key order by key), '{}')
  from (
    select key
    from (
      select jsonb_object_keys(coalesce(p_before, '{}'::jsonb)) as key
      union
      select jsonb_object_keys(coalesce(p_after, '{}'::jsonb)) as key
    ) keys
    where coalesce(p_before->key, 'null'::jsonb) is distinct from coalesce(p_after->key, 'null'::jsonb)
  ) changed;
$$;

create or replace function public.save_daily_entry(
  p_payload jsonb,
  p_expected_revision bigint,
  p_actor_member_id text,
  p_force boolean default false,
  p_original_member_id text default null,
  p_original_entry_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member_id text := p_payload->>'memberId';
  v_entry_date date := (p_payload->>'date')::date;
  v_original_member_id text := coalesce(p_original_member_id, v_member_id);
  v_original_entry_date date := coalesce(p_original_entry_date, v_entry_date);
  v_existing public.daily_entries%rowtype;
  v_target public.daily_entries%rowtype;
  v_revision bigint;
  v_action text;
begin
  if not exists (select 1 from public.members where id = p_actor_member_id and is_active) then
    raise exception 'unknown_actor';
  end if;

  select * into v_existing
  from public.daily_entries
  where member_id = v_original_member_id and entry_date = v_original_entry_date
  for update;

  if found and v_existing.revision <> coalesce(p_expected_revision, 0) and not p_force then
    return jsonb_build_object(
      'status', 'conflict',
      'entityType', 'daily_entry',
      'entityKey', v_existing.member_id || ':' || v_existing.entry_date,
      'cloudRevision', v_existing.revision,
      'cloudPayload', v_existing.payload
    );
  end if;

  if (v_member_id, v_entry_date) <> (v_original_member_id, v_original_entry_date) then
    select * into v_target
    from public.daily_entries
    where member_id = v_member_id and entry_date = v_entry_date and deleted_at is null
    for update;
    if found then
      return jsonb_build_object(
        'status', 'target_conflict',
        'entityType', 'daily_entry',
        'entityKey', v_member_id || ':' || v_entry_date,
        'cloudRevision', v_target.revision,
        'cloudPayload', v_target.payload
      );
    end if;
  end if;

  v_revision := coalesce(v_existing.revision, 0) + 1;
  v_action := case
    when v_existing.member_id is null then 'create'
    when p_force then 'force_overwrite'
    when (v_member_id, v_entry_date) <> (v_original_member_id, v_original_entry_date) then 'move'
    else 'update'
  end;

  if v_existing.member_id is not null
     and (v_member_id, v_entry_date) <> (v_original_member_id, v_original_entry_date) then
    delete from public.daily_entries
    where member_id = v_original_member_id and entry_date = v_original_entry_date;
  end if;

  insert into public.daily_entries (
    member_id, entry_date, payload, submission_status, updated_at,
    revision, updated_by_member_id, deleted_at, deleted_by_member_id,
    blocker_status, blocker_assignee_id, blocker_read_at,
    blocker_status_updated_at, blocker_resolved_at, blocker_resolved_by,
    blocker_resolution_note
  ) values (
    v_member_id,
    v_entry_date,
    p_payload || jsonb_build_object('revision', v_revision),
    coalesce(p_payload->>'submissionStatus', 'draft'),
    now(),
    v_revision,
    p_actor_member_id,
    null,
    null,
    case when coalesce(p_payload->>'blockerType', 'none') = 'none'
      then 'resolved'
      else coalesce(nullif(p_payload->>'blockerStatus', ''), 'open')
    end,
    nullif(p_payload->>'blockerAssigneeId', ''),
    case
      when v_existing.blocker_assignee_id is distinct from nullif(p_payload->>'blockerAssigneeId', '') then null
      else v_existing.blocker_read_at
    end,
    coalesce(v_existing.blocker_status_updated_at, now()),
    v_existing.blocker_resolved_at,
    v_existing.blocker_resolved_by,
    v_existing.blocker_resolution_note
  )
  on conflict (member_id, entry_date) do update set
    payload = excluded.payload,
    submission_status = excluded.submission_status,
    updated_at = excluded.updated_at,
    revision = excluded.revision,
    updated_by_member_id = excluded.updated_by_member_id,
    deleted_at = null,
    deleted_by_member_id = null,
    blocker_status = excluded.blocker_status,
    blocker_assignee_id = excluded.blocker_assignee_id,
    blocker_read_at = excluded.blocker_read_at;

  insert into public.audit_events (
    entity_type, entity_key, actor_member_id, action,
    before_payload, after_payload, changed_fields
  ) values (
    'daily_entry',
    v_member_id || ':' || v_entry_date,
    p_actor_member_id,
    v_action,
    v_existing.payload,
    p_payload || jsonb_build_object('revision', v_revision),
    public.jsonb_changed_fields(v_existing.payload, p_payload)
  );

  return jsonb_build_object(
    'status', 'ok',
    'revision', v_revision,
    'payload', p_payload || jsonb_build_object('revision', v_revision)
  );
end;
$$;

create or replace function public.save_long_term_item(
  p_payload jsonb,
  p_expected_revision bigint,
  p_actor_member_id text,
  p_force boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text := p_payload->>'id';
  v_existing public.long_term_items%rowtype;
  v_revision bigint;
begin
  select * into v_existing from public.long_term_items where id = v_id for update;
  if found and v_existing.revision <> coalesce(p_expected_revision, 0) and not p_force then
    return jsonb_build_object('status','conflict','entityType','long_term_item','entityKey',v_id,'cloudRevision',v_existing.revision,'cloudPayload',v_existing.payload);
  end if;
  v_revision := coalesce(v_existing.revision, 0) + 1;
  insert into public.long_term_items (id, payload, updated_at, revision, updated_by_member_id, deleted_at, deleted_by_member_id)
  values (v_id, p_payload || jsonb_build_object('revision',v_revision), now(), v_revision, p_actor_member_id, null, null)
  on conflict (id) do update set payload=excluded.payload, updated_at=excluded.updated_at, revision=excluded.revision,
    updated_by_member_id=excluded.updated_by_member_id, deleted_at=null, deleted_by_member_id=null;
  insert into public.audit_events (entity_type,entity_key,actor_member_id,action,before_payload,after_payload,changed_fields)
  values ('long_term_item',v_id,p_actor_member_id,case when v_existing.id is null then 'create' when p_force then 'force_overwrite' else 'update' end,
    v_existing.payload,p_payload || jsonb_build_object('revision',v_revision),public.jsonb_changed_fields(v_existing.payload,p_payload));
  return jsonb_build_object('status','ok','revision',v_revision,'payload',p_payload || jsonb_build_object('revision',v_revision));
end;
$$;

create or replace function public.save_social_account(
  p_payload jsonb,
  p_expected_revision bigint,
  p_actor_member_id text,
  p_force boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text := p_payload->>'id';
  v_existing public.social_accounts%rowtype;
  v_revision bigint;
begin
  select * into v_existing from public.social_accounts where id = v_id for update;
  if found and v_existing.revision <> coalesce(p_expected_revision, 0) and not p_force then
    return jsonb_build_object('status','conflict','entityType','social_account','entityKey',v_id,'cloudRevision',v_existing.revision,'cloudPayload',v_existing.payload);
  end if;
  v_revision := coalesce(v_existing.revision, 0) + 1;
  insert into public.social_accounts (id,payload,updated_at,revision,updated_by_member_id,deleted_at,deleted_by_member_id)
  values (v_id,p_payload || jsonb_build_object('revision',v_revision),now(),v_revision,p_actor_member_id,null,null)
  on conflict (id) do update set payload=excluded.payload,updated_at=excluded.updated_at,revision=excluded.revision,
    updated_by_member_id=excluded.updated_by_member_id,deleted_at=null,deleted_by_member_id=null;
  insert into public.audit_events (entity_type,entity_key,actor_member_id,action,before_payload,after_payload,changed_fields)
  values ('social_account',v_id,p_actor_member_id,case when v_existing.id is null then 'create' when p_force then 'force_overwrite' else 'update' end,
    v_existing.payload,p_payload || jsonb_build_object('revision',v_revision),public.jsonb_changed_fields(v_existing.payload,p_payload));
  return jsonb_build_object('status','ok','revision',v_revision,'payload',p_payload || jsonb_build_object('revision',v_revision));
end;
$$;

create or replace function public.update_blocker_state(
  p_member_id text,
  p_entry_date date,
  p_status text,
  p_actor_member_id text,
  p_resolution_note text default null,
  p_mark_read boolean default false,
  p_expected_revision bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.daily_entries%rowtype;
  v_payload jsonb;
  v_revision bigint;
begin
  select * into v_existing from public.daily_entries
  where member_id=p_member_id and entry_date=p_entry_date and deleted_at is null
  for update;
  if not found then raise exception 'daily_entry_not_found'; end if;
  if p_expected_revision is not null and v_existing.revision <> p_expected_revision then
    return jsonb_build_object('status','conflict','entityType','daily_entry','entityKey',p_member_id||':'||p_entry_date,'cloudRevision',v_existing.revision,'cloudPayload',v_existing.payload);
  end if;
  if p_status not in ('open','in_progress','resolved') then raise exception 'invalid_blocker_status'; end if;
  if p_status='resolved' and coalesce(trim(p_resolution_note),'')='' then raise exception 'resolution_note_required'; end if;

  v_revision := v_existing.revision + 1;
  v_payload := v_existing.payload || jsonb_build_object(
    'blockerStatus', p_status,
    'blockerReadAt', case when p_mark_read then coalesce(v_existing.blocker_read_at, now()) else v_existing.blocker_read_at end,
    'blockerStatusUpdatedAt', now(),
    'blockerResolvedAt', case when p_status='resolved' then now() else null end,
    'blockerResolvedBy', case when p_status='resolved' then p_actor_member_id else null end,
    'blockerResolutionNote', case when p_status='resolved' then p_resolution_note else '' end,
    'revision', v_revision
  );

  update public.daily_entries set
    payload=v_payload,
    revision=v_revision,
    updated_at=now(),
    updated_by_member_id=p_actor_member_id,
    blocker_status=p_status,
    blocker_read_at=case when p_mark_read then coalesce(blocker_read_at,now()) else blocker_read_at end,
    blocker_status_updated_at=now(),
    blocker_resolved_at=case when p_status='resolved' then now() else null end,
    blocker_resolved_by=case when p_status='resolved' then p_actor_member_id else null end,
    blocker_resolution_note=case when p_status='resolved' then p_resolution_note else null end
  where member_id=p_member_id and entry_date=p_entry_date;

  insert into public.audit_events (entity_type,entity_key,actor_member_id,action,before_payload,after_payload,changed_fields)
  values ('daily_entry',p_member_id||':'||p_entry_date,p_actor_member_id,'blocker_update',v_existing.payload,v_payload,
    public.jsonb_changed_fields(v_existing.payload,v_payload));
  return jsonb_build_object('status','ok','revision',v_revision,'payload',v_payload);
end;
$$;

create or replace function public.set_entity_deleted(
  p_entity_type text,
  p_entity_key text,
  p_actor_member_id text,
  p_expected_revision bigint
)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  v_before jsonb;
  v_revision bigint;
begin
  if p_entity_type='daily_entry' then
    select payload,revision into v_before,v_revision from public.daily_entries
    where member_id=split_part(p_entity_key,':',1) and entry_date=split_part(p_entity_key,':',2)::date for update;
    if v_revision <> p_expected_revision then return jsonb_build_object('status','conflict','cloudRevision',v_revision,'cloudPayload',v_before); end if;
    update public.daily_entries set deleted_at=now(),deleted_by_member_id=p_actor_member_id,updated_at=now(),revision=revision+1
    where member_id=split_part(p_entity_key,':',1) and entry_date=split_part(p_entity_key,':',2)::date;
  elsif p_entity_type='long_term_item' then
    select payload,revision into v_before,v_revision from public.long_term_items where id=p_entity_key for update;
    if v_revision <> p_expected_revision then return jsonb_build_object('status','conflict','cloudRevision',v_revision,'cloudPayload',v_before); end if;
    update public.long_term_items set deleted_at=now(),deleted_by_member_id=p_actor_member_id,updated_at=now(),revision=revision+1 where id=p_entity_key;
  elsif p_entity_type='social_account' then
    select payload,revision into v_before,v_revision from public.social_accounts where id=p_entity_key for update;
    if v_revision <> p_expected_revision then return jsonb_build_object('status','conflict','cloudRevision',v_revision,'cloudPayload',v_before); end if;
    update public.social_accounts set deleted_at=now(),deleted_by_member_id=p_actor_member_id,updated_at=now(),revision=revision+1 where id=p_entity_key;
  else raise exception 'invalid_entity_type';
  end if;
  insert into public.audit_events(entity_type,entity_key,actor_member_id,action,before_payload,after_payload,changed_fields)
  values(p_entity_type,p_entity_key,p_actor_member_id,'delete',v_before,v_before,array['deleted_at']);
  return jsonb_build_object('status','ok','revision',v_revision+1);
end;
$$;

create or replace function public.restore_entity(
  p_entity_type text,
  p_entity_key text,
  p_actor_member_id text
)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  v_payload jsonb;
  v_revision bigint;
begin
  if p_entity_type='daily_entry' then
    update public.daily_entries set deleted_at=null,deleted_by_member_id=null,updated_at=now(),revision=revision+1
    where member_id=split_part(p_entity_key,':',1) and entry_date=split_part(p_entity_key,':',2)::date
    returning payload,revision into v_payload,v_revision;
  elsif p_entity_type='long_term_item' then
    update public.long_term_items set deleted_at=null,deleted_by_member_id=null,updated_at=now(),revision=revision+1
    where id=p_entity_key returning payload,revision into v_payload,v_revision;
  elsif p_entity_type='social_account' then
    update public.social_accounts set deleted_at=null,deleted_by_member_id=null,updated_at=now(),revision=revision+1
    where id=p_entity_key returning payload,revision into v_payload,v_revision;
  else raise exception 'invalid_entity_type';
  end if;
  if v_revision is null then raise exception 'entity_not_found'; end if;
  insert into public.audit_events(entity_type,entity_key,actor_member_id,action,before_payload,after_payload,changed_fields)
  values(p_entity_type,p_entity_key,p_actor_member_id,'restore',v_payload,v_payload,array['deleted_at']);
  return jsonb_build_object('status','ok','revision',v_revision,'payload',v_payload);
end;
$$;

create or replace function public.get_audit_history(
  p_entity_type text,
  p_entity_key text,
  p_viewer_member_id text
)
returns table (
  id uuid,
  entity_type text,
  entity_key text,
  actor_member_id text,
  action text,
  changed_fields text[],
  created_at timestamptz
)
language sql
security definer
set search_path=public
as $$
  select a.id,a.entity_type,a.entity_key,a.actor_member_id,a.action,a.changed_fields,a.created_at
  from public.audit_events a
  where a.entity_type=p_entity_type
    and a.entity_key=p_entity_key
    and (
      p_viewer_member_id='observer-thinking'
      or (p_entity_type='daily_entry' and split_part(p_entity_key,':',1)=p_viewer_member_id)
      or p_entity_type in ('long_term_item','social_account')
    )
  order by a.created_at desc;
$$;

create or replace function public.purge_deleted_records()
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  v_daily integer;
  v_items integer;
  v_accounts integer;
begin
  delete from public.daily_entries where deleted_at < now() - interval '30 days';
  get diagnostics v_daily = row_count;
  delete from public.long_term_items where deleted_at < now() - interval '30 days';
  get diagnostics v_items = row_count;
  delete from public.social_accounts where deleted_at < now() - interval '30 days';
  get diagnostics v_accounts = row_count;
  return jsonb_build_object('dailyEntries',v_daily,'longTermItems',v_items,'socialAccounts',v_accounts);
end;
$$;

alter table public.members enable row level security;
alter table public.audit_events enable row level security;

drop policy if exists "members readable by team" on public.members;
create policy "members readable by team" on public.members for select to anon using (true);

revoke all on public.audit_events from anon;
grant execute on function public.get_audit_history(text,text,text) to anon;
grant execute on function public.save_daily_entry(jsonb,bigint,text,boolean,text,date) to anon;
grant execute on function public.save_long_term_item(jsonb,bigint,text,boolean) to anon;
grant execute on function public.save_social_account(jsonb,bigint,text,boolean) to anon;
grant execute on function public.update_blocker_state(text,date,text,text,text,boolean,bigint) to anon;
grant execute on function public.set_entity_deleted(text,text,text,bigint) to anon;
grant execute on function public.restore_entity(text,text,text) to anon;

commit;

do $$
begin
  if not exists (select 1 from cron.job where jobname='purge-genjintai-deleted-records') then
    perform cron.schedule(
      'purge-genjintai-deleted-records',
      '20 3 * * *',
      'select public.purge_deleted_records();'
    );
  end if;
exception when undefined_table or insufficient_privilege then
  raise notice 'Cron schedule was not created; run the schedule statement after enabling pg_cron.';
end $$;
