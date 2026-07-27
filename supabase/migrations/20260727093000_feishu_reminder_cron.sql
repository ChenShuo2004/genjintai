begin;

create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

create or replace function public.configure_feishu_reminder_cron(p_cron_secret text)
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
  where name = 'genjintai_feishu_cron_secret'
  limit 1;

  if v_secret_id is null then
    perform vault.create_secret(
      p_cron_secret,
      'genjintai_feishu_cron_secret',
      '跟进台飞书提醒调用 Edge Function 的认证密钥'
    );
  else
    perform vault.update_secret(v_secret_id, p_cron_secret);
  end if;

  perform cron.unschedule(jobid)
  from cron.job
  where jobname in ('genjintai-feishu-fill-reminder', 'genjintai-feishu-review-reminder');

  perform cron.schedule(
    'genjintai-feishu-fill-reminder',
    '0 10 * * *',
    $command$
      select net.http_post(
        url := 'https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/feishu-reminder',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'genjintai_feishu_cron_secret'
            limit 1
          )
        ),
        body := '{"mode":"fill"}'::jsonb,
        timeout_milliseconds := 10000
      );
    $command$
  );

  perform cron.schedule(
    'genjintai-feishu-review-reminder',
    '30 13 * * *',
    $command$
      select net.http_post(
        url := 'https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/feishu-reminder',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'genjintai_feishu_cron_secret'
            limit 1
          )
        ),
        body := '{"mode":"review"}'::jsonb,
        timeout_milliseconds := 10000
      );
    $command$
  );
end;
$$;

create or replace function public.disable_feishu_reminder_cron()
returns void
language plpgsql
security definer
set search_path = public, cron
as $$
begin
  perform cron.unschedule(jobid)
  from cron.job
  where jobname in ('genjintai-feishu-fill-reminder', 'genjintai-feishu-review-reminder');
end;
$$;

revoke all on function public.configure_feishu_reminder_cron(text) from public, anon, authenticated;
revoke all on function public.disable_feishu_reminder_cron() from public, anon, authenticated;

commit;
