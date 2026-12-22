begin;

alter table public.social_accounts drop constraint social_accounts_platform_check;
alter table public.social_accounts add constraint social_accounts_platform_check
  check (
    payload->>'platform' is not null
    and payload->>'platform' in (
      '抖音', '小红书', '视频号', '快手', '哔哩哔哩', '微博', '知乎',
      '微信公众号', '豆瓣', '今日头条', '百家号',
      'X / Twitter（推特）', 'TikTok', 'Instagram', 'YouTube', 'Facebook',
      'Threads', 'LinkedIn', 'Pinterest', 'Reddit', 'Snapchat', 'Twitch',
      'Telegram', 'Discord', 'WhatsApp',
      '淘宝', '闲鱼', '即梦', '可灵', '海螺', '像素', '剪映', '其他'
    )
  );

commit;
