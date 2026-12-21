begin;

do $$
begin
  if (select count(*) from public.long_term_items) <> 24
    or (select count(*) from public.audit_events where entity_type = 'long_term_item') <> 30
    or (select count(*) from public.team_notifications where entity_type = 'long_term_item') <> 3 then
    raise exception 'Long-term records changed after the archive; export again before clearing';
  end if;
end;
$$;

revoke execute on function public.save_long_term_item(jsonb,bigint,text,boolean) from public, anon;
revoke execute on function public.save_long_term_item(jsonb,bigint,text,boolean,boolean) from public, anon;

delete from public.team_notifications where entity_type = 'long_term_item';
delete from public.audit_events where entity_type = 'long_term_item';
delete from public.long_term_items;

commit;
