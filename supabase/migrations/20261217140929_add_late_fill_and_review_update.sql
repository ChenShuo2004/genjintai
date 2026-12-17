begin;

alter table public.feishu_reminder_deliveries
  drop constraint if exists feishu_reminder_deliveries_reminder_type_check;

alter table public.feishu_reminder_deliveries
  add constraint feishu_reminder_deliveries_reminder_type_check
  check (reminder_type in (
    'fill',
    'fill_followup',
    'review',
    'review_followup_check',
    'fill_final',
    'review_update'
  ));

alter table public.feishu_reminder_watchdog_alerts
  drop constraint if exists feishu_reminder_watchdog_alerts_monitored_type_check;

alter table public.feishu_reminder_watchdog_alerts
  add constraint feishu_reminder_watchdog_alerts_monitored_type_check
  check (monitored_type in ('fill_followup', 'review', 'fill_final', 'review_update'));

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
    'genjintai-feishu-review-reminder',
    'genjintai-feishu-fill-followup-watchdog',
    'genjintai-feishu-review-watchdog',
    'genjintai-feishu-fill-final-reminder',
    'genjintai-feishu-fill-final-watchdog',
    'genjintai-feishu-review-update',
    'genjintai-feishu-review-update-watchdog'
  );

  -- 21:00 Asia/Shanghai = 13:00 UTC：首次填写提醒。
  perform cron.schedule(
    'genjintai-feishu-fill-reminder',
    '0 13 * * *',
    $command$
      select net.http_post(
        url := 'https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/feishu-reminder',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (
            select decrypted_secret from vault.decrypted_secrets
            where name = 'genjintai_feishu_cron_secret' limit 1
          )
        ),
        body := '{"mode":"fill"}'::jsonb,
        timeout_milliseconds := 120000
      );
    $command$
  );

  -- 21:55 Asia/Shanghai = 13:55 UTC：仅艾特仍未提交的成员。
  perform cron.schedule(
    'genjintai-feishu-fill-followup-reminder',
    '55 13 * * *',
    $command$
      select net.http_post(
        url := 'https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/feishu-reminder',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (
            select decrypted_secret from vault.decrypted_secrets
            where name = 'genjintai_feishu_cron_secret' limit 1
          )
        ),
        body := '{"mode":"fill","followup":true}'::jsonb,
        timeout_milliseconds := 120000
      );
    $command$
  );

  -- 22:00 Asia/Shanghai = 14:00 UTC：检查 21:55 补填任务。
  perform cron.schedule(
    'genjintai-feishu-fill-followup-watchdog',
    '0 14 * * *',
    $command$
      select net.http_post(
        url := 'https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/feishu-reminder',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (
            select decrypted_secret from vault.decrypted_secrets
            where name = 'genjintai_feishu_cron_secret' limit 1
          )
        ),
        body := '{"mode":"monitor","monitorType":"fill_followup"}'::jsonb,
        timeout_milliseconds := 120000
      );
    $command$
  );

  -- 22:08 Asia/Shanghai = 14:08 UTC：发送第一版总结回看。
  perform cron.schedule(
    'genjintai-feishu-review-reminder',
    '8 14 * * *',
    $command$
      select net.http_post(
        url := 'https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/feishu-reminder',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (
            select decrypted_secret from vault.decrypted_secrets
            where name = 'genjintai_feishu_cron_secret' limit 1
          )
        ),
        body := '{"mode":"review"}'::jsonb,
        timeout_milliseconds := 180000
      );
    $command$
  );

  -- 22:13 Asia/Shanghai = 14:13 UTC：检查 22:08 回看，同时记录是否仍有人未填写。
  perform cron.schedule(
    'genjintai-feishu-review-watchdog',
    '13 14 * * *',
    $command$
      select net.http_post(
        url := 'https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/feishu-reminder',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (
            select decrypted_secret from vault.decrypted_secrets
            where name = 'genjintai_feishu_cron_secret' limit 1
          )
        ),
        body := '{"mode":"monitor","monitorType":"review"}'::jsonb,
        timeout_milliseconds := 180000
      );
    $command$
  );

  -- 22:15 Asia/Shanghai = 14:15 UTC：仅在 22:13 仍有人未填时再次艾特。
  perform cron.schedule(
    'genjintai-feishu-fill-final-reminder',
    '15 14 * * *',
    $command$
      select net.http_post(
        url := 'https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/feishu-reminder',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (
            select decrypted_secret from vault.decrypted_secrets
            where name = 'genjintai_feishu_cron_secret' limit 1
          )
        ),
        body := '{"mode":"fill","lateFollowup":true}'::jsonb,
        timeout_milliseconds := 120000
      );
    $command$
  );

  -- 22:20 Asia/Shanghai = 14:20 UTC：检查 22:15 再次补填提醒。
  perform cron.schedule(
    'genjintai-feishu-fill-final-watchdog',
    '20 14 * * *',
    $command$
      select net.http_post(
        url := 'https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/feishu-reminder',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (
            select decrypted_secret from vault.decrypted_secrets
            where name = 'genjintai_feishu_cron_secret' limit 1
          )
        ),
        body := '{"mode":"monitor","monitorType":"fill_final"}'::jsonb,
        timeout_milliseconds := 120000
      );
    $command$
  );

  -- 22:29 Asia/Shanghai = 14:29 UTC：仅在 22:13 仍有人未填时发送更新回看。
  perform cron.schedule(
    'genjintai-feishu-review-update',
    '29 14 * * *',
    $command$
      select net.http_post(
        url := 'https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/feishu-reminder',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (
            select decrypted_secret from vault.decrypted_secrets
            where name = 'genjintai_feishu_cron_secret' limit 1
          )
        ),
        body := '{"mode":"review","reviewUpdate":true}'::jsonb,
        timeout_milliseconds := 180000
      );
    $command$
  );

  -- 22:34 Asia/Shanghai = 14:34 UTC：检查 22:29 更新回看。
  perform cron.schedule(
    'genjintai-feishu-review-update-watchdog',
    '34 14 * * *',
    $command$
      select net.http_post(
        url := 'https://rxulkwaioookqszqfhbi.supabase.co/functions/v1/feishu-reminder',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (
            select decrypted_secret from vault.decrypted_secrets
            where name = 'genjintai_feishu_cron_secret' limit 1
          )
        ),
        body := '{"mode":"monitor","monitorType":"review_update"}'::jsonb,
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
