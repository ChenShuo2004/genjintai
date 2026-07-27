begin;

create table if not exists public.feishu_member_links (
  member_id text primary key references public.members(id) on delete cascade,
  feishu_open_id text not null unique,
  feishu_name text not null,
  synced_at timestamptz not null default now()
);

create table if not exists public.feishu_reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  reminder_date date not null,
  reminder_type text not null check (reminder_type in ('fill', 'review')),
  chat_id text not null,
  message_id text,
  status text not null check (status in ('sent', 'failed', 'dry_run')),
  summary jsonb not null default '{}'::jsonb,
  error_message text,
  sent_at timestamptz not null default now(),
  unique (reminder_date, reminder_type, chat_id)
);

alter table public.feishu_member_links enable row level security;
alter table public.feishu_reminder_deliveries enable row level security;

revoke all on public.feishu_member_links from anon, authenticated;
revoke all on public.feishu_reminder_deliveries from anon, authenticated;

create index if not exists feishu_reminder_deliveries_sent_idx
  on public.feishu_reminder_deliveries (sent_at desc);

commit;
