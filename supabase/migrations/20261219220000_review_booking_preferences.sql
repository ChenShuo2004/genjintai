begin;
-- Scheduling parameters only. No review text or Markdown is stored here.
create table if not exists public.review_booking_preferences (
  member_id text primary key references public.members(id),
  booking_mode text not null check (booking_mode in ('single','count','month')),
  interval_days integer not null check (interval_days between 1 and 90),
  booking_count integer not null check (booking_count between 1 and 30),
  updated_at timestamptz not null default now()
);
alter table public.review_booking_preferences enable row level security;
create policy "booking preferences readable by team" on public.review_booking_preferences for select to anon using (true);
create policy "booking preferences insertable by team" on public.review_booking_preferences for insert to anon
  with check (exists(select 1 from public.members where id=member_id and is_active and role='member'));
create policy "booking preferences updateable by team" on public.review_booking_preferences for update to anon
  using (true) with check (exists(select 1 from public.members where id=member_id and is_active and role='member'));
grant select,insert,update on public.review_booking_preferences to anon;
revoke delete on public.review_booking_preferences from anon;
commit;
