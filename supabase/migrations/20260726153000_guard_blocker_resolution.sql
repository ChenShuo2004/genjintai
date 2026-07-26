begin;

create or replace function public.normalize_daily_blocker_resolution()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_blocker_type text := coalesce(new.payload->>'blockerType', 'none');
  v_blocker_status text := coalesce(
    nullif(new.payload->>'blockerStatus', ''),
    new.blocker_status,
    'open'
  );
  v_has_resolution_evidence boolean :=
    coalesce(new.payload->>'blockerResolvedAt', '') <> ''
    and coalesce(new.payload->>'blockerResolvedBy', '') <> ''
    and coalesce(new.payload->>'blockerResolutionNote', '') <> ''
    and new.blocker_resolved_at is not null
    and coalesce(new.blocker_resolved_by, '') <> ''
    and coalesce(new.blocker_resolution_note, '') <> '';
begin
  if v_blocker_type <> 'none'
     and v_blocker_status = 'resolved'
     and not v_has_resolution_evidence then
    new.blocker_status := 'open';
    new.blocker_status_updated_at := now();
    new.blocker_resolved_at := null;
    new.blocker_resolved_by := null;
    new.blocker_resolution_note := null;
    new.payload := jsonb_set(
      jsonb_set(
        jsonb_set(
          jsonb_set(
            coalesce(new.payload, '{}'::jsonb),
            '{blockerStatus}',
            '"open"'::jsonb,
            true
          ),
          '{blockerResolvedAt}',
          'null'::jsonb,
          true
        ),
        '{blockerResolvedBy}',
        '""'::jsonb,
        true
      ),
      '{blockerResolutionNote}',
      '""'::jsonb,
      true
    );
  end if;

  return new;
end;
$$;

drop trigger if exists normalize_daily_blocker_resolution_before_write
  on public.daily_entries;

create trigger normalize_daily_blocker_resolution_before_write
before insert or update on public.daily_entries
for each row execute function public.normalize_daily_blocker_resolution();

update public.daily_entries
set
  blocker_status = 'open',
  blocker_status_updated_at = now(),
  blocker_resolved_at = null,
  blocker_resolved_by = null,
  blocker_resolution_note = null,
  payload = jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(payload, '{blockerStatus}', '"open"'::jsonb, true),
        '{blockerResolvedAt}', 'null'::jsonb, true
      ),
      '{blockerResolvedBy}', '""'::jsonb, true
    ),
    '{blockerResolutionNote}', '""'::jsonb, true
  )
where coalesce(payload->>'blockerType', 'none') <> 'none'
  and coalesce(nullif(payload->>'blockerStatus', ''), blocker_status) = 'resolved'
  and (
    coalesce(payload->>'blockerResolvedAt', '') = ''
    or coalesce(payload->>'blockerResolvedBy', '') = ''
    or coalesce(payload->>'blockerResolutionNote', '') = ''
    or blocker_resolved_at is null
    or coalesce(blocker_resolved_by, '') = ''
    or coalesce(blocker_resolution_note, '') = ''
  );

commit;
