begin;
create or replace function review_internal.notify_late_md_schedule()
returns trigger language plpgsql security definer set search_path=public,extensions,vault,net as $$
begin
  if new.review_date>=date '2026-12-20'
     and new.review_date<=(now() at time zone 'Asia/Shanghai')::date then
    perform net.http_post(
      url:='https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/review-md-reminder',
      headers:=jsonb_build_object(
        'Content-Type','application/json',
        'x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='genjintai_feishu_cron_secret' limit 1)
      ),
      body:='{"mode":"late"}'::jsonb,
      timeout_milliseconds:=120000
    );
  end if;
  return new;
end;
$$;
revoke all on function review_internal.notify_late_md_schedule() from public,anon,authenticated;
drop trigger if exists review_schedule_notify_late_md on public.review_schedules;
create trigger review_schedule_notify_late_md after insert on public.review_schedules
for each row execute function review_internal.notify_late_md_schedule();
commit;
