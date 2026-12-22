begin;

-- 1. 团队知识库表（含版本历史存储在 payload.versions 中，支持乐观锁与软删除）
create table if not exists public.knowledge_docs (
  id text primary key,
  payload jsonb not null default '{}'::jsonb,
  revision bigint not null default 1,
  updated_by_member_id text,
  deleted_at timestamptz,
  deleted_by_member_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists knowledge_docs_active_idx
  on public.knowledge_docs (updated_at desc)
  where deleted_at is null;

alter table public.knowledge_docs enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'knowledge_docs' and policyname = 'knowledge_docs_read_all'
  ) then
    create policy knowledge_docs_read_all
      on public.knowledge_docs for select
      using (true);
  end if;
end $$;

-- 2. 自媒体账号周期指标快照表（兼容人工更新与后续 Monid 等第三方 API 每 7 天自动同步）
create table if not exists public.social_account_metrics_snapshots (
  id uuid primary key default gen_random_uuid(),
  account_id text not null,
  platform text not null,
  snapshot_date date not null default current_date,
  followers integer not null default 0,
  followers_delta_7d integer not null default 0,
  posts_7d integer not null default 0,
  likes_7d integer not null default 0,
  saves_7d integer not null default 0,
  comments_7d integer not null default 0,
  exposure_7d integer not null default 0,
  source text not null default 'manual' check (source in ('manual', 'daily_entry', 'monid', 'api')),
  raw_payload jsonb not null default '{}'::jsonb,
  synced_by_member_id text,
  synced_at timestamptz not null default now(),
  unique (account_id, snapshot_date, source)
);

create index if not exists social_account_metrics_snapshots_account_idx
  on public.social_account_metrics_snapshots (account_id, snapshot_date desc);

alter table public.social_account_metrics_snapshots enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'social_account_metrics_snapshots' and policyname = 'social_metrics_read_all'
  ) then
    create policy social_metrics_read_all
      on public.social_account_metrics_snapshots for select
      using (true);
  end if;
end $$;

-- 3. 扩展 audit_events 允许记录 knowledge_doc
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'audit_events_entity_type_check'
  ) then
    alter table public.audit_events drop constraint audit_events_entity_type_check;
  end if;
  alter table public.audit_events
    add constraint audit_events_entity_type_check
    check (entity_type in ('daily_entry', 'long_term_item', 'social_account', 'knowledge_doc'));
end $$;

-- 4. 保存团队知识库文档 RPC（乐观锁 + 审计日志）
create or replace function public.save_knowledge_doc(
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
  v_existing public.knowledge_docs%rowtype;
  v_revision bigint;
  v_action text;
  v_saved_payload jsonb;
begin
  if v_id is null or length(trim(v_id)) = 0 then
    raise exception 'missing_knowledge_doc_id';
  end if;

  if not exists (select 1 from public.members where id = p_actor_member_id and is_active) then
    raise exception 'unknown_actor';
  end if;

  select * into v_existing from public.knowledge_docs where id = v_id;

  if found and not p_force and p_expected_revision > 0 and v_existing.revision <> p_expected_revision then
    return jsonb_build_object(
      'status', 'conflict',
      'cloudRevision', v_existing.revision,
      'cloudPayload', v_existing.payload
    );
  end if;

  if found then
    v_revision := v_existing.revision + 1;
    v_action := case when p_force then 'force_overwrite' else 'update' end;
  else
    v_revision := 1;
    v_action := 'create';
  end if;

  v_saved_payload := p_payload || jsonb_build_object(
    'revision', v_revision,
    'updatedByMemberId', p_actor_member_id,
    'updatedAt', coalesce(p_payload->>'updatedAt', now()::text)
  );

  insert into public.knowledge_docs (id, payload, revision, updated_by_member_id, deleted_at, deleted_by_member_id, updated_at)
  values (v_id, v_saved_payload, v_revision, p_actor_member_id, null, null, now())
  on conflict (id) do update
  set
    payload = excluded.payload,
    revision = excluded.revision,
    updated_by_member_id = excluded.updated_by_member_id,
    deleted_at = null,
    deleted_by_member_id = null,
    updated_at = now();

  insert into public.audit_events (entity_type, entity_key, actor_member_id, action, before_payload, after_payload, changed_fields)
  values (
    'knowledge_doc',
    v_id,
    p_actor_member_id,
    v_action,
    v_existing.payload,
    v_saved_payload,
    public.jsonb_changed_fields(v_existing.payload, v_saved_payload)
  );

  return jsonb_build_object(
    'status', 'ok',
    'revision', v_revision,
    'payload', v_saved_payload
  );
end;
$$;

-- 5. 记录单次账号指标快照 RPC（人工/第三方接口统一入口）
create or replace function public.upsert_social_account_snapshot(
  p_account_id text,
  p_platform text,
  p_snapshot_date date,
  p_followers integer,
  p_followers_delta_7d integer default 0,
  p_posts_7d integer default 0,
  p_likes_7d integer default 0,
  p_saves_7d integer default 0,
  p_comments_7d integer default 0,
  p_exposure_7d integer default 0,
  p_source text default 'manual',
  p_raw_payload jsonb default '{}'::jsonb,
  p_actor_member_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.social_account_metrics_snapshots%rowtype;
begin
  insert into public.social_account_metrics_snapshots (
    account_id,
    platform,
    snapshot_date,
    followers,
    followers_delta_7d,
    posts_7d,
    likes_7d,
    saves_7d,
    comments_7d,
    exposure_7d,
    source,
    raw_payload,
    synced_by_member_id,
    synced_at
  )
  values (
    p_account_id,
    p_platform,
    coalesce(p_snapshot_date, current_date),
    greatest(coalesce(p_followers, 0), 0),
    coalesce(p_followers_delta_7d, 0),
    greatest(coalesce(p_posts_7d, 0), 0),
    greatest(coalesce(p_likes_7d, 0), 0),
    greatest(coalesce(p_saves_7d, 0), 0),
    greatest(coalesce(p_comments_7d, 0), 0),
    greatest(coalesce(p_exposure_7d, 0), 0),
    coalesce(nullif(p_source, ''), 'manual'),
    coalesce(p_raw_payload, '{}'::jsonb),
    p_actor_member_id,
    now()
  )
  on conflict (account_id, snapshot_date, source) do update
  set
    followers = excluded.followers,
    followers_delta_7d = excluded.followers_delta_7d,
    posts_7d = excluded.posts_7d,
    likes_7d = excluded.likes_7d,
    saves_7d = excluded.saves_7d,
    comments_7d = excluded.comments_7d,
    exposure_7d = excluded.exposure_7d,
    raw_payload = excluded.raw_payload,
    synced_by_member_id = excluded.synced_by_member_id,
    synced_at = now()
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

-- 6. 开启 realtime 订阅（幂等）
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'knowledge_docs'
  ) then
    alter publication supabase_realtime add table public.knowledge_docs;
  end if;
exception when others then
  null;
end $$;

commit;
