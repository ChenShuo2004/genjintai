begin;

do $$
begin
  if (select count(*) from public.social_accounts) <> 29
    or (select count(*) from public.audit_events where entity_type = 'social_account') <> 45
    or (select count(*) from public.team_notifications where entity_type = 'social_account') <> 0 then
    raise exception 'Social account records changed after the archive; export again before clearing';
  end if;
end;
$$;

delete from public.team_notifications where entity_type = 'social_account';
delete from public.audit_events where entity_type = 'social_account';
delete from public.social_accounts;

-- Prevent old browser tabs from recreating an archived account. New IDs remain writable.
alter table public.social_accounts add constraint social_accounts_archived_id_guard
  check (id <> all (array[
  'account-1784949119432',
  'account-1784969919436',
  'account-1784969966390',
  'account-1784970076223',
  'account-1785063604613',
  'account-1785063644873',
  'account-1785063684426',
  'account-1785063745986',
  'account-1785063826302',
  'account-1785153136291',
  'account-1785241326106',
  'account-1785244157293',
  'account-1785585609664',
  'account-1785585694498',
  'account-1785939419130',
  'account-1787063548789',
  'account-1787235321936',
  'account-1787235340687',
  'account-1787560287494',
  'account-1787560578853',
  'account-1787711276675',
  'account-1787846026854',
  'account-1787846089100',
  'account-1788268943083',
  'account-1788269194897',
  'account-1788527368377',
  'account-1788527416340',
  'account-1788527642767',
  'account-1788957348324'
  ]::text[]));

commit;
