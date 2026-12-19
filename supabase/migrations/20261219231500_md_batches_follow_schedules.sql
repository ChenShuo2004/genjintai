begin;
-- A late review check-in must not move the four-review packing reminder.
drop trigger if exists review_checkin_make_md_batch on public.review_checkins;
drop function if exists review_internal.make_md_batch();

-- A booked date that has entered a due MD batch stays in that batch.
create or replace function public.set_review_schedule(p_member_id text,p_review_date date,p_remove boolean default false)
returns void language plpgsql security invoker set search_path=public as $$
begin
  if p_review_date is null or p_review_date < current_date-3650 or p_review_date > current_date+365
     or (not p_remove and p_review_date < current_date) then
    raise exception 'Invalid schedule date';
  end if;
  if not exists(select 1 from public.members where id=p_member_id and is_active and role='member') then
    raise exception 'Invalid member';
  end if;
  if p_remove then
    if exists(select 1 from public.review_md_batches where member_id=p_member_id and p_review_date=any(review_dates)) then
      raise exception 'This date is already in an MD batch';
    end if;
    delete from public.review_schedules where member_id=p_member_id and review_date=p_review_date;
  else
    insert into public.review_schedules(member_id,review_date) values(p_member_id,p_review_date)
    on conflict(member_id,review_date) do nothing;
  end if;
end;
$$;
commit;
