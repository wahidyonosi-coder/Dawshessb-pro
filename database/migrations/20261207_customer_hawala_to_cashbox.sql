-- Customer cash and hawala receipts both increase the pharmacy cashbox.
-- Supplier payments by hawala remain outside the physical cashbox.
-- Backfill existing customer hawala receipts without duplicating existing entries.

create or replace function public.sync_payment_to_cashbox()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_row jsonb;
  v_payment_id uuid;
  v_method text;
  v_party_id uuid;
  v_party_name text;
  v_entry_type text;
  v_category text;
  v_source_type text;
  v_description text;
  v_is_customer boolean;
begin
  v_source_type := case
    when tg_table_name = 'customer_payments' then 'customer_payment'
    when tg_table_name = 'supplier_payments' then 'supplier_payment'
    else null
  end;
  if v_source_type is null then
    raise exception 'Unsupported payment source table.';
  end if;
  if tg_op = 'DELETE' then
    delete from public.cashbox_entries
    where source_type = v_source_type and source_id = old.id;
    return old;
  end if;

  v_row := to_jsonb(new);
  v_payment_id := (v_row ->> 'id')::uuid;
  v_method := coalesce(v_row ->> 'payment_method', 'cash');
  v_is_customer := v_source_type = 'customer_payment';

  if (v_is_customer and v_method not in ('cash','hawala'))
     or (not v_is_customer and v_method <> 'cash') then
    delete from public.cashbox_entries
    where source_type = v_source_type and source_id = v_payment_id;
    return new;
  end if;

  if v_is_customer then
    v_party_id := (v_row ->> 'customer_id')::uuid;
    v_entry_type := 'income';
    v_category := case when v_method='hawala'
      then 'دریافت حواله از مشتری' else 'دریافت نقدی از مشتری' end;
  else
    v_party_id := (v_row ->> 'supplier_id')::uuid;
    v_entry_type := 'expense';
    v_category := 'پرداخت به فروشنده';
  end if;

  select p.name into v_party_name
  from public.parties p where p.id = v_party_id;

  v_description := concat_ws(
    ' - ',
    case
      when v_is_customer and v_method='hawala' then 'دریافت حواله از مشتری'
      when v_is_customer then 'دریافت نقدی از مشتری'
      else 'پرداخت نقدی به فروشنده'
    end,
    nullif(v_party_name, ''),
    nullif(v_row ->> 'receipt_no', ''),
    nullif(v_row ->> 'notes', '')
  );

  insert into public.cashbox_entries (
    org_id, branch_id, entry_date, entry_type, category,
    description, amount, currency, created_by, source_type, source_id
  ) values (
    (v_row ->> 'org_id')::uuid,
    (v_row ->> 'branch_id')::uuid,
    coalesce((v_row ->> 'payment_date')::date, current_date),
    v_entry_type, v_category, v_description,
    (v_row ->> 'amount')::numeric,
    coalesce(v_row ->> 'currency', 'AFN'),
    nullif(v_row ->> 'created_by', '')::uuid,
    v_source_type, v_payment_id
  )
  on conflict (source_type, source_id)
    where source_type is not null and source_id is not null
  do update set
    org_id = excluded.org_id,
    branch_id = excluded.branch_id,
    entry_date = excluded.entry_date,
    entry_type = excluded.entry_type,
    category = excluded.category,
    description = excluded.description,
    amount = excluded.amount,
    currency = excluded.currency,
    created_by = excluded.created_by;

  return new;
end
$function$;

insert into public.cashbox_entries (
  org_id, branch_id, entry_date, entry_type, category, description,
  amount, currency, created_by, source_type, source_id
)
select
  cp.org_id, cp.branch_id, coalesce(cp.payment_date,current_date),
  'income', 'دریافت حواله از مشتری',
  concat_ws(' - ', 'دریافت حواله از مشتری', p.name,
    nullif(cp.receipt_no,''), nullif(cp.notes,'')),
  cp.amount, coalesce(cp.currency,'AFN'), cp.created_by,
  'customer_payment', cp.id
from public.customer_payments cp
left join public.parties p on p.id=cp.customer_id
where cp.payment_method='hawala' and cp.amount>0
on conflict (source_type,source_id)
where source_type is not null and source_id is not null
do update set
  org_id=excluded.org_id, branch_id=excluded.branch_id,
  entry_date=excluded.entry_date, entry_type=excluded.entry_type,
  category=excluded.category, description=excluded.description,
  amount=excluded.amount, currency=excluded.currency,
  created_by=excluded.created_by;
