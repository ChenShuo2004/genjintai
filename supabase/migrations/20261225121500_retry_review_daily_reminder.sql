begin;
-- The 09:01 request can fail after pg_cron has successfully queued it.
-- The edge function uses a per-day delivery key, so these retries skip sent days.
select cron.schedule(
  'genjintai-review-md-daily-retry',
  '6,16 1 * * *',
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
