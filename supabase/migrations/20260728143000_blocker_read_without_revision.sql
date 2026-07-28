begin;

create or replace function public.update_blocker_state(
  p_member_id text,
  p_entry_date date,
  p_status text,
  p_actor_member_id text,
  p_resolution_note text default null,
  p_mark_read boolean default false,
  p_expected_revision bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.daily_entries%rowtype;
  v_payload jsonb;
  v_revision bigint;
  v_actor_name text;
  v_should_notify_requester boolean;
  v_read_at timestamptz;
begin
  select * into v_existing from public.daily_entries
  where member_id=p_member_id and entry_date=p_entry_date and deleted_at is null
  for update;
  if not found then raise exception 'daily_entry_not_found'; end if;
  if p_expected_revision is not null and v_existing.revision <> p_expected_revision then
    return jsonb_build_object('status','conflict','entityType','daily_entry','entityKey',p_member_id||':'||p_entry_date,'cloudRevision',v_existing.revision,'cloudPayload',v_existing.payload);
  end if;
  if p_status not in ('open','in_progress','resolved') then raise exception 'invalid_blocker_status'; end if;
  if p_status='resolved' and coalesce(trim(p_resolution_note),'')='' then raise exception 'resolution_note_required'; end if;

  if p_mark_read
    and p_status = coalesce(v_existing.blocker_status, 'open')
    and coalesce(trim(p_resolution_note), '') = ''
  then
    v_read_at := coalesce(v_existing.blocker_read_at, now());
    v_payload := v_existing.payload || jsonb_build_object(
      'blockerReadAt', v_read_at
    );

    update public.daily_entries set
      payload=v_payload,
      blocker_read_at=v_read_at
    where member_id=p_member_id and entry_date=p_entry_date;

    return jsonb_build_object(
      'status','ok',
      'revision',v_existing.revision,
      'payload',v_payload
    );
  end if;

  v_should_notify_requester :=
    p_status = 'resolved'
    and v_existing.blocker_status is distinct from 'resolved'
    and p_actor_member_id is distinct from p_member_id;

  v_revision := v_existing.revision + 1;
  v_payload := v_existing.payload || jsonb_build_object(
    'blockerStatus', p_status,
    'blockerReadAt', case when p_mark_read then coalesce(v_existing.blocker_read_at, now()) else v_existing.blocker_read_at end,
    'blockerStatusUpdatedAt', now(),
    'blockerResolvedAt', case when p_status='resolved' then now() else null end,
    'blockerResolvedBy', case when p_status='resolved' then p_actor_member_id else null end,
    'blockerResolutionNote', case when p_status='resolved' then p_resolution_note else '' end,
    'revision', v_revision
  );

  update public.daily_entries set
    payload=v_payload,
    revision=v_revision,
    updated_at=now(),
    updated_by_member_id=p_actor_member_id,
    blocker_status=p_status,
    blocker_read_at=case when p_mark_read then coalesce(blocker_read_at,now()) else blocker_read_at end,
    blocker_status_updated_at=now(),
    blocker_resolved_at=case when p_status='resolved' then now() else null end,
    blocker_resolved_by=case when p_status='resolved' then p_actor_member_id else null end,
    blocker_resolution_note=case when p_status='resolved' then p_resolution_note else null end
  where member_id=p_member_id and entry_date=p_entry_date;

  insert into public.audit_events (entity_type,entity_key,actor_member_id,action,before_payload,after_payload,changed_fields)
  values ('daily_entry',p_member_id||':'||p_entry_date,p_actor_member_id,'blocker_update',v_existing.payload,v_payload,
    public.jsonb_changed_fields(v_existing.payload,v_payload));

  if v_should_notify_requester then
    select name into v_actor_name
    from public.members
    where id = p_actor_member_id;

    insert into public.team_notifications (
      kind, entity_type, entity_key, actor_member_id, title, message, metadata
    ) values (
      'blocker_resolved',
      'daily_entry',
      p_member_id || ':' || p_entry_date,
      p_actor_member_id,
      coalesce(v_actor_name, '协助成员') || '已解决你的协助请求',
      p_resolution_note,
      jsonb_build_object(
        'targetMemberId', p_member_id,
        'requesterMemberId', p_member_id,
        'resolverMemberId', p_actor_member_id,
        'entryDate', p_entry_date,
        'blockerDescription', coalesce(v_existing.payload->>'blockerDescription', ''),
        'resolutionNote', p_resolution_note
      )
    );
  end if;

  return jsonb_build_object('status','ok','revision',v_revision,'payload',v_payload);
end;
$$;

grant execute on function public.update_blocker_state(text,date,text,text,text,boolean,bigint) to anon;

commit;
