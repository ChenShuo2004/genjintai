begin;

-- Only member and date are stored; review text and Markdown stay in the browser.
create table if not exists public.review_checkins (
  member_id text not null references public.members(id),
  review_date date not null,
  created_at timestamptz not null default now(),
  primary key (member_id, review_date)
);
create index if not exists review_checkins_date_idx on public.review_checkins (review_date);
alter table public.review_checkins enable row level security;
create policy "review dates readable by team" on public.review_checkins for select to anon using (true);
create policy "review dates insertable by team" on public.review_checkins for insert to anon
  with check (exists (select 1 from public.members where id = member_id and is_active and role = 'member'));
create policy "review dates removable by team" on public.review_checkins for delete to anon using (true);
grant select, insert, delete on public.review_checkins to anon;
revoke update on public.review_checkins from anon;

create or replace function public.set_review_checkin(p_member_id text, p_review_date date, p_remove boolean default false)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if p_review_date is null or p_review_date > current_date + 1 or p_review_date < current_date - 3650 then
    raise exception 'Invalid review date';
  end if;
  if not exists (select 1 from public.members where id = p_member_id and is_active and role = 'member') then
    raise exception 'Invalid member';
  end if;
  if p_remove then
    delete from public.review_checkins where member_id = p_member_id and review_date = p_review_date;
  else
    insert into public.review_checkins(member_id,review_date) values (p_member_id,p_review_date)
    on conflict (member_id,review_date) do nothing;
  end if;
end;
$$;
revoke all on function public.set_review_checkin(text,date,boolean) from public;
grant execute on function public.set_review_checkin(text,date,boolean) to anon;

commit;
