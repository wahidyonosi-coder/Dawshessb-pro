import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { Printer, RefreshCw, Search, ArrowDownLeft, ArrowUpRight } from 'lucide-react'

const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
const firstDay=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-01'}
const fmt=(n,c='AFN')=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))+' '+c
const safe=v=>String(v??'').replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]))
const dateOf=v=>String(v||'').slice(0,10)

export default function HawalaReport({orgId,branchId}) {
 const [from,setFrom]=useState(firstDay()),[to,setTo]=useState(today())
 const [kind,setKind]=useState('all'),[search,setSearch]=useState('')
 const [rows,setRows]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const load=useCallback(async()=>{
  if(!orgId||!branchId)return
  if(from>to){setError('تاریخ آغاز نمی‌تواند بعد از تاریخ ختم باشد.');return}
  setBusy(true);setError('')
  const [sales,purchases,parties]=await Promise.all([
   supabase.from('sales').select('id,invoice_no,sale_date,paid,currency,payment_method,transfer_number,customer_id').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').eq('payment_method','hawala').not('transfer_number','is',null).gte('sale_date',from).lte('sale_date',to).order('sale_date',{ascending:false}),
   supabase.from('purchases').select('id,invoice_no,purchase_date,paid,currency,payment_method,transfer_number,supplier_id').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').eq('payment_method','hawala').not('transfer_number','is',null).gte('purchase_date',from).lte('purchase_date',to).order('purchase_date',{ascending:false}),
   supabase.from('parties').select('id,name').eq('org_id',orgId)
  ])
  const failed=[sales,purchases,parties].find(x=>x.error)
  if(failed){setError('بارگذاری گزارش حواله‌ها انجام نشد: '+failed.error.message);setBusy(false);return}
  const partyMap=Object.fromEntries((parties.data||[]).map(p=>[p.id,p.name]))
  const combined=[
   ...(sales.data||[]).map(x=>({id:'s-'+x.id,kind:'in',date:dateOf(x.sale_date),invoice:x.invoice_no||'—',party:partyMap[x.customer_id]||'مشتری نقدی / نامشخص',number:x.transfer_number,amount:Number(x.paid||0),currency:x.currency||'AFN',label:'حواله دریافتی از مشتری'})),
   ...(purchases.data||[]).map(x=>({id:'p-'+x.id,kind:'out',date:dateOf(x.purchase_date),invoice:x.invoice_no||'—',party:partyMap[x.supplier_id]||'فروشنده نامشخص',number:x.transfer_number,amount:Number(x.paid||0),currency:x.currency||'AFN',label:'حواله پرداختی به فروشنده'}))
  ].filter(x=>x.number&&x.number.trim()).sort((a,b)=>b.date.localeCompare(a.date))
  setRows(combined);setBusy(false)
 },[orgId,branchId,from,to])
 useEffect(()=>{load()},[load])
 const visible=useMemo(()=>rows.filter(x=>(kind==='all'||x.kind===kind)&&(!search||[x.number,x.invoice,x.party].some(v=>String(v||'').toLowerCase().includes(search.toLowerCase())))),[rows,kind,search])
 const totals=useMemo(()=>({in:visible.filter(x=>x.kind==='in').reduce((n,x)=>n+x.amount,0),out:visible.filter(x=>x.kind==='out').reduce((n,x)=>n+x.amount,0)}),[visible])
 function printReport(){
  const html='<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش حواله‌ها</title><style>body{font-family:Tahoma,Arial,sans-serif;padding:22px;color:#172033}h2{text-align:center}p{color:#475569}table{width:100%;border-collapse:collapse;margin-top:18px}th,td{border:1px solid #cbd5e1;padding:8px;text-align:right}th{background:#eef2f7}.sum{margin-top:18px;font-weight:bold;display:flex;gap:28px}</style></head><body><h2>گزارش حواله‌های خرید و فروش</h2><p>از تاریخ '+safe(from)+' تا '+safe(to)+' | تعداد: '+visible.length+'</p><table><thead><tr><th>تاریخ</th><th>نوع</th><th>شماره حواله</th><th>شماره بل</th><th>مشتری / فروشنده</th><th>مبلغ</th></tr></thead><tbody>'+visible.map(x=>'<tr><td>'+safe(x.date)+'</td><td>'+safe(x.label)+'</td><td>'+safe(x.number)+'</td><td>'+safe(x.invoice)+'</td><td>'+safe(x.party)+'</td><td>'+safe(fmt(x.amount,x.currency))+'</td></tr>').join('')+'</tbody></table><div class="sum"><span>دریافت حواله: '+safe(fmt(totals.in))+'</span><span>پرداخت حواله: '+safe(fmt(totals.out))+'</span></div><script>window.onload=function(){window.print()}<\\/script></body></html>'
  const w=window.open('','_blank');if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}w.document.write(html);w.document.close()
 }
 return <div className="panel">
  <div className="panel-head"><div><h3>گزارش حواله‌های خرید و فروش</h3><p>فهرست حواله‌های ثبت‌شده با شماره حواله</p></div><div className="head-actions"><button className="outline" onClick={load} disabled={busy}><RefreshCw size={15}/> تازه‌سازی</button><button className="primary" onClick={printReport} disabled={!visible.length}><Printer size={15}/> چاپ گزارش</button></div></div>
  <div className="form-grid three">
   <label className="field"><span>از تاریخ</span><input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
   <label className="field"><span>تا تاریخ</span><input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
   <label className="field"><span>نوع حواله</span><select value={kind} onChange={e=>setKind(e.target.value)}><option value="all">همه حواله‌ها</option><option value="in">حواله دریافتی</option><option value="out">حواله پرداختی</option></select></label>
  </div>
  <label className="field" style={{marginTop:12}}><span>جستجو بر اساس شماره حواله، بل یا نام طرف حساب</span><div style={{display:'flex',alignItems:'center',gap:8}}><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="شماره حواله یا نام مشتری / فروشنده"/></div></label>
  <div className="stats-grid" style={{margin:'16px 0'}}><div className="stat-card"><span>مجموع حواله دریافتی</span><strong>{fmt(totals.in)}</strong></div><div className="stat-card"><span>مجموع حواله پرداختی</span><strong>{fmt(totals.out)}</strong></div><div className="stat-card"><span>تعداد حواله‌ها</span><strong>{visible.length}</strong></div></div>
  {error&&<div className="alert error">{error}</div>}{busy&&<p>در حال بارگذاری...</p>}
  <div className="table-wrap"><table><thead><tr><th>تاریخ</th><th>نوع</th><th>شماره حواله</th><th>شماره بل</th><th>مشتری / فروشنده</th><th>مبلغ</th></tr></thead><tbody>{visible.map(x=><tr key={x.id}><td>{x.date}</td><td><span className={'status '+(x.kind==='in'?'active-status':'low-status')}>{x.kind==='in'?<><ArrowDownLeft size={13}/> دریافتی</>:<><ArrowUpRight size={13}/> پرداختی</>}</span></td><td><b>{x.number}</b></td><td>{x.invoice}</td><td>{x.party}</td><td>{fmt(x.amount,x.currency)}</td></tr>)}</tbody></table>{!busy&&!visible.length&&<div className="empty-state">در این بازه حواله‌ای ثبت نشده است.</div>}</div>
 </div>
}
