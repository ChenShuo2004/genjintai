begin;

revoke insert, update, delete on public.daily_entries from anon;
revoke insert, update, delete on public.long_term_items from anon;
revoke insert, update, delete on public.social_accounts from anon;

grant select on public.daily_entries to anon;
grant select on public.long_term_items to anon;
grant select on public.social_accounts to anon;
grant select on public.members to anon;

drop policy if exists "anon can insert daily entries" on public.daily_entries;
drop policy if exists "anon can update daily entries" on public.daily_entries;
drop policy if exists "anon can delete daily entries" on public.daily_entries;
drop policy if exists "anon can insert long term items" on public.long_term_items;
drop policy if exists "anon can update long term items" on public.long_term_items;
drop policy if exists "anon can delete long term items" on public.long_term_items;
drop policy if exists "anon can insert social accounts" on public.social_accounts;
drop policy if exists "anon can update social accounts" on public.social_accounts;
drop policy if exists "anon can delete social accounts" on public.social_accounts;

commit;
