begin;

alter table public.feishu_reminder_deliveries
  drop constraint if exists feishu_reminder_deliveries_reminder_type_check;

alter table public.feishu_reminder_deliveries
  add constraint feishu_reminder_deliveries_reminder_type_check
  check (reminder_type in ('fill', 'fill_followup', 'review'));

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
  where jobname in (
    'genjintai-feishu-fill-reminder',
    'genjintai-feishu-fill-followup-reminder',
    'genjintai-feishu-review-reminder'
  );

  -- 21:00 Asia/Shanghai = 13:00 UTC：群内首次填写提醒。
  perform cron.schedule(
    'genjintai-feishu-fill-reminder',
    '0 13 * * *',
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

  -- 22:30 Asia/Shanghai = 14:30 UTC：仅艾特仍未正式提交的成员。
  perform cron.schedule(
    'genjintai-feishu-fill-followup-reminder',
    '30 14 * * *',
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
        body := '{"mode":"fill","followup":true}'::jsonb,
        timeout_milliseconds := 10000
      );
    $command$
  );

  -- 22:59 Asia/Shanghai = 14:59 UTC：避开整点限流，发送到独立回看群。
  perform cron.schedule(
    'genjintai-feishu-review-reminder',
    '59 14 * * *',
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
        timeout_milliseconds := 120000
      );
    $command$
  );
end;
$$;

revoke all on function public.configure_feishu_reminder_cron(text) from public, anon, authenticated;
grant execute on function public.configure_feishu_reminder_cron(text) to service_role;

do $$
declare
  v_cron_secret text;
begin
  select decrypted_secret into v_cron_secret
  from vault.decrypted_secrets
  where name = 'genjintai_feishu_cron_secret'
  limit 1;

  if v_cron_secret is null then
    raise exception 'genjintai_feishu_cron_secret is missing';
  end if;

  perform public.configure_feishu_reminder_cron(v_cron_secret);
end;
$$;

commit;
