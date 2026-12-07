import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { ArrowDownLeft, ArrowUpRight, Printer, RefreshCw, CalendarDays } from 'lucide-react'

const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
const firstDay=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-01'}
const fmt=(n,c='AFN')=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))+' '+c
const safe=v=>String(v??'').replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]))
const dateOf=v=>String(v||'').slice(0,10)

export default function Cashbox({orgId,branchId}) {
 const [from,setFrom]=useState(firstDay()),[to,setTo]=useState(today())
 const [data,setData]=useState({entries:[],returnPayments:[],bankHawala:[],customerPayments:[],allCustomerPayments:[],supplierPayments:[],cashboxSourceIds:[]})
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[showHawala,setShowHawala]=useState(false)
 const [showCapitalForm,setShowCapitalForm]=useState(false),[capitalAmount,setCapitalAmount]=useState(''),[capitalCurrency,setCapitalCurrency]=useState('AFN'),[capitalDate,setCapitalDate]=useState(today()),[capitalNote,setCapitalNote]=useState(''),[capitalBusy,setCapitalBusy]=useState(false)
 const load=useCallback(async()=>{
  if(!orgId||!branchId)return
  if(from>to){setError('تاریخ آغاز نمی‌تواند بعد از تاریخ ختم باشد.');return}
  setBusy(true);setError('')
  const [e,rp,cp,sp,allocations,supplierAllocations,ret,sales,purchases,expenses]=await Promise.all([
   supabase.from('cashbox_entries').select('id,entry_date,entry_type,category,description,amount,currency,source_id,source_type').eq('org_id',orgId).eq('branch_id',branchId).lte('entry_date',to).order('entry_date',{ascending:false}),
   supabase.from('return_payments').select('id,return_kind,return_id,payment_date,amount,currency,description').eq('org_id',orgId).eq('branch_id',branchId).eq('payment_method','cash').lte('payment_date',to),
   supabase.from('customer_payments').select('id,sale_id,payment_date,amount,currency,payment_method,receipt_no,notes').eq('org_id',orgId).eq('branch_id',branchId),
   supabase.from('supplier_payments').select('id,purchase_id,payment_date,amount,currency,payment_method,receipt_no,notes').eq('org_id',orgId).eq('branch_id',branchId),
   supabase.from('customer_payment_allocations').select('id,payment_id,sale_id,amount').eq('org_id',orgId).eq('branch_id',branchId),
    supabase.from('supplier_payment_allocations').select('id,payment_id,purchase_id,amount').eq('org_id',orgId).eq('branch_id',branchId),
   supabase.from('return_payments').select('id,return_kind,payment_date,amount,currency,payment_method,description').eq('org_id',orgId).eq('branch_id',branchId).in('payment_method',['bank','hawala']).lte('payment_date',to),
   supabase.from('sales').select('id,sale_date,paid,currency,payment_method').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').in('payment_method',['bank','hawala']).lte('sale_date',to),
   supabase.from('purchases').select('id,purchase_date,paid,currency,payment_method').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').in('payment_method',['bank','hawala']).lte('purchase_date',to),
   supabase.from('expenses').select('id,expense_date,amount,currency,payment_method,description,category').eq('org_id',orgId).eq('branch_id',branchId).in('payment_method',['bank','hawala']).lte('expense_date',to),
  ])
  const failed=[e,rp,cp,sp,allocations,supplierAllocations,ret,sales,purchases,expenses].find(r=>r.error)
  if(failed){setError(failed.error.message||'بارگذاری صندوق انجام نشد.');setBusy(false);return}
  const bankHawala=[
   ...(cp.data||[]).filter(x=>dateOf(x.payment_date)<=to&&['bank','hawala'].includes(x.payment_method)).map(x=>({...x,source_id:x.id,date:x.payment_date,type:'in',label:x.payment_method==='bank'?'دریافت بانکی از مشتری':'حواله دریافتی مشتری',details:[x.receipt_no?'رسید '+x.receipt_no:'',x.notes||''].filter(Boolean).join(' | '),transfer_number:(x.notes||'').match(/شماره حواله:\s*([^|]+)/)?.[1]?.trim()||''})),
   ...(sp.data||[]).filter(x=>dateOf(x.payment_date)<=to&&['bank','hawala'].includes(x.payment_method)).map(x=>({...x,source_id:x.id,date:x.payment_date,type:'out',label:x.payment_method==='bank'?'پرداخت بانکی به فروشنده':'حواله پرداختی به فروشنده',details:[x.receipt_no?'رسید '+x.receipt_no:'',x.notes||''].filter(Boolean).join(' | '),transfer_number:(x.notes||'').match(/شماره حواله:\s*([^|]+)/)?.[1]?.trim()||''})),
   ...(ret.data||[]).map(x=>({...x,source_id:x.id,date:x.payment_date,type:x.return_kind==='purchase'?'in':'out',label:x.return_kind==='purchase'?'دریافت بانکی/حواله برگشت خرید':'استرداد بانکی/حواله برگشت فروش',details:x.description||''})),
   ...(sales.data||[]).map(x=>({...x,source_id:x.id,date:x.sale_date,type:'in',amount:Math.max(0,Number(x.paid||0)),label:x.payment_method==='bank'?'فروش با بانک':'فروش با حواله'})),
   ...(purchases.data||[]).map(x=>({...x,source_id:x.id,date:x.purchase_date,type:'out',amount:Math.max(0,Number(x.paid||0)),label:x.payment_method==='bank'?'خرید با بانک':'خرید با حواله'})),
   ...(expenses.data||[]).map(x=>({...x,source_id:x.id,date:x.expense_date,type:'out',label:'مصرف از بانک / حواله',details:[x.category||'',x.description||''].filter(Boolean).join(' | ')}))
  ].filter(x=>Number(x.amount||0)>0)
  const cashboxReceiptSources=new Set((e.data||[]).map(x=>x.source_id).filter(Boolean))
  setData({entries:e.data||[],returnPayments:rp.data||[],bankHawala,allCustomerPayments:cp.data||[],cashboxSourceIds:[...cashboxReceiptSources],customerPayments:(cp.data||[]).filter(x=>x.payment_method==='cash'&&dateOf(x.payment_date)<=to&&!cashboxReceiptSources.has(x.id)),supplierPayments:(sp.data||[]).filter(x=>x.payment_method==='cash'&&dateOf(x.payment_date)<=to)})
  setBusy(false)
 },[orgId,branchId,from,to])
 useEffect(()=>{load()},[load])
 const ledger=useMemo(()=>{
  const a=[]
  const customerPaymentById=new Map((data.allCustomerPayments||[]).map(x=>[x.id,x]))
  data.entries.forEach(x=>{
   const payment=customerPaymentById.get(x.source_id)
   let group='other'
   if(x.source_type==='owner_contribution')group='owner'
   else if(x.source_type==='sale_initial_payment'||(x.source_type==='customer_payment'&&payment?.sale_id))group='sales'
   else if(x.source_type==='customer_payment'&&!payment?.sale_id)group='oldDebt'
   else if(x.source_type==='purchase_initial_payment'||x.source_type==='supplier_payment')group='purchases'
   a.push({id:'cashbox-'+x.id,date:dateOf(x.entry_date),type:x.entry_type==='opening'?'opening':x.entry_type==='income'?'in':'out',label:x.category,details:x.description||'',amount:Number(x.amount||0),currency:x.currency||'AFN',sourceType:x.source_type,group})
  })
   ;(data.customerPayments||[]).forEach(x=>a.push({id:'customer-receipt-'+x.id,date:dateOf(x.payment_date),type:'in',label:x.payment_method==='hawala'?'دریافت حواله از مشتری':'دریافت نقدی از مشتری',details:[x.receipt_no?'رسید '+x.receipt_no:'',x.notes||''].filter(Boolean).join(' | '),amount:Number(x.amount||0),currency:x.currency||'AFN',group:x.sale_id?'sales':'oldDebt'}))
   ;(data.supplierPayments||[]).filter(x=>!data.cashboxSourceIds.includes(x.id)).forEach(x=>a.push({id:'supplier-payment-'+x.id,date:dateOf(x.payment_date),type:'out',label:x.payment_method==='cash'?'پرداخت نقدی به فروشنده':x.payment_method==='bank'?'پرداخت بانکی به فروشنده':'حواله پرداختی به فروشنده',details:[x.receipt_no?'رسید '+x.receipt_no:'',x.notes||''].filter(Boolean).join(' | '),amount:Number(x.amount||0),currency:x.currency||'AFN',group:'purchases'}))
   ;(data.bankHawala||[]).filter(x=>!x.source_id||!data.cashboxSourceIds.includes(x.source_id)).forEach(x=>a.push({id:'bank-hawala-'+x.id,date:dateOf(x.date),type:x.type,label:x.label,details:x.details||x.description||'',amount:Number(x.amount||0),currency:x.currency||'AFN',group:x.type==='in'?'other':'purchases'}))
  
  data.returnPayments.filter(x=>!data.cashboxSourceIds.includes(x.id)).forEach(x=>a.push({id:'return-payment-'+x.id,date:dateOf(x.payment_date),type:x.return_kind==='purchase'?'in':'out',label:x.return_kind==='purchase'?'دریافت نقدی از برگشت خرید':'استرداد نقدی برگشت فروش',details:(x.return_kind==='purchase'?'برگشت خرید ':'برگشت فروش ')+String(x.return_id||'').slice(0,8),amount:Number(x.amount||0),currency:x.currency||'AFN',group:'other'}))
  return a.sort((x,y)=>y.date.localeCompare(x.date)||x.id.localeCompare(y.id))
 },[data])
 const summary=useMemo(()=>{
  const out={}
  ;['AFN','USD'].forEach(c=>{
   const openingRow=ledger.find(x=>x.type==='opening'&&x.currency===c),start=openingRow?.date||'0000-01-01'
   const all=ledger.filter(x=>x.currency===c&&x.type!=='opening'&&x.date>=start)
   const period=ledger.filter(x=>x.currency===c&&x.type!=='opening'&&x.date>=from&&x.date<=to)
   const sum=(xs,t)=>xs.filter(x=>x.type===t).reduce((n,x)=>n+x.amount,0)
   const groupSum=(xs,group)=>xs.filter(x=>x.type==='in'&&x.group===group).reduce((n,x)=>n+x.amount,0)
   out[c]={balance:Number(openingRow?.amount||0)+sum(all,'in')-sum(all,'out'),periodIn:sum(period,'in'),periodOut:sum(period,'out'),salesReceived:groupSum(period,'sales'),oldDebtReceived:groupSum(period,'oldDebt'),ownerCapital:groupSum(period,'owner'),otherReceived:groupSum(period,'other'),purchasePaid:period.filter(x=>x.type==='out'&&x.group==='purchases').reduce((n,x)=>n+x.amount,0),otherPaid:period.filter(x=>x.type==='out'&&x.group!=='purchases').reduce((n,x)=>n+x.amount,0),hasOpening:!!openingRow,openingDate:openingRow?.date||''}
  })
  return out
 },[ledger,from,to])
 const hawalaRows=useMemo(()=> (data.bankHawala||[]).filter(x=>x.payment_method==='hawala'&&x.date>=from&&x.date<=to).map(x=>({...x,details:x.details||x.description||'',transfer_number:x.transfer_number||''})).sort((a,b)=>b.date.localeCompare(a.date)),[data.bankHawala,from,to])
 const bankHawalaSummary=useMemo(()=>{
  const out={}
  for(const currency of ['AFN','USD']){
   const rows=(data.bankHawala||[]).filter(x=>(x.currency||'AFN')===currency&&x.payment_method==='bank')
   const period=rows.filter(x=>x.date>=from&&x.date<=to)
   const sum=(xs,type)=>xs.filter(x=>x.type===type).reduce((n,x)=>n+Number(x.amount||0),0)
   out[currency]={balance:sum(rows,'in')-sum(rows,'out'),received:sum(period,'in'),paid:sum(period,'out')}
  }
  return out
 },[data.bankHawala,from,to])
 const visible=ledger.filter(x=>x.date>=from&&x.date<=to)
 const dailySummary=useMemo(()=>{
  const rows=[]
  for(const currency of ['AFN','USD']){
   const openingRow=ledger.find(x=>x.type==='opening'&&x.currency===currency)
   const openingDate=openingRow?.date||'0000-01-01'
   let balance=Number(openingRow?.amount||0)
   const transactions=ledger.filter(x=>x.currency===currency&&x.type!=='opening'&&x.date>=openingDate&&x.date<=to).slice().sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))
   const byDate=new Map()
   for(const item of transactions){
    const day=byDate.get(item.date)||{date:item.date,currency,received:0,paid:0}
    if(item.type==='in')day.received+=item.amount
    if(item.type==='out')day.paid+=item.amount
    byDate.set(item.date,day)
   }
   for(const [date,day] of [...byDate.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
    balance+=day.received-day.paid
    if(date>=from&&date<=to)rows.push({...day,closing:balance})
   }
  }
  return rows.sort((a,b)=>b.date.localeCompare(a.date)||a.currency.localeCompare(b.currency))
 },[ledger,from,to])
 async function saveOwnerCapital(e){
  e.preventDefault()
  const amount=Number(capitalAmount)
  if(!Number.isFinite(amount)||amount<=0){setError('مبلغ سرمایه باید بیشتر از صفر باشد.');return}
  setCapitalBusy(true);setError('')
  try{
   const {data:userResult,error:userError}=await supabase.auth.getUser()
   if(userError)throw userError
   const {error:insertError}=await supabase.from('cashbox_entries').insert({org_id:orgId,branch_id:branchId,entry_date:capitalDate,entry_type:'income',category:'سرمایه شخصی مالک',description:capitalNote.trim()||'افزودن سرمایه شخصی مالک به صندوق',amount,currency:capitalCurrency,created_by:userResult.user?.id||null,source_type:'owner_contribution'})
   if(insertError)throw insertError
   setCapitalAmount('');setCapitalNote('');setShowCapitalForm(false);await load()
  }catch(err){setError(err.message||'ثبت سرمایه انجام نشد.')}
  finally{setCapitalBusy(false)}
 }
 function printHawalaReport(){
  const w=window.open('','_blank');if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
  const body=hawalaRows.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+safe(r.date)+'</td><td>'+safe(r.label)+'</td><td>'+safe(r.transfer_number||'—')+'</td><td>'+safe(r.details||'—')+'</td><td>'+safe(r.type==='in'?'دریافت':'پرداخت')+'</td><td>'+fmt(r.amount,r.currency)+'</td></tr>').join('')
  const totals=['AFN','USD'].map(c=>{const rows=hawalaRows.filter(x=>(x.currency||'AFN')===c);return '<p><b>'+c+':</b> دریافت '+fmt(rows.filter(x=>x.type==='in').reduce((n,x)=>n+Number(x.amount||0),0),c)+' | پرداخت '+fmt(rows.filter(x=>x.type==='out').reduce((n,x)=>n+Number(x.amount||0),0),c)+'</p>'}).join('')
  w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش حواله</title><style>@page{size:A4 landscape;margin:12mm}body{font-family:Tahoma,Arial,sans-serif;color:#172033;font-size:11px}h2{color:#243b63}table{width:100%;border-collapse:collapse}th{background:#243b63;color:white;padding:8px;text-align:right}td{border:1px solid #d8dee9;padding:7px}.summary{padding:10px;background:#f3f6fb;margin:12px 0}</style></head><body><h2>گزارش دریافت و پرداخت حواله</h2><p>از '+safe(from)+' الی '+safe(to)+'</p><div class="summary">'+totals+'</div><table><thead><tr><th>شماره</th><th>تاریخ</th><th>شرح</th><th>شماره حواله</th><th>تفصیلات</th><th>نوعیت</th><th>مبلغ</th></tr></thead><tbody>'+body+'</tbody></table><script>window.onload=function(){window.print()}<\\/script></body></html>');w.document.close()
 }
 function printReport(){
  const w=window.open('','_blank');if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
  const body=visible.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+safe(r.date)+'</td><td>'+safe(r.label)+'</td><td>'+safe(r.details)+'</td><td>'+safe(r.type==='in'?'دریافت':r.type==='out'?'پرداخت':'افتتاحیه')+'</td><td>'+fmt(r.amount,r.currency)+'</td></tr>').join('')
  const cards=['AFN','USD'].map(c=>'<p><b>'+c+':</b> موجودی '+fmt(summary[c].balance,c)+' | دریافت '+fmt(summary[c].periodIn,c)+' | پرداخت '+fmt(summary[c].periodOut,c)+'</p>').join('')
  const dailyBody=dailySummary.map(r=>'<tr><td>'+safe(r.date)+'</td><td>'+safe(r.currency)+'</td><td>'+fmt(r.received,r.currency)+'</td><td>'+fmt(r.paid,r.currency)+'</td><td>'+fmt(r.closing,r.currency)+'</td></tr>').join('')
  w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش صندوق</title><style>@page{size:A4 landscape;margin:12mm}body{font-family:Tahoma,Arial,sans-serif;color:#172033;font-size:11px}.top{border-bottom:3px solid #243b63;padding-bottom:12px;margin-bottom:16px}h2{color:#243b63}.summary{padding:10px;background:#f3f6fb;margin:12px 0}table{width:100%;border-collapse:collapse}th{background:#243b63;color:white;padding:8px;text-align:right}td{border:1px solid #d8dee9;padding:7px}</style></head><body><header class="top"><div>DAWA HISAB PRO</div><h2>گزارش صندوق نقدی و حواله</h2><div>از '+safe(from)+' الی '+safe(to)+'</div></header><div class="summary">'+cards+'</div><h3>خلاصه روزانه صندوق</h3><table><thead><tr><th>تاریخ</th><th>ارز</th><th>دریافت روز</th><th>پرداخت روز</th><th>مانده پایان روز</th></tr></thead><tbody>'+dailyBody+'</tbody></table><h3>جزئیات گردش صندوق</h3><table><thead><tr><th>شماره</th><th>تاریخ</th><th>شرح</th><th>تفصیلات</th><th>نوعیت</th><th>مبلغ</th></tr></thead><tbody>'+body+'</tbody></table><script>window.onload=function(){window.print()}<\/script></body></html>')
  w.document.close()
 }
 return <div className="stack">
  <style>{'.cash-filters{display:flex;gap:12px;align-items:end;flex-wrap:wrap;margin:14px 0}.cash-filters label,.cash-form label{display:flex;flex-direction:column;gap:6px;font-size:13px;color:#475569}.cash-filters input,.cash-form input,.cash-form select{border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;background:#fff;min-width:150px}.cash-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:14px 0}.cash-card{border:1px solid #e2e8f0;border-radius:12px;padding:14px;background:#fff;min-width:0}.cash-card span{display:block;color:#64748b;font-size:12px;margin-bottom:8px}.cash-card strong{font-size:18px;overflow-wrap:anywhere}.cash-card small{display:block;color:#64748b;margin-top:6px}.cash-section{border:1px solid #e2e8f0;border-radius:11px;padding:10px 13px;margin:12px 0;background:#fff}.cash-section>summary{cursor:pointer;font-weight:600;color:#334155;list-style:none;display:flex;align-items:center;justify-content:space-between}.cash-section>summary:after{content:'＋';color:#64748b}.cash-section[open]>summary:after{content:'−'}.cash-section>.panel-head{margin-top:12px}.cash-note{background:#f8fafc;border:1px solid #e2e8f0;padding:12px;border-radius:9px;color:#475569;font-size:12px;line-height:1.9;margin-top:14px}.cash-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.cash-form .wide{grid-column:1/-1}@media(max-width:760px){.cash-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.cash-card strong{font-size:15px}.cash-form{grid-template-columns:1fr}}'}</style>
  <div className="panel">
   <div className="panel-head"><div><h3>صندوق نقدی دواخانه</h3><p>موجودی صندوق به تفکیک افغانی و دالر</p></div><div className="head-actions"><button className="primary" onClick={()=>{setFrom(today());setTo(today())}}><CalendarDays size={15}/> خلاصه امروز</button><button className="outline" onClick={printReport}><Printer size={15}/> نمایش / چاپ صندوق</button><button className="outline" onClick={()=>setShowHawala(v=>!v)}> {showHawala?'پنهان‌کردن':'نمایش'} حواله</button><button className="outline" onClick={printHawalaReport}><Printer size={15}/> چاپ حواله</button><button className="outline" onClick={load} disabled={busy}><RefreshCw size={15}/> تازه‌سازی</button></div></div>
   <div className="cash-filters"><label>از تاریخ<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>الی تاریخ<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
   {error&&<div className="alert error">{error}</div>}
   <div className="cash-cards">{['AFN','USD'].map(c=><div className="cash-card" key={c}><span>مجموع صندوق و حواله ({c})</span><strong>{fmt(summary[c].balance,c)}</strong><small>{summary[c].hasOpening?'موجودی افتتاحیه قدیمی':'شروع صندوق از صفر'}</small></div>)}</div>
   <details className="cash-section"><summary>جزئیات بانک ({fmt(bankHawalaSummary.AFN.balance,'AFN')} / {fmt(bankHawalaSummary.USD.balance,'USD')})</summary>
   <div className="cash-cards">{['AFN','USD'].map(c=><div className="cash-card" key={'bank'+c}><span>مانده بانک ({c})</span><strong>{fmt(bankHawalaSummary[c].balance,c)}</strong><small>دریافتی: {fmt(bankHawalaSummary[c].received,c)} | پرداختی: {fmt(bankHawalaSummary[c].paid,c)}</small></div>)}</div>
   </details>
   <details className="cash-section"><summary>سرمایه شخصی مالک و ثبت پول جدید</summary>
   <div className="panel-head"><div><h3>سرمایه شخصی مالک</h3><p>افزودن پول مالک به صندوق؛ جدا از درآمد فروش ثبت می‌شود.</p></div><button className="primary" onClick={()=>setShowCapitalForm(v=>!v)}>{showCapitalForm?'بستن':'ثبت سرمایه جدید مالک'}</button></div>
   {showCapitalForm&&<form className="cash-form" onSubmit={saveOwnerCapital}>
    <label>مبلغ سرمایه<input type="number" min="0.01" step="0.01" required value={capitalAmount} onChange={e=>setCapitalAmount(e.target.value)} placeholder="مبلغ را وارد کنید"/></label>
    <label>ارز<select value={capitalCurrency} onChange={e=>setCapitalCurrency(e.target.value)}><option value="AFN">افغانی</option><option value="USD">دالر</option></select></label>
    <label>تاریخ دریافت<input type="date" required value={capitalDate} onChange={e=>setCapitalDate(e.target.value)}/></label>
    <label>توضیحات<input value={capitalNote} onChange={e=>setCapitalNote(e.target.value)} placeholder="اختیاری"/></label>
    <div className="wide"><button className="primary" type="submit" disabled={capitalBusy}>{capitalBusy?'در حال ثبت...':'ثبت سرمایه در صندوق'}</button></div>
   </form>}
   </details>
   <details className="cash-section"><summary>تفکیک دریافت و پرداخت دوره</summary>
   <div className="panel-head"><div><h3>تفکیک دریافت و پرداخت دوره</h3><p>سرمایه مالک و وصول بدهی قبلی، فروش محسوب نمی‌شود.</p></div></div>
   <div className="cash-cards">
    {['AFN','USD'].map(c=><div className="cash-card" key={'sales-in'+c}><span>دریافت بابت فروش ({c})</span><strong>{fmt(summary[c].salesReceived,c)}</strong></div>)}
    {['AFN','USD'].map(c=><div className="cash-card" key={'debt-in'+c}><span>وصول بدهی قبلی مشتریان ({c})</span><strong>{fmt(summary[c].oldDebtReceived,c)}</strong></div>)}
    {['AFN','USD'].map(c=><div className="cash-card" key={'owner-in'+c}><span>سرمایه شخصی مالک ({c})</span><strong>{fmt(summary[c].ownerCapital,c)}</strong></div>)}
    {['AFN','USD'].map(c=><div className="cash-card" key={'other-in'+c}><span>سایر دریافت‌ها ({c})</span><strong>{fmt(summary[c].otherReceived,c)}</strong></div>)}
    {['AFN','USD'].map(c=><div className="cash-card" key={'purchase-out'+c}><span>پرداخت خرید ({c})</span><strong>{fmt(summary[c].purchasePaid,c)}</strong></div>)}
    {['AFN','USD'].map(c=><div className="cash-card" key={'other-out'+c}><span>سایر پرداخت‌ها ({c})</span><strong>{fmt(summary[c].otherPaid,c)}</strong></div>)}
    {['AFN','USD'].map(c=><div className="cash-card" key={'in-total'+c}><span>مجموع دریافت صندوق ({c})</span><strong>{fmt(summary[c].periodIn,c)}</strong></div>)}
    {['AFN','USD'].map(c=><div className="cash-card" key={'out-total'+c}><span>مجموع پرداخت صندوق ({c})</span><strong>{fmt(summary[c].periodOut,c)}</strong></div>)}
   </div>
   </details>
   {showHawala&&<><div className="panel-head"><div><h3>جزئیات حواله‌ها</h3><p>{hawalaRows.length} حواله در بازه انتخاب‌شده</p></div><button className="outline" onClick={printHawalaReport}><Printer size={15}/> نمایش / چاپ حواله</button></div><div className="table-wrap"><table><thead><tr><th>شماره</th><th>تاریخ</th><th>شرح</th><th>شماره حواله</th><th>تفصیلات</th><th>نوعیت</th><th>مبلغ</th></tr></thead><tbody>{hawalaRows.map((r,i)=><tr key={r.id}><td>{i+1}</td><td>{r.date}</td><td>{r.label}</td><td><b>{r.transfer_number||'—'}</b></td><td>{r.details||'—'}</td><td>{r.type==='in'?'دریافت':'پرداخت'}</td><td><b>{fmt(r.amount,r.currency)}</b></td></tr>)}{!hawalaRows.length&&<tr><td colSpan="7">در این بازه حواله‌ای ثبت نشده است.</td></tr>}</tbody></table></div></>}
   <details className="cash-section"><summary>خلاصه روزانه صندوق</summary>
   <div className="panel-head"><div><h3>خلاصه روزانه صندوق</h3><p>دریافت، پرداخت و مانده پایان هر روز به تفکیک ارز</p></div></div>
   <div className="table-wrap"><table><thead><tr><th>تاریخ</th><th>ارز</th><th>دریافت روز</th><th>پرداخت روز</th><th>مانده پایان روز</th></tr></thead><tbody>
    {dailySummary.map((r,i)=><tr key={r.date+'-'+r.currency}><td>{r.date}</td><td>{r.currency}</td><td><span className="status active-status">{fmt(r.received,r.currency)}</span></td><td>{fmt(r.paid,r.currency)}</td><td><b>{fmt(r.closing,r.currency)}</b></td></tr>)}
    {!dailySummary.length&&<tr><td colSpan="5">در این بازه گردش روزانه‌ای وجود ندارد.</td></tr>}
   </tbody></table></div>
   </details>
   <details className="cash-section"><summary>جزئیات گردش صندوق</summary>
   <div className="panel-head"><div><h3>جزئیات گردش صندوق</h3><p>{visible.length} حرکت در بازه انتخاب‌شده</p></div></div>
   <div className="table-wrap"><table><thead><tr><th>شماره</th><th>تاریخ</th><th>شرح</th><th>تفصیلات</th><th>نوعیت</th><th>مبلغ</th></tr></thead><tbody>
    {visible.map((r,i)=><tr key={r.id}><td>{i+1}</td><td>{r.date}</td><td><b>{r.label}</b></td><td>{r.details||'—'}</td><td>{r.type==='in'?<span className="status active-status"><ArrowDownLeft size={13}/> دریافت</span>:r.type==='out'?<span className="status"><ArrowUpRight size={13}/> پرداخت</span>:'افتتاحیه'}</td><td><b>{fmt(r.amount,r.currency)}</b></td></tr>)}
    {!visible.length&&<tr><td colSpan="6">{busy?'در حال بارگذاری...':'در این بازه حرکتی ثبت نشده است.'}</td></tr>}
   </tbody></table></div>
   </details>
   <details className="cash-section"><summary>راهنمای محاسبه صندوق</summary><div className="cash-note">مجموع دریافت صندوق از فروش، وصول بدهی قبلی، سرمایه مالک و سایر دریافت‌ها جداگانه تفکیک می‌شود؛ سرمایه مالک و وصول بدهی قبلی درآمد فروش نیستند. پرداخت‌ها و دریافت‌های اولیه بل‌ها نیز پس از کسر رسیدهای مرتبط، فقط یک‌بار محاسبه می‌شوند. برای هر حواله شماره حواله در رسید و گزارش ثبت می‌شود. پرداخت نقدی برگشت خرید دریافت صندوق و استرداد نقدی برگشت فروش پرداخت صندوق محسوب می‌شود. ارزها جداگانه محاسبه می‌شوند.</div>
  </div>
 </div>
}
