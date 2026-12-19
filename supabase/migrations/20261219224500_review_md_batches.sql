begin;

-- Each batch freezes four review dates. No Markdown or review text is uploaded.
create table if not exists public.review_md_batches (
  id uuid primary key default gen_random_uuid(),
  member_id text not null references public.members(id),
  batch_no integer not null,
  review_dates date[] not null check (array_length(review_dates,1)=4),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique(member_id,batch_no)
);
create index if not exists review_md_batches_pending_idx on public.review_md_batches(sent_at,created_at) where sent_at is null;
alter table public.review_md_batches enable row level security;
create policy "review batch status readable by team" on public.review_md_batches for select to anon using(true);
create policy "review batch status updateable by team" on public.review_md_batches for update to anon
  using(true) with check(true);
grant select,update on public.review_md_batches to anon;
revoke insert,delete on public.review_md_batches from anon;

create table if not exists public.review_md_reminder_deliveries (
  message_key text primary key,
  status text not null check(status in('sent','failed')),
  message_id text,
  summary jsonb not null default '{}'::jsonb,
  sent_at timestamptz not null default now()
);
alter table public.review_md_reminder_deliveries enable row level security;
revoke all on public.review_md_reminder_deliveries from anon,authenticated;

create or replace function public.set_review_md_batch_sent(p_batch_id uuid,p_member_id text,p_sent boolean)
returns void language plpgsql security invoker set search_path=public as $$
begin
  if not exists(select 1 from public.review_md_batches where id=p_batch_id and member_id=p_member_id) then
    raise exception 'Review batch not found for member';
  end if;
  update public.review_md_batches set sent_at=case when p_sent then coalesce(sent_at,now()) else null end
  where id=p_batch_id and member_id=p_member_id;
end;
$$;
revoke all on function public.set_review_md_batch_sent(uuid,text,boolean) from public;
grant execute on function public.set_review_md_batch_sent(uuid,text,boolean) to anon;

create schema if not exists review_internal;
revoke all on schema review_internal from public,anon,authenticated;
create or replace function review_internal.make_md_batch()
returns trigger language plpgsql security definer set search_path=public,extensions,vault,net as $$
declare
  v_dates date[];
  v_id uuid;
  v_no integer;
begin
  if new.review_date < date '2026-12-20' or (new.created_at at time zone 'Asia/Shanghai')::date < date '2026-12-20' then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('review-md-'||new.member_id));
  select array_agg(q.review_date order by q.created_at,q.review_date) into v_dates
  from (
    select c.review_date,c.created_at
    from public.review_checkins c
    where c.member_id=new.member_id
      and c.review_date>=date '2026-12-20'
      and (c.created_at at time zone 'Asia/Shanghai')::date>=date '2026-12-20'
      and not exists (
        select 1 from public.review_md_batches b where b.member_id=c.member_id and c.review_date=any(b.review_dates)
      )
    order by c.created_at,c.review_date
    limit 4
  ) q;
  if coalesce(array_length(v_dates,1),0)<4 then return new; end if;
  select coalesce(max(batch_no),0)+1 into v_no from public.review_md_batches where member_id=new.member_id;
  insert into public.review_md_batches(member_id,batch_no,review_dates)
  values(new.member_id,v_no,v_dates) returning id into v_id;
  perform net.http_post(
    url:='https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/review-md-reminder',
    headers:=jsonb_build_object(
      'Content-Type','application/json',
      'x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='genjintai_feishu_cron_secret' limit 1)
    ),
    body:=jsonb_build_object('mode','immediate','batchId',v_id),
    timeout_milliseconds:=120000
  );
  return new;
end;
$$;
revoke all on function review_internal.make_md_batch() from public,anon,authenticated;
drop trigger if exists review_checkin_make_md_batch on public.review_checkins;
create trigger review_checkin_make_md_batch after insert on public.review_checkins
for each row execute function review_internal.make_md_batch();

-- 09:01 Asia/Shanghai = 01:01 UTC. Repeat until the member marks the batch sent.
select cron.schedule(
  'genjintai-review-md-daily-reminder','1 1 * * *',
  $command$
    select net.http_post(
      url:='https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/review-md-reminder',
      headers:=jsonb_build_object(
        'Content-Type','application/json',
        'x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='genjintai_feishu_cron_secret' limit 1)
      ),
      body:='{"mode":"daily"}'::jsonb,
      timeout_milliseconds:=120000
    );
  $command$
);
commit;
