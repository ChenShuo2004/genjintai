begin;
select cron.unschedule(jobid)
from cron.job
where jobname='genjintai-review-md-delivery-watchdog';

-- Query the database directly, so a PostgREST authentication failure in the
-- primary Edge Function cannot hide the people who should receive a reminder.
select cron.schedule(
  'genjintai-review-md-delivery-watchdog',
  '26,36 1 * * *',
  $command$
    with local_day as (
      select
        (now() at time zone 'Asia/Shanghai')::date as day,
        (((now() at time zone 'Asia/Shanghai')::date + time '09:01') at time zone 'Asia/Shanghai') as cutoff
    ),
    writing as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name',m.name,'openId',coalesce(l.feishu_open_id,'')
      ) order by m.name),'[]'::jsonb) as people
      from local_day d
      join public.review_schedules s on s.review_date=d.day and s.created_at<d.cutoff
      join public.members m on m.id=s.member_id
      left join public.feishu_member_links l on l.member_id=s.member_id
      where not exists (
        select 1 from public.review_checkins c
        where c.member_id=s.member_id and c.review_date=d.day
      )
    ),
    packing as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name',m.name,'openId',coalesce(l.feishu_open_id,''),
        'batchNo',b.batch_no,'reviewDates',b.review_dates
      ) order by m.name,b.batch_no),'[]'::jsonb) as people
      from local_day d
      join public.review_md_batches b on b.sent_at is null and b.created_at<d.cutoff
      join public.members m on m.id=b.member_id
      left join public.feishu_member_links l on l.member_id=b.member_id
    )
    select net.http_post(
      url:='https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/review-md-reminder',
      headers:=jsonb_build_object(
        'Content-Type','application/json',
        'x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='genjintai_feishu_cron_secret' limit 1)
      ),
      body:=jsonb_build_object(
        'mode','alert',
        'ownerOpenId',coalesce((select feishu_open_id from public.feishu_member_links where member_id='1' limit 1),''),
        'writingDue',w.people,
        'packingDue',p.people
      ),
      timeout_milliseconds:=120000
    )
    from local_day d cross join writing w cross join packing p
    where jsonb_array_length(w.people)+jsonb_array_length(p.people)>0
      and not exists (
        select 1 from public.review_md_reminder_deliveries
        where message_key='daily:'||d.day::text and status='sent'
      )
      and not exists (
        select 1 from public.review_md_reminder_deliveries
        where message_key='alert:'||d.day::text and status='sent'
      );
  $command$
);
commit;
