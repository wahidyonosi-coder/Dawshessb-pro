import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { ArrowDownLeft, ArrowUpRight, Plus, Printer, RefreshCw, Wallet, Trash2, CalendarDays } from 'lucide-react'

const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
const firstDay=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-01'}
const fmt=(n,c='AFN')=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))+' '+c
const safe=v=>String(v??'').replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]))
const dateOf=v=>String(v||'').slice(0,10)

export default function Cashbox({orgId,branchId}) {
 const [from,setFrom]=useState(firstDay()),[to,setTo]=useState(today())
 const [data,setData]=useState({entries:[],sales:[],purchases:[],customerPayments:[],supplierPayments:[],expenses:[],returnPayments:[]})
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[modal,setModal]=useState('')
 const [form,setForm]=useState({entry_type:'income',entry_date:today(),category:'درآمد متفرقه',description:'',amount:'',currency:'AFN'})
 const [opening,setOpening]=useState({entry_date:today(),amount:'',currency:'AFN'})
 const load=useCallback(async()=>{
  if(!orgId||!branchId)return
  if(from>to){setError('تاریخ آغاز نمی‌تواند بعد از تاریخ ختم باشد.');return}
  setBusy(true);setError('')
  const [e,s,p,cp,sp,x,rp]=await Promise.all([
   supabase.from('cashbox_entries').select('id,entry_date,entry_type,category,description,amount,currency').eq('org_id',orgId).eq('branch_id',branchId).lte('entry_date',to).order('entry_date',{ascending:false}),
   supabase.from('sales').select('id,invoice_no,sale_date,paid,currency').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').lte('sale_date',to).gt('paid',0),
   supabase.from('purchases').select('id,invoice_no,purchase_date,paid,currency').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').lte('purchase_date',to).gt('paid',0),
   supabase.from('customer_payments').select('id,sale_id,payment_date,amount,currency,receipt_no,payment_method').eq('org_id',orgId).eq('branch_id',branchId),
   supabase.from('supplier_payments').select('id,purchase_id,payment_date,amount,currency,receipt_no,payment_method').eq('org_id',orgId).eq('branch_id',branchId),
   supabase.from('expenses').select('id,expense_date,category,description,amount,currency,payment_method').eq('org_id',orgId).eq('branch_id',branchId).eq('payment_method','cash').lte('expense_date',to),
   supabase.from('return_payments').select('id,return_kind,return_id,payment_date,amount,currency,description').eq('org_id',orgId).eq('branch_id',branchId).eq('payment_method','cash').lte('payment_date',to)
  ])
  const failed=[e,s,p,cp,sp,x,rp].find(r=>r.error)
  if(failed){setError(failed.error.message||'بارگذاری صندوق انجام نشد.');setBusy(false);return}
  setData({entries:e.data||[],sales:s.data||[],purchases:p.data||[],customerPayments:cp.data||[],supplierPayments:sp.data||[],expenses:x.data||[],returnPayments:rp.data||[]})
  setBusy(false)
 },[orgId,branchId,from,to])
 useEffect(()=>{load()},[load])
 const ledger=useMemo(()=>{
  const a=[]
  data.entries.forEach(x=>a.push({id:'manual-'+x.id,date:dateOf(x.entry_date),type:x.entry_type==='opening'?'opening':x.entry_type==='income'?'in':'out',label:x.category,details:x.description||'',amount:Number(x.amount||0),currency:x.currency||'AFN',manualId:x.id}))
  const customerPaidBySale=new Map()
  data.customerPayments.forEach(x=>{if(x.sale_id)customerPaidBySale.set(x.sale_id,(customerPaidBySale.get(x.sale_id)||0)+Number(x.amount||0))})
  data.sales.forEach(x=>{const initialPaid=Math.max(0,Number(x.paid||0)-(customerPaidBySale.get(x.id)||0));if(initialPaid>0)a.push({id:'sale-'+x.id,date:dateOf(x.sale_date),type:'in',label:'پرداخت اولیه بل فروش',details:'بل فروش '+(x.invoice_no||''),amount:initialPaid,currency:x.currency||'AFN'})})
  const supplierPaidByPurchase=new Map()
  data.supplierPayments.forEach(x=>{if(x.purchase_id)supplierPaidByPurchase.set(x.purchase_id,(supplierPaidByPurchase.get(x.purchase_id)||0)+Number(x.amount||0))})
  data.purchases.forEach(x=>{const initialPaid=Math.max(0,Number(x.paid||0)-(supplierPaidByPurchase.get(x.id)||0));if(initialPaid>0)a.push({id:'purchase-'+x.id,date:dateOf(x.purchase_date),type:'out',label:'پرداخت اولیه بل خرید',details:'بل خرید '+(x.invoice_no||''),amount:initialPaid,currency:x.currency||'AFN'})})
  data.customerPayments.filter(x=>x.payment_method==='cash'&&dateOf(x.payment_date)<=to).forEach(x=>a.push({id:'customer-'+x.id,date:dateOf(x.payment_date),type:'in',label:'دریافت نقدی از مشتری',details:x.receipt_no||'رسید مشتری',amount:Number(x.amount||0),currency:x.currency||'AFN'}))
  data.supplierPayments.filter(x=>x.payment_method==='cash'&&dateOf(x.payment_date)<=to).forEach(x=>a.push({id:'supplier-'+x.id,date:dateOf(x.payment_date),type:'out',label:'پرداخت نقدی به فروشنده',details:x.receipt_no||'پرداخت فروشنده',amount:Number(x.amount||0),currency:x.currency||'AFN'}))
  data.expenses.forEach(x=>a.push({id:'expense-'+x.id,date:dateOf(x.expense_date),type:'out',label:'مصارف دواخانه: '+x.category,details:x.description||'',amount:Number(x.amount||0),currency:x.currency||'AFN'}))
  data.returnPayments.forEach(x=>a.push({id:'return-payment-'+x.id,date:dateOf(x.payment_date),type:x.return_kind==='purchase'?'in':'out',label:x.return_kind==='purchase'?'دریافت نقدی از برگشت خرید':'استرداد نقدی برگشت فروش',details:(x.return_kind==='purchase'?'برگشت خرید ':'برگشت فروش ')+String(x.return_id||'').slice(0,8),amount:Number(x.amount||0),currency:x.currency||'AFN'}))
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
 async function saveOpening(e){
  e.preventDefault();const amount=Number(opening.amount)
  if(!Number.isFinite(amount)||amount<=0){setError('مبلغ موجودی افتتاحیه باید بیشتر از صفر باشد.');return}
  setBusy(true);setError('')
  const {error}=await supabase.from('cashbox_entries').insert({org_id:orgId,branch_id:branchId,entry_date:opening.entry_date,entry_type:'opening',category:'موجودی افتتاحیه',description:'موجودی آغازین صندوق',amount,currency:opening.currency})
  if(error)setError(error.code==='23505'?'برای این ارز قبلاً موجودی افتتاحیه ثبت شده است.':'ثبت افتتاحیه انجام نشد: '+error.message)
  else{setModal('');setOpening({entry_date:today(),amount:'',currency:'AFN'});await load()}
  setBusy(false)
 }
 async function saveEntry(e){
  e.preventDefault();const amount=Number(form.amount)
  if(!form.category.trim()||!Number.isFinite(amount)||amount<=0){setError('شرح و مبلغ را درست وارد کنید.');return}
  setBusy(true);setError('')
  const {error}=await supabase.from('cashbox_entries').insert({org_id:orgId,branch_id:branchId,entry_date:form.entry_date,entry_type:form.entry_type,category:form.category.trim(),description:form.description.trim()||null,amount,currency:form.currency})
  if(error)setError('ثبت حرکت صندوق انجام نشد: '+error.message)
  else{setModal('');setForm({entry_type:'income',entry_date:today(),category:'درآمد متفرقه',description:'',amount:'',currency:'AFN'});await load()}
  setBusy(false)
 }
 async function removeEntry(id){
  if(!window.confirm('این حرکت دستی صندوق حذف شود؟'))return
  setBusy(true);const {error}=await supabase.from('cashbox_entries').delete().eq('id',id)
  if(error)setError('حذف انجام نشد: '+error.message);else await load()
  setBusy(false)
 }
 function printReport(){
  const w=window.open('','_blank');if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
  const body=visible.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+safe(r.date)+'</td><td>'+safe(r.label)+'</td><td>'+safe(r.details)+'</td><td>'+safe(r.type==='in'?'دریافت':r.type==='out'?'پرداخت':'افتتاحیه')+'</td><td>'+fmt(r.amount,r.currency)+'</td></tr>').join('')
  const cards=['AFN','USD'].map(c=>'<p><b>'+c+':</b> موجودی '+fmt(summary[c].balance,c)+' | دریافت '+fmt(summary[c].periodIn,c)+' | پرداخت '+fmt(summary[c].periodOut,c)+'</p>').join('')
  const dailyBody=dailySummary.map(r=>'<tr><td>'+safe(r.date)+'</td><td>'+safe(r.currency)+'</td><td>'+fmt(r.received,r.currency)+'</td><td>'+fmt(r.paid,r.currency)+'</td><td>'+fmt(r.closing,r.currency)+'</td></tr>').join('')
  w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش صندوق</title><style>@page{size:A4 landscape;margin:12mm}body{font-family:Tahoma,Arial,sans-serif;color:#172033;font-size:11px}.top{border-bottom:3px solid #243b63;padding-bottom:12px;margin-bottom:16px}h2{color:#243b63}.summary{padding:10px;background:#f3f6fb;margin:12px 0}table{width:100%;border-collapse:collapse}th{background:#243b63;color:white;padding:8px;text-align:right}td{border:1px solid #d8dee9;padding:7px}</style></head><body><header class="top"><div>DAWA HISAB PRO</div><h2>گزارش صندوق نقدی</h2><div>از '+safe(from)+' الی '+safe(to)+'</div></header><div class="summary">'+cards+'</div><h3>خلاصه روزانه صندوق</h3><table><thead><tr><th>تاریخ</th><th>ارز</th><th>دریافت روز</th><th>پرداخت روز</th><th>مانده پایان روز</th></tr></thead><tbody>'+dailyBody+'</tbody></table><h3>جزئیات گردش صندوق</h3><table><thead><tr><th>شماره</th><th>تاریخ</th><th>شرح</th><th>تفصیلات</th><th>نوعیت</th><th>مبلغ</th></tr></thead><tbody>'+body+'</tbody></table><script>window.onload=function(){window.print()}<\/script></body></html>')
  w.document.close()
 }
 return <div className="stack">
  <style>{'.cash-filters{display:flex;gap:12px;align-items:end;flex-wrap:wrap;margin:14px 0}.cash-filters label,.cash-form label{display:flex;flex-direction:column;gap:6px;font-size:13px;color:#475569}.cash-filters input,.cash-form input,.cash-form select{border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;background:#fff;min-width:150px}.cash-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:14px 0}.cash-card{border:1px solid #e2e8f0;border-radius:12px;padding:14px;background:#fff;min-width:0}.cash-card span{display:block;color:#64748b;font-size:12px;margin-bottom:8px}.cash-card strong{font-size:18px;overflow-wrap:anywhere}.cash-card small{display:block;color:#64748b;margin-top:6px}.cash-note{background:#f8fafc;border:1px solid #e2e8f0;padding:12px;border-radius:9px;color:#475569;font-size:12px;line-height:1.9;margin-top:14px}.cash-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.cash-form .wide{grid-column:1/-1}@media(max-width:760px){.cash-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.cash-card strong{font-size:15px}.cash-form{grid-template-columns:1fr}}'}</style>
  <div className="panel">
   <div className="panel-head"><div><h3>صندوق نقدی دواخانه</h3><p>موجودی صندوق به تفکیک افغانی و دالر</p></div><div className="head-actions"><button className="primary" onClick={()=>{setFrom(today());setTo(today())}}><CalendarDays size={15}/> خلاصه امروز</button><button className="outline" onClick={printReport}><Printer size={15}/> نمایش / چاپ A4</button><button className="outline" onClick={load} disabled={busy}><RefreshCw size={15}/> تازه‌سازی</button></div></div>
   <div className="cash-filters"><label>از تاریخ<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>الی تاریخ<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><div className="head-actions"><button className="primary" onClick={()=>setModal('opening')}><Wallet size={15}/> موجودی افتتاحیه</button><button className="outline" onClick={()=>setModal('entry')}><Plus size={15}/> ثبت دریافت / پرداخت</button></div></div>
   {error&&<div className="alert error">{error}</div>}
   <div className="cash-cards">{['AFN','USD'].map(c=><div className="cash-card" key={c}><span>موجودی صندوق ({c})</span><strong>{fmt(summary[c].balance,c)}</strong><small>{summary[c].hasOpening?'افتتاحیه از '+summary[c].openingDate:'بدون موجودی افتتاحیه'}</small></div>)}</div>
   <div className="cash-cards">{['AFN','USD'].map(c=><div className="cash-card" key={'in'+c}><span>دریافت این دوره ({c})</span><strong>{fmt(summary[c].periodIn,c)}</strong></div>)}{['AFN','USD'].map(c=><div className="cash-card" key={'out'+c}><span>پرداخت این دوره ({c})</span><strong>{fmt(summary[c].periodOut,c)}</strong></div>)}</div>
   <div className="panel-head"><div><h3>خلاصه روزانه صندوق</h3><p>دریافت، پرداخت و مانده پایان هر روز به تفکیک ارز</p></div></div>
   <div className="table-wrap"><table><thead><tr><th>تاریخ</th><th>ارز</th><th>دریافت روز</th><th>پرداخت روز</th><th>مانده پایان روز</th></tr></thead><tbody>
    {dailySummary.map((r,i)=><tr key={r.date+'-'+r.currency}><td>{r.date}</td><td>{r.currency}</td><td><span className="status active-status">{fmt(r.received,r.currency)}</span></td><td>{fmt(r.paid,r.currency)}</td><td><b>{fmt(r.closing,r.currency)}</b></td></tr>)}
    {!dailySummary.length&&<tr><td colSpan="5">در این بازه گردش روزانه‌ای وجود ندارد.</td></tr>}
   </tbody></table></div>
   <div className="panel-head"><div><h3>جزئیات گردش صندوق</h3><p>{visible.length} حرکت در بازه انتخاب‌شده</p></div></div>
   <div className="table-wrap"><table><thead><tr><th>شماره</th><th>تاریخ</th><th>شرح</th><th>تفصیلات</th><th>نوعیت</th><th>مبلغ</th><th>عملیات</th></tr></thead><tbody>
    {visible.map((r,i)=><tr key={r.id}><td>{i+1}</td><td>{r.date}</td><td><b>{r.label}</b></td><td>{r.details||'—'}</td><td>{r.type==='in'?<span className="status active-status"><ArrowDownLeft size={13}/> دریافت</span>:r.type==='out'?<span className="status"><ArrowUpRight size={13}/> پرداخت</span>:'افتتاحیه'}</td><td><b>{fmt(r.amount,r.currency)}</b></td><td>{r.manualId&&<button className="danger small" onClick={()=>removeEntry(r.manualId)} disabled={busy}><Trash2 size={14}/> حذف</button>}</td></tr>)}
    {!visible.length&&<tr><td colSpan="7">{busy?'در حال بارگذاری...':'در این بازه حرکتی ثبت نشده است.'}</td></tr>}
   </tbody></table></div>
   <div className="cash-note">خرید و فروش نقدی اولیه از مبلغ پرداخت‌شده هر بل محاسبه می‌شود. رسید مشتری و پرداخت فروشنده فقط وقتی روش پرداخت «نقدی» باشد حساب می‌شود. فقط مصارف با روش پرداخت نقدی به‌عنوان پرداخت افغانی محاسبه می‌گردد. پرداخت نقدی برگشت خرید دریافت صندوق و استرداد نقدی برگشت فروش پرداخت صندوق محسوب می‌شود؛ پرداخت بانکی و حواله در صندوق نقدی حساب نمی‌شود. ارزها جداگانه محاسبه می‌شوند. موجودی افتتاحیه را در نخستین روزی ثبت کنید که می‌خواهید حساب صندوق از آن تاریخ آغاز شود.</div>
  </div>
  {modal==='opening'&&<div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setModal('')}}><section className="modal"><header className="modal-head"><h3>ثبت موجودی افتتاحیه صندوق</h3><button className="icon-btn" onClick={()=>setModal('')}>×</button></header><form onSubmit={saveOpening}><div className="cash-form"><label>تاریخ آغاز<input type="date" value={opening.entry_date} onChange={e=>setOpening({...opening,entry_date:e.target.value})} required/></label><label>ارز<select value={opening.currency} onChange={e=>setOpening({...opening,currency:e.target.value})}><option value="AFN">افغانی (AFN)</option><option value="USD">دالر (USD)</option></select></label><label className="wide">موجودی صندوق<input type="number" min="0.01" step="0.01" value={opening.amount} onChange={e=>setOpening({...opening,amount:e.target.value})} required placeholder="مبلغ موجود در صندوق"/></label></div><div className="head-actions" style={{marginTop:16}}><button className="primary" disabled={busy}>ثبت موجودی افتتاحیه</button><button type="button" className="outline" onClick={()=>setModal('')}>انصراف</button></div></form></section></div>}
  {modal==='entry'&&<div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setModal('')}}><section className="modal"><header className="modal-head"><h3>ثبت دریافت یا پرداخت صندوق</h3><button className="icon-btn" onClick={()=>setModal('')}>×</button></header><form onSubmit={saveEntry}><div className="cash-form"><label>نوعیت<select value={form.entry_type} onChange={e=>setForm({...form,entry_type:e.target.value,category:e.target.value==='income'?'درآمد متفرقه':'پرداخت متفرقه'})}><option value="income">دریافت</option><option value="expense">پرداخت</option></select></label><label>تاریخ<input type="date" value={form.entry_date} onChange={e=>setForm({...form,entry_date:e.target.value})} required/></label><label>شرح<input value={form.category} onChange={e=>setForm({...form,category:e.target.value})} required/></label><label>ارز<select value={form.currency} onChange={e=>setForm({...form,currency:e.target.value})}><option value="AFN">افغانی (AFN)</option><option value="USD">دالر (USD)</option></select></label><label className="wide">مبلغ<input type="number" min="0.01" step="0.01" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} required/></label><label className="wide">تفصیلات<input value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="توضیحات اختیاری"/></label></div><div className="head-actions" style={{marginTop:16}}><button className="primary" disabled={busy}>ثبت حرکت صندوق</button><button type="button" className="outline" onClick={()=>setModal('')}>انصراف</button></div></form></section></div>}
 </div>
}
