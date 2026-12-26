begin;
-- Before amountMode existed, Qingyuan entered each row's total amount.
-- Keep the original amount and quantity; only record the intended unit.
with corrected as (
  select
    d.member_id,
    d.entry_date,
    jsonb_set(
      d.payload,
      '{orderItems}',
      (
        select jsonb_agg(
          case
            when item->>'amountMode' is null
              then jsonb_set(item,'{amountMode}','"total"'::jsonb,true)
            else item
          end
          order by ord
        )
        from jsonb_array_elements(d.payload->'orderItems') with ordinality as x(item,ord)
      )
    ) as payload
  from public.daily_entries d
  where d.member_id='8'
    and d.deleted_at is null
    and d.payload->>'memberName'='清源'
    and d.payload->>'orderStatus'='yes'
    and exists (
      select 1
      from jsonb_array_elements(d.payload->'orderItems') item
      where item->>'amountMode' is null
    )
)
update public.daily_entries d
set
  payload=jsonb_set(c.payload,'{revision}',to_jsonb(d.revision+1),true),
  revision=d.revision+1,
  updated_at=now()
from corrected c
where d.member_id=c.member_id and d.entry_date=c.entry_date;
commit;
