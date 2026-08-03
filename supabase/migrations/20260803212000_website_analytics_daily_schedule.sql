begin;

create or replace function public.configure_website_analytics_cron(p_cron_secret text)
returns void
language plpgsql
security definer
set search_path = public, extensions, vault, cron
as $$
declare
  v_secret_id uuid;
begin
  if coalesce(length(trim(p_cron_secret)), 0) < 32 then
    raise exception 'cron secret is missing or too short';
  end if;

  select id into v_secret_id
  from vault.secrets
  where name = 'genjintai_website_analytics_cron_secret'
  limit 1;

  if v_secret_id is null then
    perform vault.create_secret(
      p_cron_secret,
      'genjintai_website_analytics_cron_secret',
      '跟进台网站数据同步 Edge Function 的认证密钥'
    );
  else
    perform vault.update_secret(v_secret_id, p_cron_secret);
  end if;

  perform cron.unschedule(jobid)
  from cron.job
  where jobname = 'genjintai-website-analytics-sync';

  -- pg_cron 使用 UTC；13:00 UTC 对应 Asia/Shanghai 21:00。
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
        timeout_milliseconds := 120000
      );
    $command$
  );
end;
$$;

revoke all on function public.configure_website_analytics_cron(text) from public, anon, authenticated;
grant execute on function public.configure_website_analytics_cron(text) to service_role;

-- 立即把已存在的任务改为每天 21:00，不等待下一次 activate 调用。
select cron.unschedule(jobid)
from cron.job
where jobname = 'genjintai-website-analytics-sync';

select cron.schedule(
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
      timeout_milliseconds := 120000
    );
  $command$
);

commit;
