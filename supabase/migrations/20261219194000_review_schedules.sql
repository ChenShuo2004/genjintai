begin;

-- Only member/date are stored; review text never enters this table.
create table if not exists public.review_schedules (
  member_id text not null references public.members(id),
  review_date date not null,
  created_at timestamptz not null default now(),
  primary key (member_id, review_date)
);
create index if not exists review_schedules_date_idx on public.review_schedules(review_date);
alter table public.review_schedules enable row level security;
create policy "review schedules readable by team" on public.review_schedules for select to anon using (true);
create policy "review schedules insertable by team" on public.review_schedules for insert to anon
  with check (exists (select 1 from public.members where id=member_id and is_active and role='member'));
create policy "review schedules removable by team" on public.review_schedules for delete to anon using (true);
grant select,insert,delete on public.review_schedules to anon;
revoke update on public.review_schedules from anon;

create or replace function public.set_review_schedule(p_member_id text,p_review_date date,p_remove boolean default false)
returns void language plpgsql security invoker set search_path=public as $$
begin
  if p_review_date is null or p_review_date < current_date or p_review_date > current_date+365 then
    raise exception 'Invalid schedule date';
  end if;
  if not exists(select 1 from public.members where id=p_member_id and is_active and role='member') then
    raise exception 'Invalid member';
  end if;
  if p_remove then
    delete from public.review_schedules where member_id=p_member_id and review_date=p_review_date;
  else
    insert into public.review_schedules(member_id,review_date) values(p_member_id,p_review_date)
    on conflict(member_id,review_date) do nothing;
  end if;
end;
$$;
revoke all on function public.set_review_schedule(text,date,boolean) from public;
grant execute on function public.set_review_schedule(text,date,boolean) to anon;

alter table public.feishu_reminder_deliveries drop constraint if exists feishu_reminder_deliveries_reminder_type_check;
alter table public.feishu_reminder_deliveries add constraint feishu_reminder_deliveries_reminder_type_check
  check (reminder_type in ('fill','fill_followup','review','review_followup_check','fill_final','review_update','review_schedule'));

-- 09:01 Asia/Shanghai = 01:01 UTC. The Edge Function checks a secret and delivery log.
select cron.schedule(
  'genjintai-review-schedule-reminder',
  '1 1 * * *',
  $command$
    select net.http_post(
      url := 'https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/review-schedule-reminder',
      headers := jsonb_build_object(
        'Content-Type','application/json',
        'x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='genjintai_feishu_cron_secret' limit 1)
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  $command$
);

commit;
