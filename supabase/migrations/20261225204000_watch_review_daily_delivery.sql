begin;
-- pg_cron only confirms that pg_net queued a request. Check the actual delivery
-- after the primary run and both retries; alert the team if it is still missing.
select cron.schedule(
  'genjintai-review-md-delivery-watchdog',
  '26,36 1 * * *',
  $command$
    with local_day as (
      select
        (now() at time zone 'Asia/Shanghai')::date as day,
        (((now() at time zone 'Asia/Shanghai')::date + time '09:01') at time zone 'Asia/Shanghai') as cutoff
    )
    select net.http_post(
      url:='https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/review-md-reminder',
      headers:=jsonb_build_object(
        'Content-Type','application/json',
        'x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='genjintai_feishu_cron_secret' limit 1)
      ),
      body:=jsonb_build_object(
        'mode','alert',
        'ownerOpenId',coalesce((select feishu_open_id from public.feishu_member_links where member_id='1' limit 1),'')
      ),
      timeout_milliseconds:=120000
    )
    from local_day d
    where not exists (
      select 1 from public.review_md_reminder_deliveries
      where message_key='daily:'||d.day::text and status='sent'
    )
    and not exists (
      select 1 from public.review_md_reminder_deliveries
      where message_key='alert:'||d.day::text and status='sent'
    )
    and (
      exists (
        select 1 from public.review_schedules s
        where s.review_date=d.day and s.created_at<d.cutoff
          and not exists (
            select 1 from public.review_checkins c
            where c.member_id=s.member_id and c.review_date=d.day
          )
      )
      or exists (
        select 1 from public.review_md_batches b
        where b.sent_at is null and b.created_at<d.cutoff
      )
    );
  $command$
);
commit;
