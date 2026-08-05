begin;

do $$
begin
  perform cron.unschedule(jobid)
  from cron.job
  where jobname = 'genjintai-website-analytics-sync';

  perform cron.schedule(
    'genjintai-website-analytics-sync',
    '0 13 * * *',
    $command$
      select net.http_post(
        url := 'https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/website-analytics-sync',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'genjintai_website_analytics_cron_secret'
            limit 1
          )
        ),
        body := '{"days":1}'::jsonb,
        timeout_milliseconds := 20000
      );
    $command$
  );
end;
$$;

commit;
