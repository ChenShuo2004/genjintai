begin;
-- Chen Shuo's 2026-12-25 ¥1,400 order is the same order Xiaochang
-- registered for him that day. Preserve both reports, count Xiaochang's row.
do $$
begin
  update public.daily_entries d
  set
    payload=jsonb_set(
      jsonb_set(
        d.payload,
        '{orderItems}',
        (
          select jsonb_agg(
            case
              when item->>'id'='order-1798206234670-8cyznc'
                then jsonb_set(item,'{excludedFromTotals}','true'::jsonb,true)
              else item
            end
            order by ord
          )
          from jsonb_array_elements(d.payload->'orderItems') with ordinality as x(item,ord)
        )
      ),
      '{revision}',to_jsonb(d.revision+1),true
    ),
    revision=d.revision+1,
    updated_at=now()
  where d.member_id='7'
    and d.entry_date=date '2026-12-25'
    and d.revision=3
    and exists (
      select 1 from jsonb_array_elements(d.payload->'orderItems') item
      where item->>'id'='order-1798206234670-8cyznc'
        and item->>'amount'='1400'
        and item->>'excludedFromTotals' is null
    );
  if not found then
    raise exception 'Duplicate order record changed; inspect before applying';
  end if;
end;
$$;
commit;
