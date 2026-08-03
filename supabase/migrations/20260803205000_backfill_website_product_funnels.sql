begin;

-- 新版网站同步增加了产品漏斗。触发一次最近 30 天回填，避免排行只从发布当天开始积累。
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
  body := '{"days":30}'::jsonb,
  timeout_milliseconds := 120000
);

commit;
