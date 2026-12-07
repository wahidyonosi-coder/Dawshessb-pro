import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { Plus, RefreshCw, Printer, Trash2, ArrowDownLeft, ArrowUpRight, Wallet, Search, ArrowLeftRight } from 'lucide-react'

const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
const fmt=(n,c='AFN')=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))+' '+c
const safe=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const blank=()=>({transaction_date:today(),transaction_type:'receipt',amount:'',currency:'AFN',reference_no:'',transfer_number:'',description:''})
const blankExchange=()=>({transaction_date:today(),from_currency:'USD',from_amount:'',to_currency:'AFN',to_amount:'',reference_rate:'',reference_no:'',transfer_number:'',description:''})

export default function SarafAccounts({orgId,branchId}) {
 const [accounts,setAccounts]=useState([])
 const [transactions,setTransactions]=useState([])
 const [exchanges,setExchanges]=useState([])
 const [selected,setSelected]=useState('')
 const [search,setSearch]=useState('')
 const [busy,setBusy]=useState(false)
 const [saving,setSaving]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [accountName,setAccountName]=useState('')
 const [accountPhone,setAccountPhone]=useState('')
 const [accountNotes,setAccountNotes]=useState('')
 const [showAccountForm,setShowAccountForm]=useState(false)
 const [showEntryForm,setShowEntryForm]=useState(false)
 const [showExchangeForm,setShowExchangeForm]=useState(false)
 const [exchangeForm,setExchangeForm]=useState(blankExchange())
 const [form,setForm]=useState(blank())

 const load=useCallback(async()=>{
  if(!orgId||!branchId)return
  setBusy(true);setError('')
  const [a,t,x]=await Promise.all([
   supabase.from('saraf_accounts').select('id,name,phone,notes,is_active').eq('org_id',orgId).eq('branch_id',branchId).eq('is_active',true).order('name'),
   supabase.from('saraf_transactions').select('id,saraf_id,transaction_date,transaction_type,amount,currency,reference_no,transfer_number,description,created_at').eq('org_id',orgId).eq('branch_id',branchId).order('transaction_date',{ascending:false}).order('created_at',{ascending:false}),
   supabase.from('saraf_exchanges').select('id,saraf_id,transaction_date,from_currency,from_amount,to_currency,to_amount,exchange_rate,reference_rate,exchange_gain_loss,reference_no,transfer_number,description,created_at').eq('org_id',orgId).eq('branch_id',branchId).order('transaction_date',{ascending:false}).order('created_at',{ascending:false})
  ])
  if(a.error||t.error||x.error){setError(a.error?.message||t.error?.message||x.error?.message||'بارگذاری معلومات انجام نشد.');setBusy(false);return}
  setAccounts(a.data||[]);setTransactions(t.data||[]);setExchanges(x.data||[])
  setSelected(old=>(a.data||[]).some(x=>x.id===old)?old:(a.data||[])[0]?.id||'')
  setBusy(false)
 },[orgId,branchId])
 useEffect(()=>{load()},[load])

 const filteredAccounts=accounts.filter(a=>a.name.toLowerCase().includes(search.trim().toLowerCase())||String(a.phone||'').includes(search.trim()))
 const visible=useMemo(()=>transactions.filter(x=>x.saraf_id===selected),[transactions,selected])
 const balances=useMemo(()=>{
  const result={}
  for(const a of accounts)result[a.id]={AFN:0,USD:0}
  for(const x of transactions){
   if(!result[x.saraf_id])continue
   const c=x.currency||'AFN'
   result[x.saraf_id][c]=(result[x.saraf_id][c]||0)+(x.transaction_type==='withdrawal'?1:-1)*Number(x.amount||0)
  }
  for(const x of exchanges){
   if(!result[x.saraf_id])continue
   result[x.saraf_id][x.from_currency]+=Number(x.from_amount||0)
   result[x.saraf_id][x.to_currency]-=Number(x.to_amount||0)
  }
  return result
 },[accounts,transactions,exchanges])
 const totals=useMemo(()=>{
  const out={AFN:{received:0,paid:0,balance:0},USD:{received:0,paid:0,balance:0}}
  visible.forEach(x=>{const c=x.currency||'AFN';if(!out[c])return;if(x.transaction_type==='receipt')out[c].received+=Number(x.amount||0);else out[c].paid+=Number(x.amount||0)})
  exchanges.filter(x=>x.saraf_id===selected).forEach(x=>{out[x.from_currency].paid+=Number(x.from_amount||0);out[x.to_currency].received+=Number(x.to_amount||0)})
  Object.keys(out).forEach(c=>out[c].balance=out[c].paid-out[c].received)
  return out
 },[visible,exchanges,selected])
 const exchangeResult=useMemo(()=>{
  const result={AFN:0,USD:0}
  exchanges.filter(x=>x.saraf_id===selected&&x.exchange_gain_loss!==null&&x.exchange_gain_loss!==undefined).forEach(x=>{
   if(Object.prototype.hasOwnProperty.call(result,x.to_currency))result[x.to_currency]+=Number(x.exchange_gain_loss||0)
  })
  return result
 },[exchanges,selected])
 const account=accounts.find(x=>x.id===selected)
 const visibleLedger=useMemo(()=>[...visible.map(x=>({...x,entry_kind:'transaction'})),...exchanges.filter(x=>x.saraf_id===selected).map(x=>({...x,entry_kind:'exchange'}))].sort((a,b)=>String(b.transaction_date).localeCompare(String(a.transaction_date))||String(b.created_at||'').localeCompare(String(a.created_at||''))),[visible,exchanges,selected])

 async function addAccount(e){
  e.preventDefault()
  if(!accountName.trim()){setError('نام صراف را بنویسید.');return}
  setSaving(true);setError('')
  const {error}=await supabase.from('saraf_accounts').insert({org_id:orgId,branch_id:branchId,name:accountName.trim(),phone:accountPhone.trim()||null,notes:accountNotes.trim()||null})
  if(error)setError(error.message)
  else{setAccountName('');setAccountPhone('');setAccountNotes('');setShowAccountForm(false);setNotice('صراف جدید ثبت شد.');await load()}
  setSaving(false)
 }
 async function addTransaction(e){
  e.preventDefault()
  if(!selected){setError('ابتدا صراف را انتخاب کنید.');return}
  if(!(Number(form.amount)>0)){setError('مبلغ باید بیشتر از صفر باشد.');return}
  if(form.transaction_type==='receipt'&&form.transfer_number.trim()===''){/* شماره حواله اختیاری است */}
  setSaving(true);setError('')
  const payload={org_id:orgId,branch_id:branchId,saraf_id:selected,transaction_date:form.transaction_date,transaction_type:form.transaction_type,amount:Number(form.amount),currency:form.currency,reference_no:form.reference_no.trim()||null,transfer_number:form.transfer_number.trim()||null,description:form.description.trim()||null}
  const {error}=await supabase.from('saraf_transactions').insert(payload)
  if(error)setError(error.message)
  else{setForm(blank());setShowEntryForm(false);setNotice('معامله صراف ثبت شد.');await load()}
  setSaving(false)
 }
 async function addExchange(e){
  e.preventDefault()
  if(!selected){setError('ابتدا صراف را انتخاب کنید.');return}
  if(formExchangeInvalid()){setError('مبلغ هر دو طرف تبادله باید بیشتر از صفر باشد و ارزها متفاوت باشند.');return}
  setSaving(true);setError('')
  const fromAmount=Number(exchangeForm.from_amount),toAmount=Number(exchangeForm.to_amount),exchangeRate=toAmount/fromAmount,referenceText=String(exchangeForm.reference_rate??'').trim(),referenceRate=referenceText===''?null:Number(referenceText)
  const exchangeGainLoss=referenceRate===null?null:Number((toAmount-(fromAmount*referenceRate)).toFixed(2))
  const payload={org_id:orgId,branch_id:branchId,saraf_id:selected,transaction_date:exchangeForm.transaction_date,from_currency:exchangeForm.from_currency,from_amount:fromAmount,to_currency:exchangeForm.to_currency,to_amount:toAmount,exchange_rate:Number(exchangeRate.toFixed(6)),reference_rate:referenceRate,exchange_gain_loss:exchangeGainLoss,reference_no:exchangeForm.reference_no.trim()||null,transfer_number:exchangeForm.transfer_number.trim()||null,description:exchangeForm.description.trim()||null}
  const {error}=await supabase.from('saraf_exchanges').insert(payload)
  if(error)setError(error.message)
  else{setExchangeForm(blankExchange());setShowExchangeForm(false);setNotice('تبادله اسعار ثبت شد.');await load()}
  setSaving(false)
 }
 function formExchangeInvalid(){const referenceText=String(exchangeForm.reference_rate??'').trim();const reference=Number(referenceText);return !(Number(exchangeForm.from_amount)>0&&Number.isFinite(Number(exchangeForm.from_amount))&&Number(exchangeForm.to_amount)>0&&Number.isFinite(Number(exchangeForm.to_amount))&&exchangeForm.from_currency!==exchangeForm.to_currency&&(referenceText===''||(Number.isFinite(reference)&&reference>0)))}
 async function removeExchange(id){
  if(!window.confirm('این تبادله اسعار حذف شود؟'))return
  const {error}=await supabase.from('saraf_exchanges').delete().eq('id',id)
  if(error)setError(error.message);else{setNotice('تبادله حذف شد.');await load()}
 }
 async function removeTransaction(id){
  if(!window.confirm('این معامله صراف حذف شود؟'))return
  const {error}=await supabase.from('saraf_transactions').delete().eq('id',id)
  if(error)setError(error.message);else{setNotice('معامله حذف شد.');await load()}
 }
 function printVoucher(x){
  const w=window.open('','_blank');if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
  const kind=x.transaction_type==='receipt'?'رسید دریافت از صراف':'رسید برداشت و تحویل به صراف'
  const balance=balances[selected]||{AFN:0,USD:0}
  w.document.write('<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>'+kind+'</title><style>body{font-family:Tahoma,Arial;padding:28px;color:#172033;max-width:700px;margin:auto}.head{text-align:center;border-bottom:2px solid #243b63;padding-bottom:15px}h2{color:#243b63}.row{display:flex;justify-content:space-between;border-bottom:1px solid #e2e8f0;padding:12px 4px}.total{font-size:20px;font-weight:bold;background:#f1f5f9;padding:16px;margin-top:16px}.foot{text-align:center;color:#64748b;margin-top:35px}@media print{button{display:none}}</style><div class="head"><h2>DAWA HISAB PRO</h2><h3>'+kind+'</h3></div><div class="row"><span>نام صراف</span><b>'+safe(account?.name||'')+'</b></div><div class="row"><span>تاریخ</span><b>'+safe(x.transaction_date)+'</b></div><div class="row"><span>شماره رسید</span><b>'+safe(x.reference_no||'—')+'</b></div><div class="row"><span>شماره حواله</span><b>'+safe(x.transfer_number||'—')+'</b></div><div class="row"><span>توضیحات</span><b>'+safe(x.description||'—')+'</b></div><div class="total">مبلغ: '+fmt(x.amount,x.currency)+'</div><div class="row"><span>باقی‌داری فعلی نزد صراف</span><b>'+fmt(balance[x.currency]||0,x.currency)+'</b></div><div class="foot">امضا و مهر</div><script>window.onload=function(){window.print()}<\\/script></html>')
  w.document.close()
 }
 function printExchangeVoucher(x){
  const w=window.open('','_blank');if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
  const gain=x.exchange_gain_loss===null||x.exchange_gain_loss===undefined?'ثبت نشده':fmt(x.exchange_gain_loss,x.to_currency)
  w.document.write('<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>رسید تبادله اسعار</title><style>body{font-family:Tahoma,Arial;padding:28px;color:#172033;max-width:700px;margin:auto}.head{text-align:center;border-bottom:2px solid #243b63;padding-bottom:15px}.row{display:flex;justify-content:space-between;border-bottom:1px solid #e2e8f0;padding:12px 4px}.total{font-size:18px;font-weight:bold;background:#f1f5f9;padding:16px;margin-top:16px}.foot{text-align:center;color:#64748b;margin-top:35px}</style><div class="head"><h2>DAWA HISAB PRO</h2><h3>رسید تبادله اسعار</h3></div><div class="row"><span>نام صراف</span><b>'+safe(account?.name||'')+'</b></div><div class="row"><span>تاریخ</span><b>'+safe(x.transaction_date)+'</b></div><div class="row"><span>شماره رسید / حواله</span><b>'+safe(x.reference_no||'—')+' / '+safe(x.transfer_number||'—')+'</b></div><div class="row"><span>ارز و مبلغ داده‌شده</span><b>'+fmt(x.from_amount,x.from_currency)+'</b></div><div class="row"><span>ارز و مبلغ دریافت‌شده</span><b>'+fmt(x.to_amount,x.to_currency)+'</b></div><div class="row"><span>نرخ واقعی</span><b>'+(x.exchange_rate?Number(x.exchange_rate).toFixed(4):'ثبت نشده')+'</b></div><div class="row"><span>نرخ مرجع</span><b>'+(x.reference_rate?Number(x.reference_rate).toFixed(4):'ثبت نشده')+'</b></div><div class="total">سود / زیان تبادله: '+gain+'</div><div class="foot">امضا و مهر</div><script>window.onload=function(){window.print()}<\/script></html>');w.document.close()
 }
 function printLedger(){
  const w=window.open('','_blank');if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
  const ledgerRows=[...visible.map(x=>({date:x.transaction_date,kind:x.transaction_type==='receipt'?'رسید از صراف':'برداشت به صراف',reference_no:x.reference_no,transfer_number:x.transfer_number,description:x.description,amount:fmt(x.amount,x.currency)})),...exchanges.filter(x=>x.saraf_id===selected).map(x=>({date:x.transaction_date,kind:'تبادله اسعار ('+x.from_currency+' به '+x.to_currency+')',reference_no:x.reference_no,transfer_number:x.transfer_number,description:(x.description||'')+' | نرخ '+(x.exchange_rate?Number(x.exchange_rate).toFixed(4):'ثبت نشده')+(x.reference_rate?' | سود/زیان '+fmt(x.exchange_gain_loss,x.to_currency):''),amount:fmt(x.from_amount,x.from_currency)+' ← '+fmt(x.to_amount,x.to_currency)}))].sort((a,b)=>a.date.localeCompare(b.date))
  const rows=ledgerRows.map((x,i)=>'<tr><td>'+(i+1)+'</td><td>'+safe(x.date)+'</td><td>'+safe(x.kind)+'</td><td>'+safe(x.reference_no||'—')+'</td><td>'+safe(x.transfer_number||'—')+'</td><td>'+safe(x.description||'—')+'</td><td>'+safe(x.amount)+'</td></tr>').join('')
  const balance=balances[selected]||{AFN:0,USD:0}
  w.document.write('<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>صورت‌حساب صراف</title><style>body{font-family:Tahoma,Arial;padding:24px;color:#172033}h2{text-align:center}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #cbd5e1;padding:9px;text-align:right}th{background:#e8eef7}.sum{margin:15px 0;padding:12px;background:#f8fafc}@media print{button{display:none}}</style><h2>صورت‌حساب صراف</h2><p>نام صراف: <b>'+safe(account?.name||'')+'</b>　 تاریخ چاپ: '+safe(today())+'</p><div class="sum">باقی‌داری نزد صراف: <b>'+fmt(balance.AFN,'AFN')+'</b>　 |　 <b>'+fmt(balance.USD,'USD')+'</b></div><table><thead><tr><th>شماره</th><th>تاریخ</th><th>نوع معامله</th><th>شماره رسید</th><th>شماره حواله</th><th>توضیحات</th><th>مبلغ</th></tr></thead><tbody>'+rows+'</tbody></table><script>window.onload=()=>window.print()<\/script></html>')
  w.document.close()
 }

 return <div className="stack">
  <style>{`.saraf-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.saraf-tools{display:flex;gap:8px;flex-wrap:wrap}.saraf-tools button,.saraf-actions button{border:1px solid #cbd5e1;background:white;color:#243b63;border-radius:9px;padding:9px 12px;display:inline-flex;align-items:center;gap:6px;cursor:pointer}.saraf-tools .primary{background:#243b63;color:white;border-color:#243b63}.saraf-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.saraf-card{border:1px solid #e2e8f0;border-radius:12px;padding:14px;background:white;min-width:0}.saraf-card small{display:block;color:#64748b;margin-bottom:7px}.saraf-card b{font-size:18px;overflow-wrap:anywhere}.saraf-form{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:12px}.saraf-form label{display:flex;flex-direction:column;gap:6px;font-size:13px;color:#475569}.saraf-form input,.saraf-form select,.saraf-form textarea,.saraf-search{border:1px solid #cbd5e1;border-radius:8px;padding:10px;background:white;color:#172033;min-width:0}.saraf-form .wide{grid-column:1/-1}.saraf-list{display:grid;gap:7px}.saraf-account{width:100%;text-align:right;border:1px solid #e2e8f0;background:white;padding:11px;border-radius:9px;cursor:pointer;color:#172033}.saraf-account.active{border-color:#355b91;background:#eff6ff}.saraf-account small{display:block;color:#64748b;margin-top:4px}.saraf-table{width:100%;border-collapse:collapse;min-width:720px}.saraf-table th,.saraf-table td{padding:10px;border-bottom:1px solid #e2e8f0;text-align:right;font-size:13px}.saraf-table th{background:#f8fafc;color:#475569}.saraf-positive{color:#15803d}.saraf-negative{color:#b45309}@media(max-width:760px){.saraf-grid{grid-template-columns:1fr}.saraf-form{grid-template-columns:1fr}.saraf-form .wide{grid-column:auto}.saraf-card b{font-size:16px}}`}</style>
  <div className="panel">
   <div className="saraf-head"><div><h3>حساب صراف</h3><p>ثبت رسید، برداشت و باقی‌داری هر صراف</p></div><div className="saraf-tools"><button onClick={load}><RefreshCw size={15}/> تازه‌سازی</button><button onClick={()=>setShowAccountForm(v=>!v)}><Plus size={16}/> صراف جدید</button></div></div>
   {error&&<div className="alert error">{error}</div>}{notice&&<div className="alert success">{notice}</div>}
   {showAccountForm&&<form className="saraf-form" onSubmit={addAccount}><label>نام صراف<input value={accountName} onChange={e=>setAccountName(e.target.value)} required placeholder="نام صراف"/></label><label>شماره تماس<input value={accountPhone} onChange={e=>setAccountPhone(e.target.value)} placeholder="شماره تماس"/></label><label>یادداشت<input value={accountNotes} onChange={e=>setAccountNotes(e.target.value)} placeholder="توضیحات"/></label><div className="wide saraf-tools"><button className="primary" disabled={saving}>{saving?'در حال ثبت...':'ثبت صراف'}</button><button type="button" onClick={()=>setShowAccountForm(false)}>لغو</button></div></form>}
  </div>
  <div className="panel">
   <div className="saraf-head"><h3>فهرست صراف‌ها</h3><input className="saraf-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="جستجوی صراف..."/></div>
   <div className="saraf-list" style={{marginTop:12}}>{filteredAccounts.map(a=><button key={a.id} className={'saraf-account '+(selected===a.id?'active':'')} onClick={()=>setSelected(a.id)}><b>{a.name}</b><small>{a.phone||'بدون شماره تماس'}　 |　 باقی AFN: {fmt(balances[a.id]?.AFN||0,'AFN')}　 USD: {fmt(balances[a.id]?.USD||0,'USD')}</small></button>)}{!filteredAccounts.length&&<p>صرافی ثبت نشده است؛ از گزینه «صراف جدید» استفاده کنید.</p>}</div>
  </div>
  {selected&&<><div className="panel">
   <div className="saraf-head"><div><h3>گردش حساب: {account?.name}</h3><p>باقی مثبت یعنی پول دواخانه نزد صراف است؛ باقی منفی یعنی صراف به دواخانه بدهکار است.</p></div><div className="saraf-tools"><button onClick={()=>{setForm({...blank(),transaction_type:'receipt'});setShowEntryForm(true)}}><ArrowDownLeft size={15}/> رسید از صراف</button><button onClick={()=>{setForm({...blank(),transaction_type:'withdrawal'});setShowEntryForm(true)}}><ArrowUpRight size={15}/> برداشت به صراف</button><button onClick={()=>{setExchangeForm(blankExchange());setShowExchangeForm(true)}}><ArrowLeftRight size={15}/> تبادله اسعار</button><button onClick={printLedger}><Printer size={15}/> چاپ</button></div></div>
   <div className="saraf-grid" style={{marginTop:14}}><div className="saraf-card"><small>دریافت از صراف در معاملات ثبت‌شده</small><b>{fmt(totals.AFN.received,'AFN')} / {fmt(totals.USD.received,'USD')}</b></div><div className="saraf-card"><small>برداشت و تحویل به صراف</small><b>{fmt(totals.AFN.paid,'AFN')} / {fmt(totals.USD.paid,'USD')}</b></div><div className="saraf-card"><small>باقی‌داری فعلی نزد صراف</small><b>{fmt(balances[selected]?.AFN||0,'AFN')} / {fmt(balances[selected]?.USD||0,'USD')}</b></div><div className="saraf-card"><small>سود / زیان ثبت‌شده تبادله اسعار</small><b>{fmt(exchangeResult.AFN,'AFN')} / {fmt(exchangeResult.USD,'USD')}</b></div></div>
   {showExchangeForm&&<form className="saraf-form" onSubmit={addExchange}>
    <label>تاریخ تبادله<input type="date" value={exchangeForm.transaction_date} onChange={e=>setExchangeForm({...exchangeForm,transaction_date:e.target.value})} required/></label>
    <label>ارزی که به صراف می‌دهیم<select value={exchangeForm.from_currency} onChange={e=>setExchangeForm({...exchangeForm,from_currency:e.target.value,to_currency:e.target.value==='AFN'?'USD':'AFN'})}><option value="USD">دالر</option><option value="AFN">افغانی</option></select></label>
    <label>مبلغ داده‌شده<input type="number" min="0.01" step="0.01" value={exchangeForm.from_amount} onChange={e=>setExchangeForm({...exchangeForm,from_amount:e.target.value})} required/></label>
    <label>ارزی که از صراف می‌گیریم<select value={exchangeForm.to_currency} onChange={e=>setExchangeForm({...exchangeForm,to_currency:e.target.value})}><option value="AFN">افغانی</option><option value="USD">دالر</option></select></label>
    <label>مبلغ دریافت‌شده<input type="number" min="0.01" step="0.01" value={exchangeForm.to_amount} onChange={e=>setExchangeForm({...exchangeForm,to_amount:e.target.value})} required/></label>
    <label>نرخ واقعی تبادله (خودکار)<input readOnly value={Number(exchangeForm.from_amount)>0&&Number(exchangeForm.to_amount)>0?(Number(exchangeForm.to_amount)/Number(exchangeForm.from_amount)).toFixed(4):''}/></label>
    <label>نرخ مرجع (مقدار ارز دریافتی در برابر ۱ واحد ارز داده‌شده)<input type="number" min="0.000001" step="0.000001" value={exchangeForm.reference_rate} onChange={e=>setExchangeForm({...exchangeForm,reference_rate:e.target.value})} placeholder="برای محاسبه سود/زیان"/></label>
    <label>شماره رسید<input value={exchangeForm.reference_no} onChange={e=>setExchangeForm({...exchangeForm,reference_no:e.target.value})}/></label><label>شماره حواله<input value={exchangeForm.transfer_number} onChange={e=>setExchangeForm({...exchangeForm,transfer_number:e.target.value})}/></label>
    <label className="wide">توضیحات<input value={exchangeForm.description} onChange={e=>setExchangeForm({...exchangeForm,description:e.target.value})}/></label>
    <div className="wide saraf-tools"><button className="primary" disabled={saving||formExchangeInvalid()}>{saving?'در حال ثبت...':'ثبت تبادله'}</button><button type="button" onClick={()=>setShowExchangeForm(false)}>لغو</button></div>
   </form>}
   {showEntryForm&&<form className="saraf-form" onSubmit={addTransaction}>
    <label>نوع معامله<select value={form.transaction_type} onChange={e=>setForm({...form,transaction_type:e.target.value})}><option value="receipt">رسید از صراف (پول دریافت شد)</option><option value="withdrawal">برداشت به صراف (پول تحویل شد)</option></select></label>
    <label>تاریخ<input type="date" value={form.transaction_date} onChange={e=>setForm({...form,transaction_date:e.target.value})} required/></label>
    <label>مبلغ<input type="number" min="0.01" step="0.01" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} required placeholder="مبلغ"/></label>
    <label>ارز<select value={form.currency} onChange={e=>setForm({...form,currency:e.target.value})}><option value="AFN">افغانی</option><option value="USD">دالر</option></select></label>
    <label>شماره رسید<input value={form.reference_no} onChange={e=>setForm({...form,reference_no:e.target.value})} placeholder="شماره رسید"/></label>
    <label>شماره حواله<input value={form.transfer_number} onChange={e=>setForm({...form,transfer_number:e.target.value})} placeholder="شماره حواله"/></label>
    <label className="wide">توضیحات<input value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="توضیحات معامله"/></label>
    <div className="wide saraf-tools"><button className="primary" disabled={saving}>{saving?'در حال ثبت...':'ثبت معامله'}</button><button type="button" onClick={()=>setShowEntryForm(false)}>لغو</button></div>
   </form>}
  </div>
  <div className="panel"><div className="saraf-head"><h3>رسیدها، برداشت‌ها و تبادله‌ها</h3><span>{visibleLedger.length} معامله</span></div><div style={{overflowX:"auto",marginTop:10}}><table className="saraf-table"><thead><tr><th>تاریخ</th><th>نوع</th><th>شماره رسید</th><th>شماره حواله</th><th>توضیحات</th><th>مبلغ</th><th>عملیات</th></tr></thead><tbody>{visibleLedger.map(x=>x.entry_kind==="transaction"?<tr key={x.id}><td>{x.transaction_date}</td><td>{x.transaction_type==="receipt"?"رسید از صراف":"برداشت به صراف"}</td><td>{x.reference_no||"—"}</td><td>{x.transfer_number||"—"}</td><td>{x.description||"—"}</td><td className={x.transaction_type==="receipt"?"saraf-positive":"saraf-negative"}>{fmt(x.amount,x.currency)}</td><td><button className="icon-btn" title="چاپ رسید" onClick={()=>printVoucher(x)}><Printer size={15}/></button><button className="icon-btn" title="حذف معامله" onClick={()=>removeTransaction(x.id)}><Trash2 size={15}/></button></td></tr>:<tr key={x.id}><td>{x.transaction_date}</td><td>تبادله اسعار</td><td>{x.reference_no||"—"}</td><td>{x.transfer_number||"—"}</td><td>{x.description||"—"} | نرخ: {Number(x.exchange_rate||0).toFixed(4)}{x.reference_rate?" | سود/زیان: "+fmt(x.exchange_gain_loss,x.to_currency):" | نرخ مرجع ثبت نشده"}</td><td>{fmt(x.from_amount,x.from_currency)} ← {fmt(x.to_amount,x.to_currency)}</td><td><button className="icon-btn" title="چاپ رسید تبادله" onClick={()=>printExchangeVoucher(x)}><Printer size={15}/></button><button className="icon-btn" title="حذف تبادله" onClick={()=>removeExchange(x.id)}><Trash2 size={15}/></button></td></tr>)}{!visibleLedger.length&&<tr><td colSpan="7">برای این صراف هنوز معامله‌ای ثبت نشده است.</td></tr>}</tbody></table></div></div></>}
  {busy&&<p>در حال بارگذاری...</p>}
 </div>
}
