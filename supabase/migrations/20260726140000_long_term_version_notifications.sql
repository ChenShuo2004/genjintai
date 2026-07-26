begin;

create table if not exists public.team_notifications (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('version_update')),
  entity_type text not null,
  entity_key text not null,
  actor_member_id text not null,
  title text not null,
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  read_by_member_ids text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists team_notifications_created_idx
  on public.team_notifications (created_at desc);

alter table public.team_notifications enable row level security;
drop policy if exists "team notifications readable by team" on public.team_notifications;
create policy "team notifications readable by team"
  on public.team_notifications for select to anon using (true);
grant select on public.team_notifications to anon;
revoke insert, update, delete on public.team_notifications from anon;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'team_notifications'
  ) then
    alter publication supabase_realtime add table public.team_notifications;
  end if;
end $$;

create or replace function public.save_long_term_item(
  p_payload jsonb,
  p_expected_revision bigint,
  p_actor_member_id text,
  p_force boolean default false,
  p_broadcast boolean default false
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
  v_previous_version text;
  v_next_version text;
begin
  select * into v_existing from public.long_term_items where id = v_id for update;
  if found and v_existing.revision <> coalesce(p_expected_revision, 0) and not p_force then
    return jsonb_build_object('status','conflict','entityType','long_term_item','entityKey',v_id,'cloudRevision',v_existing.revision,'cloudPayload',v_existing.payload);
  end if;

  v_previous_version := coalesce(nullif(v_existing.payload->>'currentVersion', ''), '未标注');
  v_next_version := coalesce(nullif(p_payload->>'currentVersion', ''), '未标注');
  v_revision := coalesce(v_existing.revision, 0) + 1;

  insert into public.long_term_items (id, payload, updated_at, revision, updated_by_member_id, deleted_at, deleted_by_member_id)
  values (v_id, p_payload || jsonb_build_object('revision',v_revision), now(), v_revision, p_actor_member_id, null, null)
  on conflict (id) do update set payload=excluded.payload, updated_at=excluded.updated_at, revision=excluded.revision,
    updated_by_member_id=excluded.updated_by_member_id, deleted_at=null, deleted_by_member_id=null;

  insert into public.audit_events (entity_type,entity_key,actor_member_id,action,before_payload,after_payload,changed_fields)
  values ('long_term_item',v_id,p_actor_member_id,case when v_existing.id is null then 'create' when p_force then 'force_overwrite' else 'update' end,
    v_existing.payload,p_payload || jsonb_build_object('revision',v_revision),public.jsonb_changed_fields(v_existing.payload,p_payload));

  if p_broadcast and v_existing.id is not null and v_previous_version is distinct from v_next_version then
    insert into public.team_notifications (
      kind, entity_type, entity_key, actor_member_id, title, message, metadata
    ) values (
      'version_update',
      'long_term_item',
      v_id,
      p_actor_member_id,
      coalesce(p_payload->>'title', '长期事项') || '版本已更新',
      v_previous_version || ' → ' || v_next_version,
      jsonb_build_object(
        'previousVersion', v_previous_version,
        'currentVersion', v_next_version,
        'versionStatus', coalesce(p_payload->>'versionStatus', '未标注')
      )
    );
  end if;

  return jsonb_build_object('status','ok','revision',v_revision,'payload',p_payload || jsonb_build_object('revision',v_revision));
end;
$$;

create or replace function public.mark_team_notification_read(
  p_notification_id uuid,
  p_member_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.team_notifications%rowtype;
begin
  update public.team_notifications
  set read_by_member_ids = array(
    select distinct value
    from unnest(read_by_member_ids || array[p_member_id]) as value
  )
  where id = p_notification_id
  returning * into v_row;

  if v_row.id is null then
    raise exception 'notification_not_found';
  end if;

  return to_jsonb(v_row);
end;
$$;

grant execute on function public.save_long_term_item(jsonb,bigint,text,boolean,boolean) to anon;
grant execute on function public.mark_team_notification_read(uuid,text) to anon;

commit;
