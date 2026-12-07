import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { CalendarDays, Eye, Printer, RefreshCw } from 'lucide-react'

const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
const firstDay=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-01'}
const nextDate=value=>{const [y,m,d]=value.split('-').map(Number);return new Date(Date.UTC(y,m-1,d+1)).toISOString().slice(0,10)}
const fmt=(n,c='AFN')=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))+' '+c
const safe=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const dateOf=v=>String(v||'').slice(0,10)
const total=(xs,field='total')=>xs.reduce((n,x)=>n+Number(x[field]||0),0)
const totalsByCurrency=(xs,field='total')=>xs.reduce((a,x)=>{const k=x.currency||'AFN';a[k]=(a[k]||0)+Number(x[field]||0);return a},{})
const fmtTotals=obj=>Object.entries(obj||{}).map(([c,n])=>fmt(n,c)).join(' · ')||'0 AFN'

export default function DailySummaryReport({orgId,branchId}) {
  const [from,setFrom]=useState('')
  const [to,setTo]=useState(today())
  const [mode,setMode]=useState('daily')
  const [data,setData]=useState({purchases:[],sales:[],expenses:[],customerPayments:[],supplierPayments:[],allocations:[],supplierAllocations:[],purchaseReturns:[],salesReturns:[],sarafTransactions:[],sarafExchanges:[],returnPayments:[]})
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')

  const load=useCallback(async()=>{
    if(!orgId||!branchId||!from)return
    if(from>to){setError('تاریخ آغاز نمی‌تواند بعد از تاریخ ختم باشد.');return}
    setBusy(true);setError('')
    const [p,s,e,cp,sp,allocations,supplierAllocations,pr,sr,saraf,sarafExchanges,returnPayments]=await Promise.all([
      supabase.from('purchases').select('id,invoice_no,purchase_date,total,paid,currency,payment_method,status').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').gte('purchase_date',from).lte('purchase_date',to).order('purchase_date'),
      supabase.from('sales').select('id,invoice_no,sale_date,total,paid,currency,payment_method,status').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').gte('sale_date',from).lte('sale_date',to).order('sale_date'),
      supabase.from('expenses').select('id,expense_date,category,description,amount,currency,exchange_rate,payment_method').eq('org_id',orgId).eq('branch_id',branchId).gte('expense_date',from).lte('expense_date',to).order('expense_date'),
      supabase.from('customer_payments').select('id,sale_id,payment_date,amount,currency,payment_method,receipt_no').eq('org_id',orgId).eq('branch_id',branchId).gte('payment_date',from).lte('payment_date',to).order('payment_date'),
      supabase.from('supplier_payments').select('id,purchase_id,payment_date,amount,currency,payment_method,receipt_no').eq('org_id',orgId).eq('branch_id',branchId).gte('payment_date',from).lte('payment_date',to).order('payment_date'),
      supabase.from('customer_payment_allocations').select('id,payment_id,sale_id,amount').eq('org_id',orgId).eq('branch_id',branchId),
      supabase.from('supplier_payment_allocations').select('id,payment_id,purchase_id,amount').eq('org_id',orgId).eq('branch_id',branchId),
      supabase.from('purchase_returns').select('id,purchase_id,return_date,total,status').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').gte('return_date',from+'T00:00:00+04:30').lt('return_date',nextDate(to)+'T00:00:00+04:30'),
      supabase.from('sales_returns').select('id,sale_id,return_date,total,status').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').gte('return_date',from+'T00:00:00+04:30').lt('return_date',nextDate(to)+'T00:00:00+04:30'),
      supabase.from('saraf_transactions').select('id,transaction_date,transaction_type,amount,currency').eq('org_id',orgId).eq('branch_id',branchId).gte('transaction_date',from).lte('transaction_date',to),
      supabase.from('saraf_exchanges').select('id,transaction_date,from_currency,from_amount,to_currency,to_amount,exchange_gain_loss').eq('org_id',orgId).eq('branch_id',branchId).gte('transaction_date',from).lte('transaction_date',to),
      supabase.from('return_payments').select('id,return_kind,return_id,payment_date,amount,currency,payment_method').eq('org_id',orgId).eq('branch_id',branchId).gte('payment_date',from).lte('payment_date',to)
    ])
    const failed=[p,s,e,cp,sp,allocations,supplierAllocations,pr,sr,saraf,sarafExchanges,returnPayments].find(x=>x.error)
    if(failed){setError(failed.error.message||'بارگذاری گزارش انجام نشد.');setBusy(false);return}
    const purchaseIds=[...new Set((pr.data||[]).map(x=>x.purchase_id).filter(Boolean))]
    const saleIds=[...new Set((sr.data||[]).map(x=>x.sale_id).filter(Boolean))]
    const [purchaseCurrencyRes,saleCurrencyRes]=await Promise.all([
      purchaseIds.length?supabase.from('purchases').select('id,currency').in('id',purchaseIds):Promise.resolve({data:[],error:null}),
      saleIds.length?supabase.from('sales').select('id,currency').in('id',saleIds):Promise.resolve({data:[],error:null})
    ])
    if(purchaseCurrencyRes.error||saleCurrencyRes.error){
      setError(purchaseCurrencyRes.error?.message||saleCurrencyRes.error?.message||'واحد پول برگشتی‌ها بارگذاری نشد.')
      setBusy(false);return
    }
    const purchaseCurrencies=new Map((purchaseCurrencyRes.data||[]).map(x=>[x.id,x.currency||'AFN']))
    const saleCurrencies=new Map((saleCurrencyRes.data||[]).map(x=>[x.id,x.currency||'AFN']))
    const purchaseReturns=(pr.data||[]).map(x=>({...x,currency:purchaseCurrencies.get(x.purchase_id)||'AFN'}))
    const salesReturns=(sr.data||[]).map(x=>({...x,currency:saleCurrencies.get(x.sale_id)||'AFN'}))
    setData({purchases:p.data||[],sales:s.data||[],expenses:e.data||[],customerPayments:cp.data||[],supplierPayments:sp.data||[],allocations:allocations.data||[],supplierAllocations:supplierAllocations.data||[],purchaseReturns,salesReturns,sarafTransactions:saraf.data||[],sarafExchanges:sarafExchanges.data||[],returnPayments:returnPayments.data||[]})
    setBusy(false)
  },[orgId,branchId,from,to])
  useEffect(()=>{
    let active=true
    if(!orgId||!branchId){setFrom('');return ()=>{active=false}}
    setFrom('')
    const initializeRange=async()=>{
      const sources=[
        ['purchases','purchase_date'],['sales','sale_date'],['expenses','expense_date'],
        ['customer_payments','payment_date'],['supplier_payments','payment_date'],
        ['purchase_returns','return_date'],['sales_returns','return_date'],['saraf_transactions','transaction_date'],['saraf_exchanges','transaction_date'],['return_payments','payment_date']
      ]
      try {
        const results=await Promise.all(sources.map(([table,column])=>supabase.from(table).select(column).eq('org_id',orgId).eq('branch_id',branchId).order(column,{ascending:true}).limit(1)))
        const failed=results.find(x=>x.error)
        if(failed)throw failed.error
        const dates=results.flatMap((x,i)=>x.data?.[0]?.[sources[i][1]]?[dateOf(x.data[0][sources[i][1]])]:[]).filter(Boolean).sort()
        if(active)setFrom(dates[0]||firstDay())
      } catch(e) {
        if(active){setError(e?.message||'تاریخ شروع گزارش بارگذاری نشد.');setFrom(firstDay())}
      }
    }
    initializeRange()
    return ()=>{active=false}
  },[orgId,branchId])

  useEffect(()=>{load()},[load])

  const report=useMemo(()=>{
    const grouped={}
    const linkedPaymentTotal=saleId=>(data.customerPayments||[]).filter(p=>p.sale_id===saleId).reduce((n,p)=>n+Number(p.amount||0),0)
    const allocatedPaymentTotal=saleId=>(data.allocations||[]).filter(a=>a.sale_id===saleId&&!(data.customerPayments||[]).some(p=>p.id===a.payment_id&&p.sale_id===saleId)).reduce((n,a)=>n+Number(a.amount||0),0)
    const salePaidRemainder=s=>Math.max(0,Number(s.paid||0)-linkedPaymentTotal(s.id)-allocatedPaymentTotal(s.id))
    const linkedSupplierPaymentTotal=purchaseId=>(data.supplierPayments||[]).filter(p=>p.purchase_id===purchaseId).reduce((n,p)=>n+Number(p.amount||0),0)
    const allocatedSupplierPaymentTotal=purchaseId=>(data.supplierAllocations||[]).filter(a=>a.purchase_id===purchaseId&&!(data.supplierPayments||[]).some(p=>p.id===a.payment_id&&p.purchase_id===purchaseId)).reduce((n,a)=>n+Number(a.amount||0),0)
    const purchasePaidRemainder=p=>Math.max(0,Number(p.paid||0)-linkedSupplierPaymentTotal(p.id)-allocatedSupplierPaymentTotal(p.id))
    const add=(date,key,amount,currency='AFN')=>{const d=dateOf(date),k=d+'|'+currency;if(!grouped[k])grouped[k]={date:d,currency,purchases:0,sales:0,expenses:0,expenseCash:0,expenseBank:0,expenseHawala:0,customerReceipts:0,customerCash:0,customerBank:0,customerHawala:0,supplierPayments:0,supplierCash:0,supplierBank:0,supplierHawala:0,sarafReceipts:0,sarafWithdrawals:0,sarafExchangeIn:0,sarafExchangeOut:0,sarafExchangeGainLoss:0,purchaseReturns:0,salesReturns:0,purchaseReturnReceipts:0,salesReturnPayments:0};grouped[k][key]+=Number(amount||0)}
    data.purchases.forEach(x=>{const currency=x.currency||'AFN',paid=purchasePaidRemainder(x),method=x.payment_method||'cash';add(x.purchase_date,'purchases',x.total,currency);add(x.purchase_date,'supplierPayments',paid,currency);add(x.purchase_date,method==='bank'?'supplierBank':method==='hawala'?'supplierHawala':'supplierCash',paid,currency)})
    data.sales.forEach(x=>{const currency=x.currency||'AFN',remainder=salePaidRemainder(x),method=x.payment_method||'cash';add(x.sale_date,'sales',x.total,currency);add(x.sale_date,'customerReceipts',remainder,currency);add(x.sale_date,method==='bank'?'customerBank':method==='hawala'?'customerHawala':'customerCash',remainder,currency)})
    data.expenses.forEach(x=>{const currency=x.currency||'AFN';add(x.expense_date,'expenses',x.amount,currency);const method=x.payment_method||'cash';add(x.expense_date,method==='bank'?'expenseBank':method==='hawala'?'expenseHawala':'expenseCash',x.amount,currency)})
    data.customerPayments.forEach(x=>{const currency=x.currency||'AFN';add(x.payment_date,'customerReceipts',x.amount,currency);add(x.payment_date,x.payment_method==='bank'?'customerBank':x.payment_method==='hawala'?'customerHawala':'customerCash',x.amount,currency)})
    data.supplierPayments.forEach(x=>{const currency=x.currency||'AFN';add(x.payment_date,'supplierPayments',x.amount,currency);add(x.payment_date,x.payment_method==='bank'?'supplierBank':x.payment_method==='hawala'?'supplierHawala':'supplierCash',x.amount,currency)})
    data.sarafTransactions.forEach(x=>add(x.transaction_date,x.transaction_type==='receipt'?'sarafReceipts':'sarafWithdrawals',x.amount,x.currency||'AFN'))
    data.sarafExchanges.forEach(x=>{add(x.transaction_date,'sarafExchangeOut',x.from_amount,x.from_currency);add(x.transaction_date,'sarafExchangeIn',x.to_amount,x.to_currency);if(x.exchange_gain_loss!==null&&x.exchange_gain_loss!==undefined)add(x.transaction_date,'sarafExchangeGainLoss',x.exchange_gain_loss,x.to_currency)})
    data.returnPayments.forEach(x=>add(x.payment_date,x.return_kind==='purchase'?'purchaseReturnReceipts':'salesReturnPayments',x.amount,x.currency||'AFN'))
    data.purchaseReturns.forEach(x=>add(x.return_date,'purchaseReturns',x.total,x.currency||'AFN'))
    data.salesReturns.forEach(x=>add(x.return_date,'salesReturns',x.total,x.currency||'AFN'))
    const grossPurchases=totalsByCurrency(data.purchases)
    const purchaseReturnTotals=totalsByCurrency(data.purchaseReturns)
    const netPurchases={...grossPurchases}
    Object.entries(purchaseReturnTotals).forEach(([currency,amount])=>{netPurchases[currency]=(netPurchases[currency]||0)-amount})
    Object.values(grouped).forEach(day=>{day.purchases-=day.purchaseReturns})
    return {
      days:Object.values(grouped).sort((a,b)=>a.date.localeCompare(b.date)||a.currency.localeCompare(b.currency)),
      purchases:netPurchases,sales:totalsByCurrency(data.sales),expenses:totalsByCurrency(data.expenses,'amount'),
      receipts:(()=>{const a=totalsByCurrency(data.customerPayments,'amount');const b=totalsByCurrency(data.sales.map(s=>({...s,paid:salePaidRemainder(s)})),'paid');Object.entries(b).forEach(([c,n])=>a[c]=(a[c]||0)+n);return a})(),payments:(()=>{const a=totalsByCurrency(data.supplierPayments,'amount');const b=totalsByCurrency(data.purchases.map(p=>({...p,paid:purchasePaidRemainder(p)})),'paid');Object.entries(b).forEach(([c,n])=>a[c]=(a[c]||0)+n);return a})(),
      purchaseReturns:totalsByCurrency(data.purchaseReturns),salesReturns:totalsByCurrency(data.salesReturns),
      cashIn:(()=>{const a=totalsByCurrency(data.customerPayments.filter(x=>x.payment_method==='cash'),'amount');const b=totalsByCurrency(data.sales.filter(x=>x.payment_method==='cash').map(s=>({...s,paid:salePaidRemainder(s)})),'paid');Object.entries(b).forEach(([c,n])=>a[c]=(a[c]||0)+n);return a})(),
      cashOut:(()=>{const a=totalsByCurrency(data.supplierPayments.filter(x=>x.payment_method==='cash'),'amount');const b=totalsByCurrency(data.purchases.filter(x=>(x.payment_method||'cash')==='cash').map(p=>({...p,paid:purchasePaidRemainder(p)})),'paid');Object.entries(b).forEach(([c,n])=>a[c]=(a[c]||0)+n);return a})()
    }
  },[data])

  const rows=useMemo(()=>{
    if(mode==='daily')return report.days
    const groups={}
    report.days.forEach(d=>{
      const period=mode==='yearly'?d.date.slice(0,4):d.date.slice(0,7)
      const k=period+'|'+d.currency
      if(!groups[k])groups[k]={...d,date:period}
      else ['purchases','sales','expenses','expenseCash','expenseBank','expenseHawala','customerReceipts','customerCash','customerBank','customerHawala','supplierPayments','supplierCash','supplierBank','supplierHawala','sarafReceipts','sarafWithdrawals','sarafExchangeIn','sarafExchangeOut','sarafExchangeGainLoss','purchaseReturns','salesReturns','purchaseReturnReceipts','salesReturnPayments'].forEach(f=>groups[k][f]+=d[f])
    })
    return Object.values(groups).sort((a,b)=>a.date.localeCompare(b.date)||a.currency.localeCompare(b.currency))
  },[report,mode])

  function openReport(printNow=false){
    const w=window.open('','_blank')
    if(!w){alert('اجازه بازشدن پنجره نمایش و چاپ را بدهید.');return}
    const body=rows.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+safe(r.date)+'</td><td>'+safe(r.currency)+'</td><td>'+fmt(r.sales,r.currency)+'</td><td>'+fmt(r.purchases,r.currency)+'</td><td>'+fmt(r.customerReceipts,r.currency)+'</td><td>'+fmt(r.customerCash,r.currency)+'</td><td>'+fmt(r.customerBank,r.currency)+'</td><td>'+fmt(r.customerHawala,r.currency)+'</td><td>'+fmt(r.supplierPayments,r.currency)+'</td><td>'+fmt(r.supplierCash,r.currency)+'</td><td>'+fmt(r.supplierBank,r.currency)+'</td><td>'+fmt(r.supplierHawala,r.currency)+'</td><td>'+fmt(r.sarafReceipts,r.currency)+'</td><td>'+fmt(r.sarafWithdrawals,r.currency)+'</td><td>'+fmt(r.sarafExchangeIn,r.currency)+'</td><td>'+fmt(r.sarafExchangeOut,r.currency)+'</td><td>'+fmt(r.sarafExchangeGainLoss,r.currency)+'</td><td>'+fmt(r.expenses,r.currency)+'</td><td>'+fmt(r.expenseCash,r.currency)+'</td><td>'+fmt(r.expenseBank,r.currency)+'</td><td>'+fmt(r.expenseHawala,r.currency)+'</td><td>'+fmt(r.salesReturns,r.currency)+'</td><td>'+fmt(r.purchaseReturns,r.currency)+'</td><td>'+fmt(r.purchaseReturnReceipts,r.currency)+'</td><td>'+fmt(r.salesReturnPayments,r.currency)+'</td></tr>').join('')
    const html='<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش جامع دواخانه</title><style>@page{size:A4 landscape;margin:12mm}body{font-family:Tahoma,Arial,sans-serif;color:#172033;font-size:11px}.top{border-bottom:3px solid #243b63;padding-bottom:12px;margin-bottom:16px}.top h2{margin:8px 0;color:#243b63}.meta{background:#f3f6fb;padding:10px;margin:12px 0}table{width:100%;border-collapse:collapse}th{background:#243b63;color:#fff;padding:8px;text-align:right}td{border:1px solid #d8dee9;padding:7px;text-align:right}.note{margin-top:15px;padding:10px;background:#f8fafc;line-height:1.8}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body><header class="top"><div>DAWA HISAB PRO · حسابداری دواخانه</div><h2>گزارش جامع روزانه و ماهانه</h2><div>از '+safe(from)+' الی '+safe(to)+'</div></header><table><thead><tr><th>شماره</th><th>تاریخ / ماه</th><th>ارز</th><th>فروشات</th><th>خریداری خالص</th><th>دریافت مشتری</th><th>نقد مشتری</th><th>بانک مشتری</th><th>حواله مشتری</th><th>پرداخت فروشنده</th><th>نقد فروشنده</th><th>بانک فروشنده</th><th>حواله فروشنده</th><th>رسید از صراف</th><th>برداشت به صراف</th><th>دریافت تبادله اسعار</th><th>پرداخت تبادله اسعار</th><th>سود/زیان تبادله</th><th>مصارف</th><th>مصرف نقدی</th><th>مصرف بانکی</th><th>مصرف حواله</th><th>برگشت فروش</th><th>برگشت خرید</th><th>دریافت پول برگشت خرید</th><th>پرداخت پول برگشت فروش</th></tr></thead><tbody>'+body+'</tbody></table><div class="note">ارزهای مختلف در این جدول با هم جمع نمی‌شوند. خالص نقد ثبت‌شده فقط رسیدهای نقدی مشتری و پرداخت‌های نقدی فروشنده را نشان می‌دهد و موجودی واقعی صندوق نیست.</div><script>window.onload=function(){if('+printNow+')window.print()}<\\/script></body></html>'
    w.document.write(html);w.document.close()
  }

  return <div className="stack">
    <style>{`.dsr-filters{display:flex;gap:12px;align-items:end;flex-wrap:wrap;margin:14px 0}.dsr-filters label{display:flex;flex-direction:column;gap:6px;font-size:13px;color:#475569}.dsr-filters input{border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;background:white}.dsr-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:16px 0}.dsr-card{border:1px solid #e2e8f0;border-radius:12px;padding:14px;background:#fff;min-width:0}.dsr-card span{display:block;color:#64748b;font-size:12px;margin-bottom:8px}.dsr-card strong{font-size:18px;overflow-wrap:anywhere}.dsr-note{background:#f8fafc;border:1px solid #e2e8f0;padding:12px;border-radius:9px;color:#475569;font-size:12px;line-height:1.9;margin-top:14px}@media(max-width:760px){.dsr-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.dsr-card strong{font-size:15px}}`}</style>
    <div className="panel">
      <div className="panel-head"><div><h3>گزارش جامع روزانه و ماهانه دواخانه</h3><p>خریداری خالص پس از کسر برگشت به فروشنده، فروشات، مصارف و پرداخت‌ها</p></div><div className="head-actions"><button className="outline" onClick={()=>openReport(false)} disabled={!rows.length}><Eye size={15}/> نمایش</button><button className="outline" onClick={()=>openReport(true)} disabled={!rows.length}><Printer size={15}/> چاپ A4</button><button className="outline" onClick={load} disabled={busy}><RefreshCw size={15}/> تازه‌سازی</button></div></div>
      <div className="dsr-filters"><label>از تاریخ<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>الی تاریخ<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><div className="head-actions"><button className={mode==='daily'?'primary':'outline'} onClick={()=>setMode('daily')}><CalendarDays size={15}/> روزانه</button><button className={mode==='monthly'?'primary':'outline'} onClick={()=>setMode('monthly')}>ماهانه</button><button className={mode==='yearly'?'primary':'outline'} onClick={()=>setMode('yearly')}>سالانه</button></div></div>
      {error&&<div className="alert error">{error}</div>}
      <div className="dsr-cards">
        <div className="dsr-card"><span>مجموع فروشات</span><strong>{fmtTotals(report.sales)}</strong></div>
        <div className="dsr-card"><span>مجموع خریداری خالص (پس از برگشت)</span><strong>{fmtTotals(report.purchases)}</strong></div>
        <div className="dsr-card"><span>مجموع مصارف</span><strong>{fmtTotals(report.expenses)}</strong></div>
        <div className="dsr-card"><span>دریافت از مشتریان</span><strong>{fmtTotals(report.receipts)}</strong></div>
        <div className="dsr-card"><span>پرداخت به فروشندگان</span><strong>{fmtTotals(report.payments)}</strong></div>
        <div className="dsr-card"><span>برگشت از فروش</span><strong>{fmtTotals(report.salesReturns)}</strong></div>
        <div className="dsr-card"><span>برگشت به فروشنده</span><strong>{fmtTotals(report.purchaseReturns)}</strong></div>
        <div className="dsr-card"><span>دریافت نقدی ثبت‌شده</span><strong>{fmtTotals(report.cashIn)}</strong></div>
        <div className="dsr-card"><span>پرداخت نقدی ثبت‌شده</span><strong>{fmtTotals(report.cashOut)}</strong></div>
        <div className="dsr-card"><span>دریافت پول برگشت خرید</span><strong>{fmtTotals(totalsByCurrency(data.returnPayments.filter(x=>x.return_kind==='purchase')))}</strong></div>
        <div className="dsr-card"><span>پرداخت پول برگشت فروش</span><strong>{fmtTotals(totalsByCurrency(data.returnPayments.filter(x=>x.return_kind==='sale')))}</strong></div>
      </div>
      <div className="table-wrap"><table><thead><tr><th>شماره</th><th>{mode==='daily'?'تاریخ':mode==='monthly'?'ماه':'سال'}</th><th>ارز</th><th>فروشات</th><th>خریداری</th><th>دریافت مشتری</th><th>نقد مشتری</th><th>بانک مشتری</th><th>حواله مشتری</th><th>پرداخت فروشنده</th><th>نقد فروشنده</th><th>بانک فروشنده</th><th>حواله فروشنده</th><th>رسید از صراف</th><th>برداشت به صراف</th><th>دریافت تبادله اسعار</th><th>پرداخت تبادله اسعار</th><th>سود/زیان تبادله</th><th>مصارف</th><th>مصرف نقدی</th><th>مصرف بانکی</th><th>مصرف حواله</th><th>برگشت فروش</th><th>برگشت خرید</th><th>دریافت پول برگشت خرید</th><th>پرداخت پول برگشت فروش</th></tr></thead><tbody>
        {rows.map((r,i)=><tr key={r.date+'|'+r.currency}><td>{i+1}</td><td><b>{r.date}</b></td><td>{r.currency}</td><td>{fmt(r.sales,r.currency)}</td><td>{fmt(r.purchases,r.currency)}</td><td>{fmt(r.customerReceipts,r.currency)}</td><td>{fmt(r.customerCash,r.currency)}</td><td>{fmt(r.customerBank,r.currency)}</td><td>{fmt(r.customerHawala,r.currency)}</td><td>{fmt(r.supplierPayments,r.currency)}</td><td>{fmt(r.supplierCash,r.currency)}</td><td>{fmt(r.supplierBank,r.currency)}</td><td>{fmt(r.supplierHawala,r.currency)}</td><td>{fmt(r.sarafReceipts,r.currency)}</td><td>{fmt(r.sarafWithdrawals,r.currency)}</td><td>{fmt(r.sarafExchangeIn,r.currency)}</td><td>{fmt(r.sarafExchangeOut,r.currency)}</td><td>{fmt(r.sarafExchangeGainLoss,r.currency)}</td><td>{fmt(r.expenses,r.currency)}</td><td>{fmt(r.expenseCash,r.currency)}</td><td>{fmt(r.expenseBank,r.currency)}</td><td>{fmt(r.expenseHawala,r.currency)}</td><td>{fmt(r.salesReturns,r.currency)}</td><td>{fmt(r.purchaseReturns,r.currency)}</td><td>{fmt(r.purchaseReturnReceipts,r.currency)}</td><td>{fmt(r.salesReturnPayments,r.currency)}</td></tr>)}
        {!rows.length&&<tr><td colSpan="26">{busy?'در حال بارگذاری...':'برای این بازه معامله‌ای ثبت نشده است.'}</td></tr>}
      </tbody></table></div>
      <div className="dsr-note">ارزهای مختلف جداگانه محاسبه می‌شوند و با هم جمع نمی‌گردند. روش پرداخت رسیدهای مشتری، پرداخت فروشندگان و مصارف به تفکیک نقد، بانک و حواله نمایش داده می‌شود. مبلغ پرداخت اولیه بل‌ها نیز جدا از رسیدهای مرتبط محاسبه می‌گردد. این رقم موجودی واقعی صندوق نیست؛ برای محاسبه موجودی نقدی واقعی باید موجودی افتتاحیه صندوق و روش پرداخت مصارف نیز ثبت شود.</div>
    </div>
  </div>
}
