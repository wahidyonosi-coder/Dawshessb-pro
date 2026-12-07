-- 2026-12-07: include bank and hawala bill payments in the pharmacy cashbox,
-- and keep offline bill posting aligned with online payment options.
-- This migration is idempotent and changes no existing transaction rows.

do $migration$
declare
  v_def text;
begin
  v_def := pg_get_functiondef('public.sync_document_cashbox()'::regprocedure);

  if position('v_method<>''cash''' in v_def) > 0 then
    v_def := replace(v_def,
      'v_method<>''cash''',
      'v_method not in (''cash'',''hawala'',''bank'')');
  elsif position('v_method not in (''cash'',''hawala'',''bank'')' in v_def) = 0 then
    raise exception 'Unexpected sync_document_cashbox definition; manual review required';
  end if;

  v_def := replace(v_def,
    'v_description:=''دریافت نقدی اولیه بل فروش ''||coalesce(new.invoice_no,new.id::text);',
    'v_description:=case v_method when ''hawala'' then ''دریافت حواله اولیه بل فروش '' when ''bank'' then ''دریافت بانکی اولیه بل فروش '' else ''دریافت نقدی اولیه بل فروش '' end||coalesce(new.invoice_no,new.id::text);');
  v_def := replace(v_def,
    'v_description:=''پرداخت نقدی اولیه بل خرید ''||coalesce(new.invoice_no,new.id::text);',
    'v_description:=case v_method when ''hawala'' then ''پرداخت حواله اولیه بل خرید '' when ''bank'' then ''پرداخت بانکی اولیه بل خرید '' else ''پرداخت نقدی اولیه بل خرید '' end||coalesce(new.invoice_no,new.id::text);');
  execute v_def;

  v_def := pg_get_functiondef('public.post_offline_document(uuid,jsonb)'::regprocedure);

  if position('v_method not in (''cash'',''hawala'')' in v_def) > 0 then
    v_def := replace(v_def,
      'v_method not in (''cash'',''hawala'')',
      'v_method not in (''cash'',''hawala'',''bank'')');
  elsif position('v_method not in (''cash'',''hawala'',''bank'')' in v_def) = 0 then
    raise exception 'Unexpected offline payment method validation; manual review required';
  end if;

  if position('v_payment_type not in (''cash'',''credit'',''partial'')' in v_def) > 0 then
    v_def := replace(v_def,
      'v_payment_type not in (''cash'',''credit'',''partial'')',
      'v_payment_type not in (''cash'',''hawala'',''credit'',''partial'')');
  elsif position('v_payment_type not in (''cash'',''hawala'',''credit'',''partial'')' in v_def) = 0 then
    raise exception 'Unexpected offline payment type validation; manual review required';
  end if;

  v_def := replace(v_def,
    'if v_payment_type=''cash'' then v_paid:=v_total;',
    'if v_payment_type in (''cash'',''hawala'') then v_paid:=v_total;');
  execute v_def;
end
$migration$;
