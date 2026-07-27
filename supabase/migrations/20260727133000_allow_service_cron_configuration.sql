begin;

grant execute on function public.configure_feishu_reminder_cron(text) to service_role;
grant execute on function public.disable_feishu_reminder_cron() to service_role;

commit;
