begin;
-- Historical review content stays on each member's device. Only completion is recorded.
create table if not exists public.review_legacy_pack_status (
  member_id text primary key references public.members(id),
  completed_at timestamptz not null default now()
);
alter table public.review_legacy_pack_status enable row level security;
create policy "legacy pack status readable by team" on public.review_legacy_pack_status for select to anon using(true);
create policy "legacy pack status insertable by team" on public.review_legacy_pack_status for insert to anon
  with check (exists(select 1 from public.members where id=member_id and is_active and role='member'));
create policy "legacy pack status removable by team" on public.review_legacy_pack_status for delete to anon using(true);
grant select,insert,delete on public.review_legacy_pack_status to anon;

create or replace function public.set_review_legacy_pack_done(p_member_id text,p_done boolean)
returns void language plpgsql security invoker set search_path=public as $$
begin
  if not exists(select 1 from public.members where id=p_member_id and is_active and role='member') then
    raise exception 'Invalid member';
  end if;
  if p_done then
    insert into public.review_legacy_pack_status(member_id) values(p_member_id) on conflict do nothing;
  else
    delete from public.review_legacy_pack_status where member_id=p_member_id;
  end if;
end;
$$;
revoke all on function public.set_review_legacy_pack_done(text,boolean) from public;
grant execute on function public.set_review_legacy_pack_done(text,boolean) to anon;
commit;
