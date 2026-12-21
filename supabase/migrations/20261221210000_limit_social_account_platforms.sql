begin;

alter table public.social_accounts
  add constraint social_accounts_platform_check
  check (payload->>'platform' is not null and payload->>'platform' in ('抖音', '小红书', '视频号'));

commit;
