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
 const [data,setData]=useState({entries:[],returnPayments:[],bankHawala:[],customerPayments:[],supplierPayments:[],sarafTransactions:[],sarafExchanges:[],cashboxSourceIds:[]})
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[showHawala,setShowHawala]=useState(false)
 const load=useCallback(async()=>{
  if(!orgId||!branchId)return
  if(from>to){setError('تاریخ آغاز نمی‌تواند بعد از تاریخ ختم باشد.');return}
  setBusy(true);setError('')
  const [e,rp,cp,sp,allocations,supplierAllocations,ret,sales,purchases,expenses,saraf,sarafExchanges]=await Promise.all([
   supabase.from('cashbox_entries').select('id,entry_date,entry_type,category,description,amount,currency,source_id').eq('org_id',orgId).eq('branch_id',branchId).lte('entry_date',to).order('entry_date',{ascending:false}),
   supabase.from('return_payments').select('id,return_kind,return_id,payment_date,amount,currency,description').eq('org_id',orgId).eq('branch_id',branchId).eq('payment_method','cash').lte('payment_date',to),
   supabase.from('customer_payments').select('id,sale_id,payment_date,amount,currency,payment_method,receipt_no,notes').eq('org_id',orgId).eq('branch_id',branchId),
   supabase.from('supplier_payments').select('id,purchase_id,payment_date,amount,currency,payment_method,receipt_no,notes').eq('org_id',orgId).eq('branch_id',branchId),
   supabase.from('customer_payment_allocations').select('id,payment_id,sale_id,amount').eq('org_id',orgId).eq('branch_id',branchId),
    supabase.from('supplier_payment_allocations').select('id,payment_id,purchase_id,amount').eq('org_id',orgId).eq('branch_id',branchId),
   supabase.from('return_payments').select('id,return_kind,payment_date,amount,currency,payment_method,description').eq('org_id',orgId).eq('branch_id',branchId).in('payment_method',['bank','hawala']).lte('payment_date',to),
   supabase.from('sales').select('id,sale_date,paid,currency,payment_method').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').in('payment_method',['bank','hawala']).lte('sale_date',to),
   supabase.from('purchases').select('id,purchase_date,paid,currency,payment_method').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').in('payment_method',['bank','hawala']).lte('purchase_date',to),
   supabase.from('expenses').select('id,expense_date,amount,currency,payment_method,description,category').eq('org_id',orgId).eq('branch_id',branchId).in('payment_method',['bank','hawala']).lte('expense_date',to),
   supabase.from('saraf_transactions').select('id,saraf_id,transaction_date,transaction_type,amount,currency,reference_no,transfer_number,description,saraf_accounts(name)').eq('org_id',orgId).eq('branch_id',branchId).lte('transaction_date',to),
   supabase.from('saraf_exchanges').select('id,saraf_id,transaction_date,from_currency,from_amount,to_currency,to_amount,reference_no,transfer_number,description,saraf_accounts(name)').eq('org_id',orgId).eq('branch_id',branchId).lte('transaction_date',to)
  ])
  const failed=[e,rp,cp,sp,allocations,supplierAllocations,ret,sales,purchases,expenses,saraf,sarafExchanges].find(r=>r.error)
  if(failed){setError(failed.error.message||'بارگذاری صندوق انجام نشد.');setBusy(false);return}
  const bankHawala=[
   ...(cp.data||[]).filter(x=>dateOf(x.payment_date)<=to&&['bank','hawala'].includes(x.payment_method)).map(x=>({...x,source_id:x.id,date:x.payment_date,type:'in',label:x.payment_method==='bank'?'دریافت بانکی از مشتری':'حواله دریافتی مشتری',details:[x.receipt_no?'رسید '+x.receipt_no:'',x.notes||''].filter(Boolean).join(' | '),transfer_number:(x.notes||'').match(/شماره حواله:\s*([^|]+)/)?.[1]?.trim()||''})),
   ...(sp.data||[]).filter(x=>dateOf(x.payment_date)<=to&&['bank','hawala'].includes(x.payment_method)).map(x=>({...x,source_id:x.id,date:x.payment_date,type:'out',label:x.payment_method==='bank'?'پرداخت بانکی به فروشنده':'حواله پرداختی به فروشنده',details:[x.receipt_no?'رسید '+x.receipt_no:'',x.notes||''].filter(Boolean).join(' | '),transfer_number:(x.notes||'').match(/شماره حواله:\s*([^|]+)/)?.[1]?.trim()||''})),
   ...(ret.data||[]).map(x=>({...x,source_id:x.id,date:x.payment_date,type:x.return_kind==='purchase'?'in':'out',label:x.return_kind==='purchase'?'دریافت بانکی/حواله برگشت خرید':'استرداد بانکی/حواله برگشت فروش',details:x.description||''})),
   ...(sales.data||[]).map(x=>{const linked=(cp.data||[]).filter(p=>p.sale_id===x.id).reduce((n,p)=>n+Number(p.amount||0),0);const allocated=(allocations.data||[]).filter(a=>a.sale_id===x.id&&!(cp.data||[]).some(p=>p.id===a.payment_id&&p.sale_id===x.id)).reduce((n,a)=>n+Number(a.amount||0),0);return {...x,source_id:x.id,date:x.sale_date,type:'in',amount:Math.max(0,Number(x.paid||0)-linked-allocated),label:x.payment_method==='bank'?'فروش با بانک':'فروش با حواله'}}),
   ...(purchases.data||[]).map(x=>{const linked=(sp.data||[]).filter(p=>p.purchase_id===x.id).reduce((n,p)=>n+Number(p.amount||0),0);const allocated=(supplierAllocations.data||[]).filter(a=>a.purchase_id===x.id&&!(sp.data||[]).some(p=>p.id===a.payment_id&&p.purchase_id===x.id)).reduce((n,a)=>n+Number(a.amount||0),0);return {...x,source_id:x.id,date:x.purchase_date,type:'out',amount:Math.max(0,Number(x.paid||0)-linked-allocated),label:x.payment_method==='bank'?'خرید با بانک':'خرید با حواله'}}),
   ...(expenses.data||[]).map(x=>({...x,source_id:x.id,date:x.expense_date,type:'out',label:'مصرف از بانک / حواله',details:[x.category||'',x.description||''].filter(Boolean).join(' | ')}))
  ].filter(x=>Number(x.amount||0)>0)
  const cashboxReceiptSources=new Set((e.data||[]).map(x=>x.source_id).filter(Boolean))
  setData({entries:e.data||[],returnPayments:rp.data||[],bankHawala,cashboxSourceIds:[...cashboxReceiptSources],customerPayments:(cp.data||[]).filter(x=>x.payment_method==='cash'&&dateOf(x.payment_date)<=to&&!cashboxReceiptSources.has(x.id)),supplierPayments:(sp.data||[]).filter(x=>x.payment_method==='cash'&&dateOf(x.payment_date)<=to),sarafTransactions:saraf.data||[],sarafExchanges:sarafExchanges.data||[]})
  setBusy(false)
 },[orgId,branchId,from,to])
 useEffect(()=>{load()},[load])
 const ledger=useMemo(()=>{
  const a=[]
  data.entries.forEach(x=>a.push({id:'cashbox-'+x.id,date:dateOf(x.entry_date),type:x.entry_type==='opening'?'opening':x.entry_type==='income'?'in':'out',label:x.category,details:x.description||'',amount:Number(x.amount||0),currency:x.currency||'AFN'}))
   ;(data.customerPayments||[]).forEach(x=>a.push({id:'customer-receipt-'+x.id,date:dateOf(x.payment_date),type:'in',label:x.payment_method==='hawala'?'دریافت حواله از مشتری':'دریافت نقدی از مشتری',details:[x.receipt_no?'رسید '+x.receipt_no:'',x.notes||''].filter(Boolean).join(' | '),amount:Number(x.amount||0),currency:x.currency||'AFN'}))
   ;(data.supplierPayments||[]).filter(x=>!data.cashboxSourceIds.includes(x.id)).forEach(x=>a.push({id:'supplier-payment-'+x.id,date:dateOf(x.payment_date),type:'out',label:x.payment_method==='cash'?'پرداخت نقدی به فروشنده':x.payment_method==='bank'?'پرداخت بانکی به فروشنده':'حواله پرداختی به فروشنده',details:[x.receipt_no?'رسید '+x.receipt_no:'',x.notes||''].filter(Boolean).join(' | '),amount:Number(x.amount||0),currency:x.currency||'AFN'}))
   ;(data.bankHawala||[]).filter(x=>!x.source_id||!data.cashboxSourceIds.includes(x.source_id)).forEach(x=>a.push({id:'bank-hawala-'+x.id,date:dateOf(x.date),type:x.type,label:x.label,details:x.details||x.description||'',amount:Number(x.amount||0),currency:x.currency||'AFN'}))
  
  data.returnPayments.filter(x=>!data.cashboxSourceIds.includes(x.id)).forEach(x=>a.push({id:'return-payment-'+x.id,date:dateOf(x.payment_date),type:x.return_kind==='purchase'?'in':'out',label:x.return_kind==='purchase'?'دریافت نقدی از برگشت خرید':'استرداد نقدی برگشت فروش',details:(x.return_kind==='purchase'?'برگشت خرید ':'برگشت فروش ')+String(x.return_id||'').slice(0,8),amount:Number(x.amount||0),currency:x.currency||'AFN'}))
   ;(data.sarafTransactions||[]).forEach(x=>a.push({id:'saraf-'+x.id,date:dateOf(x.transaction_date),type:x.transaction_type==='receipt'?'in':'out',label:x.transaction_type==='receipt'?'رسید دریافت از صراف':'برداشت و تحویل به صراف',details:[x.saraf_accounts?.name?'صراف: '+x.saraf_accounts.name:'',x.reference_no?'رسید '+x.reference_no:'',x.transfer_number?'حواله '+x.transfer_number:'',x.description||''].filter(Boolean).join(' | '),amount:Number(x.amount||0),currency:x.currency||'AFN'}))
   ;(data.sarafExchanges||[]).forEach(x=>{const details=['تبادله اسعار',x.saraf_accounts?.name?'صراف: '+x.saraf_accounts.name:'',x.reference_no?'رسید '+x.reference_no:'',x.transfer_number?'حواله '+x.transfer_number:'',x.description||''].filter(Boolean).join(' | ');a.push({id:'saraf-exchange-out-'+x.id,date:dateOf(x.transaction_date),type:'out',label:'پرداخت '+x.from_currency+' برای تبادله',details,amount:Number(x.from_amount||0),currency:x.from_currency});a.push({id:'saraf-exchange-in-'+x.id,date:dateOf(x.transaction_date),type:'in',label:'دریافت '+x.to_currency+' از تبادله',details,amount:Number(x.to_amount||0),currency:x.to_currency})})
  return a.sort((x,y)=>y.date.localeCompare(x.date)||x.id.localeCompare(y.id))
 },[data])
 const summary=useMemo(()=>{
  const out={}
  ;['AFN','USD'].forEach(c=>{
   const openingRow=ledger.find(x=>x.type==='opening'&&x.currency===c),start=openingRow?.date||'0000-01-01'
   const all=ledger.filter(x=>x.currency===c&&x.type!=='opening'&&x.date>=start)
   const period=ledger.filter(x=>x.currency===c&&x.type!=='opening'&&x.date>=from&&x.date<=to)
   const sum=(xs,t)=>xs.filter(x=>x.type===t).reduce((n,x)=>n+x.amount,0)
   out[c]={balance:Number(openingRow?.amount||0)+sum(all,'in')-sum(all,'out'),periodIn:sum(period,'in'),periodOut:sum(period,'out'),hasOpening:!!openingRow,openingDate:openingRow?.date||''}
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
  <style>{'.cash-filters{display:flex;gap:12px;align-items:end;flex-wrap:wrap;margin:14px 0}.cash-filters label,.cash-form label{display:flex;flex-direction:column;gap:6px;font-size:13px;color:#475569}.cash-filters input,.cash-form input,.cash-form select{border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;background:#fff;min-width:150px}.cash-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:14px 0}.cash-card{border:1px solid #e2e8f0;border-radius:12px;padding:14px;background:#fff;min-width:0}.cash-card span{display:block;color:#64748b;font-size:12px;margin-bottom:8px}.cash-card strong{font-size:18px;overflow-wrap:anywhere}.cash-card small{display:block;color:#64748b;margin-top:6px}.cash-note{background:#f8fafc;border:1px solid #e2e8f0;padding:12px;border-radius:9px;color:#475569;font-size:12px;line-height:1.9;margin-top:14px}.cash-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.cash-form .wide{grid-column:1/-1}@media(max-width:760px){.cash-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.cash-card strong{font-size:15px}.cash-form{grid-template-columns:1fr}}'}</style>
  <div className="panel">
   <div className="panel-head"><div><h3>صندوق نقدی دواخانه</h3><p>موجودی صندوق به تفکیک افغانی و دالر</p></div><div className="head-actions"><button className="primary" onClick={()=>{setFrom(today());setTo(today())}}><CalendarDays size={15}/> خلاصه امروز</button><button className="outline" onClick={printReport}><Printer size={15}/> نمایش / چاپ صندوق</button><button className="outline" onClick={()=>setShowHawala(v=>!v)}> {showHawala?'پنهان‌کردن':'نمایش'} حواله</button><button className="outline" onClick={printHawalaReport}><Printer size={15}/> چاپ حواله</button><button className="outline" onClick={load} disabled={busy}><RefreshCw size={15}/> تازه‌سازی</button></div></div>
   <div className="cash-filters"><label>از تاریخ<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>الی تاریخ<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
   {error&&<div className="alert error">{error}</div>}
   <div className="cash-cards">{['AFN','USD'].map(c=><div className="cash-card" key={c}><span>مجموع صندوق و حواله ({c})</span><strong>{fmt(summary[c].balance,c)}</strong><small>{summary[c].hasOpening?'موجودی افتتاحیه قدیمی':'شروع صندوق از صفر'}</small></div>)}</div>
   <div className="cash-cards">{['AFN','USD'].map(c=><div className="cash-card" key={'bank'+c}><span>مانده بانک ({c})</span><strong>{fmt(bankHawalaSummary[c].balance,c)}</strong><small>دریافتی: {fmt(bankHawalaSummary[c].received,c)} | پرداختی: {fmt(bankHawalaSummary[c].paid,c)}</small></div>)}</div>
   <div className="cash-cards">{['AFN','USD'].map(c=><div className="cash-card" key={'in'+c}><span>دریافت این دوره ({c})</span><strong>{fmt(summary[c].periodIn,c)}</strong></div>)}{['AFN','USD'].map(c=><div className="cash-card" key={'out'+c}><span>پرداخت این دوره ({c})</span><strong>{fmt(summary[c].periodOut,c)}</strong></div>)}</div>
   {showHawala&&<><div className="panel-head"><div><h3>جزئیات حواله‌ها</h3><p>{hawalaRows.length} حواله در بازه انتخاب‌شده</p></div><button className="outline" onClick={printHawalaReport}><Printer size={15}/> نمایش / چاپ حواله</button></div><div className="table-wrap"><table><thead><tr><th>شماره</th><th>تاریخ</th><th>شرح</th><th>شماره حواله</th><th>تفصیلات</th><th>نوعیت</th><th>مبلغ</th></tr></thead><tbody>{hawalaRows.map((r,i)=><tr key={r.id}><td>{i+1}</td><td>{r.date}</td><td>{r.label}</td><td><b>{r.transfer_number||'—'}</b></td><td>{r.details||'—'}</td><td>{r.type==='in'?'دریافت':'پرداخت'}</td><td><b>{fmt(r.amount,r.currency)}</b></td></tr>)}{!hawalaRows.length&&<tr><td colSpan="7">در این بازه حواله‌ای ثبت نشده است.</td></tr>}</tbody></table></div></>}
   <div className="panel-head"><div><h3>خلاصه روزانه صندوق</h3><p>دریافت، پرداخت و مانده پایان هر روز به تفکیک ارز</p></div></div>
   <div className="table-wrap"><table><thead><tr><th>تاریخ</th><th>ارز</th><th>دریافت روز</th><th>پرداخت روز</th><th>مانده پایان روز</th></tr></thead><tbody>
    {dailySummary.map((r,i)=><tr key={r.date+'-'+r.currency}><td>{r.date}</td><td>{r.currency}</td><td><span className="status active-status">{fmt(r.received,r.currency)}</span></td><td>{fmt(r.paid,r.currency)}</td><td><b>{fmt(r.closing,r.currency)}</b></td></tr>)}
    {!dailySummary.length&&<tr><td colSpan="5">در این بازه گردش روزانه‌ای وجود ندارد.</td></tr>}
   </tbody></table></div>
   <div className="panel-head"><div><h3>جزئیات گردش صندوق</h3><p>{visible.length} حرکت در بازه انتخاب‌شده</p></div></div>
   <div className="table-wrap"><table><thead><tr><th>شماره</th><th>تاریخ</th><th>شرح</th><th>تفصیلات</th><th>نوعیت</th><th>مبلغ</th></tr></thead><tbody>
    {visible.map((r,i)=><tr key={r.id}><td>{i+1}</td><td>{r.date}</td><td><b>{r.label}</b></td><td>{r.details||'—'}</td><td>{r.type==='in'?<span className="status active-status"><ArrowDownLeft size={13}/> دریافت</span>:r.type==='out'?<span className="status"><ArrowUpRight size={13}/> پرداخت</span>:'افتتاحیه'}</td><td><b>{fmt(r.amount,r.currency)}</b></td></tr>)}
    {!visible.length&&<tr><td colSpan="6">{busy?'در حال بارگذاری...':'در این بازه حرکتی ثبت نشده است.'}</td></tr>}
   </tbody></table></div>
   <div className="cash-note">مجموع صندوق شامل دریافت و پرداخت نقدی، بانکی و حواله‌ای است. پرداخت‌ها و دریافت‌های اولیه بل‌ها نیز پس از کسر رسیدهای مرتبط، فقط یک‌بار محاسبه می‌شوند. برای هر حواله شماره حواله در رسید و گزارش ثبت می‌شود. پرداخت نقدی برگشت خرید دریافت صندوق و استرداد نقدی برگشت فروش پرداخت صندوق محسوب می‌شود. ارزها جداگانه محاسبه می‌شوند.</div>
  </div>
 </div>
}
