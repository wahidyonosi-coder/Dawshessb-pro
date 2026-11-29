import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { Printer, RefreshCw, Eye, MessageCircle } from 'lucide-react'

const today = () => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0') }
const money = n => new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))
const escapeHtml = v => String(v??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))

export default function PurchaseForecast({orgId,branchId,warehouseId,products=[],stock=[],parties=[],onCreatePurchase}) {
 const [days,setDays]=useState(30),[rows,setRows]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const [asOf]=useState(today),[selected,setSelected]=useState({}),[orderQty,setOrderQty]=useState({}),[recipientId,setRecipientId]=useState(''),[recipientPhone,setRecipientPhone]=useState(''),[formFilter,setFormFilter]=useState(''),[companyFilter,setCompanyFilter]=useState('')
 useEffect(()=>{load()},[orgId,branchId,warehouseId,days,products,stock])
 async function load(){
  if(!orgId||!branchId)return
  setBusy(true);setError('')
  const end=today(),startDate=new Date(end+'T00:00:00');startDate.setDate(startDate.getDate()-days)
  const start=startDate.getFullYear()+'-'+String(startDate.getMonth()+1).padStart(2,'0')+'-'+String(startDate.getDate()).padStart(2,'0')
  const {data:sales,error:salesError}=await supabase.from('sales').select('id,sale_date').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').gte('sale_date',start).lte('sale_date',end)
  if(salesError){setError('بارگذاری فروشات انجام نشد: '+salesError.message);setBusy(false);return}
  const ids=(sales||[]).map(x=>x.id)
  let items=[]
  if(ids.length){
   const result=await supabase.from('sale_items').select('product_id,quantity,sale_id').in('sale_id',ids)
   if(result.error){setError('بارگذاری اقلام فروش انجام نشد: '+result.error.message);setBusy(false);return}
   items=result.data||[]
  }
  const soldByProduct=new Map()
  for(const item of items)soldByProduct.set(item.product_id,(soldByProduct.get(item.product_id)||0)+Number(item.quantity||0))
  const stockByProduct=new Map((stock||[]).map(x=>[x.product_id,Number(x.quantity||0)]))
  const result=products.map(p=>{
   const sold=soldByProduct.get(p.id)||0, current=stockByProduct.get(p.id)||0, avg=sold/days
   const cover=avg>0?current/avg:null
   const target=avg*30
   return {id:p.id,name:p.name,unit:p.main_unit||'واحد',form:p.dosage_form||'نامشخص',company:p.manufacturer||'نامشخص',sold,current,avg,cover,target,reorder:Math.max(0,Math.ceil(target-current)),min:Number(p.min_stock||0)}
  }).sort((a,b)=>b.reorder-a.reorder||((a.cover??9999)-(b.cover??9999)))
  setRows(result);setBusy(false)
 }
 const filteredRows=rows.filter(r=>(!formFilter||r.form===formFilter)&&(!companyFilter||r.company===companyFilter))
 const formOptions=[...new Set(products.map(p=>p.dosage_form).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fa'))
 const companyOptions=[...new Set(products.map(p=>p.manufacturer).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fa'))
 function printReport(){
  const body=filteredRows.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+escapeHtml(r.name)+'</td><td>'+money(r.sold)+' '+escapeHtml(r.unit)+'</td><td>'+money(r.current)+' '+escapeHtml(r.unit)+'</td><td>'+(r.avg?money(r.cover)+' روز':'—')+'</td><td>'+money(r.reorder)+' '+escapeHtml(r.unit)+'</td></tr>').join('')
  const w=window.open('','_blank');if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
  w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>پیشنهاد خرید</title><style>@page{size:A4 landscape;margin:12mm}body{font-family:Tahoma,Arial;color:#172033}h2{color:#243b63}table{width:100%;border-collapse:collapse;margin-top:18px}th{background:#243b63;color:#fff}th,td{padding:9px;border:1px solid #d8dee9;text-align:right}</style></head><body><h2>سفارش خرید بر اساس مصرف قبلی</h2><p>شعبه: '+escapeHtml(branchId)+' | دوره بررسی: '+days+' روز | تاریخ گزارش: '+asOf+'</p><table><thead><tr><th>شماره</th><th>اسم جنس</th><th>فروش دوره</th><th>موجودی فعلی</th><th>پوشش موجودی</th><th>پیشنهاد خرید برای ۳۰ روز</th></tr></thead><tbody>'+body+'</tbody></table><p>این گزارش تخمینی است و بر اساس فروش ثبت‌شده در دوره انتخابی محاسبه شده است.</p><script>window.onload=function(){window.print()}<\/script></body></html>')
  w.document.close()
 }

 const selectableRows=filteredRows
 // Keep selections across filters so the WhatsApp order includes every checked item.
 const selectedRows=rows.filter(r=>selected[r.id])
 const quantityFor=r=>orderQty[r.id]!==undefined?Number(orderQty[r.id]):r.reorder
 const allSelected=selectableRows.length>0&&selectableRows.every(r=>!!selected[r.id])
 function toggleAll(checked){setSelected(old=>{const next={...old};for(const row of selectableRows)next[row.id]=checked;return next})}
 function sendWhatsApp(){
  if(!selectedRows.length){alert('لطفاً حداقل یک جنس را انتخاب کنید.');return}
  const contact=parties.find(p=>p.id===recipientId)
  const rawPhone=(recipientPhone||contact?.phone||'').trim()
  let phone=rawPhone.replace(/[^0-9]/g,'')
  if(phone.startsWith('0093'))phone=phone.slice(2)
  else if(phone.startsWith('0'))phone='93'+phone.slice(1)
  else if(phone.startsWith('7'))phone='93'+phone
  if(!/^93[0-9]{9}$/.test(phone)){alert('شماره واتساپ افغانستان را درست وارد کنید؛ مانند 0701234567 یا 93701234567.');return}
  const lines=selectedRows.map((r,i)=>`${i+1}. ${r.name} — مقدار سفارش: ${money(quantityFor(r))} ${r.unit}`)
  const message=['سلام، فهرست سفارش پیشنهادی اجناس:',...lines,'','لطفاً موجودی و قیمت را اطلاع دهید.'].join('\n')
  // Navigate directly so Android browsers can hand off to WhatsApp without blocking a popup.
  window.location.href=`https://wa.me/${phone}?text=${encodeURIComponent(message)}`
 }
 function showSelected(){
  if(!selectedRows.length)return
  const body=selectedRows.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+escapeHtml(r.name)+'</td><td>'+money(quantityFor(r))+' '+escapeHtml(r.unit)+'</td></tr>').join('')
  const w=window.open('','_blank')
  if(!w){alert('اجازه بازشدن پنجره نمایش را بدهید.');return}
  w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>اجناس انتخاب‌شده</title><style>body{font-family:Tahoma,Arial;padding:24px;color:#172033}h2{margin-bottom:8px}table{width:100%;border-collapse:collapse;margin-top:18px}th{background:#243b63;color:white}th,td{padding:10px;border:1px solid #d8dee9;text-align:right}</style></head><body><h2>فهرست اجناس انتخاب‌شده</h2><p>تعداد اجناس: '+selectedRows.length+'</p><table><thead><tr><th>شماره</th><th>اسم جنس</th><th>مقدار پیشنهادی</th></tr></thead><tbody>'+body+'</tbody></table></body></html>')
  w.document.close()
 }
 const urgent=rows.filter(r=>r.avg>0&&r.cover!==null&&r.cover<7).length
 return (
  <div className="stack">
   <div className="panel">
    <div className="panel-head">
     <div>
      <h3>سفارش خرید بر اساس مصرف قبلی</h3>
      <p>پیشنهاد مقدار خرید بر اساس فروش ثبت‌شده و موجودی فعلی گدام</p>
     </div>
     <div className="head-actions">
      <button className="outline" onClick={load} disabled={busy}><RefreshCw size={15}/> تازه‌سازی</button>
      <button className="primary" onClick={printReport} disabled={!rows.length}><Printer size={15}/> نمایش / چاپ A4</button>
     </div>
    </div>
    <div className="cash-filters">
     <label>دوره محاسبه
      <select value={days} onChange={e=>setDays(Number(e.target.value))}>
       <option value="30">۳۰ روز اخیر</option>
       <option value="60">۶۰ روز اخیر</option>
       <option value="90">۹۰ روز اخیر</option>
      </select>
     </label>
     <label>نوعیت جنس
      <select value={formFilter} onChange={e=>setFormFilter(e.target.value)}>
       <option value="">تمام نوعیت‌ها</option>
       {formOptions.map(x=><option key={x} value={x}>{x}</option>)}
      </select>
     </label>
     <label>کمپنی
      <select value={companyFilter} onChange={e=>setCompanyFilter(e.target.value)}>
       <option value="">تمام کمپنی‌ها</option>
       {companyOptions.map(x=><option key={x} value={x}>{x}</option>)}
      </select>
     </label>
     <div className="cash-note">مقدار پیشنهادی، فروش متوسط روزانه را برای ۳۰ روز آینده برآورد می‌کند و موجودی فعلی از آن کم می‌شود.</div>
    </div>
    {error&&<div className="alert error">{error}</div>}
    <div className="cash-cards">
     <div className="cash-card"><span>اجناس نیازمند بررسی</span><strong>{rows.length}</strong></div>
     <div className="cash-card"><span>اجناس با پوشش کمتر از ۷ روز</span><strong>{urgent}</strong></div>
     <div className="cash-card"><span>دوره محاسبه</span><strong>{days} روز</strong></div>
    </div>
    <div className="table-wrap">
     <table>
      <thead><tr>
       <th><label className="inline-select"><input type="checkbox" aria-label="انتخاب همزمان همه اجناس پیشنهادی" checked={allSelected} disabled={!selectableRows.length} onChange={e=>toggleAll(e.target.checked)}/> همه</label></th>
       <th>شماره</th><th>اسم جنس</th><th>فروش در دوره</th><th>موجودی فعلی</th><th>پوشش موجودی</th><th>مقدار سفارش</th>
      </tr></thead>
      <tbody>
       {filteredRows.map((r,i)=><tr key={r.id}>
        <td><input type="checkbox" aria-label={'انتخاب '+r.name} checked={!!selected[r.id]} onChange={e=>setSelected(old=>({...old,[r.id]:e.target.checked}))}/></td>
        <td>{i+1}</td><td><b>{r.name}</b></td><td>{money(r.sold)} {r.unit}</td><td>{money(r.current)} {r.unit}</td><td>{r.avg?money(r.cover)+' روز':'بدون فروش'}</td><td><input type="number" min="0" step="0.01" aria-label={'مقدار سفارش '+r.name} value={orderQty[r.id]??r.reorder} onChange={e=>setOrderQty(old=>({...old,[r.id]:e.target.value}))} style={{width:100}}/> <span>{r.unit}</span></td>
       </tr>)}
       {!filteredRows.length&&<tr><td colSpan="7">{busy?'در حال محاسبه...':'برای این دوره فروش ثبت‌شده یا جنس کم‌موجودی پیدا نشد.'}</td></tr>}
      </tbody>
     </table>
    </div>
    <div className="forecast-share">
     <div className="forecast-recipient">
      <label>ارسال سفارش به
       <select value={recipientId} onChange={e=>{setRecipientId(e.target.value);const p=parties.find(x=>x.id===e.target.value);setRecipientPhone(p?.phone||'')}}>
        <option value="">انتخاب فروشنده یا مشتری</option>
        {parties.filter(p=>['supplier','customer','both'].includes(p.party_type)).map(p=><option key={p.id} value={p.id}>{p.name} — {p.party_type==='supplier'?'فروشنده':p.party_type==='customer'?'مشتری':'فروشنده و مشتری'}</option>)}
       </select>
      </label>
      <label>شماره واتساپ
       <input type="tel" dir="ltr" value={recipientPhone} onChange={e=>setRecipientPhone(e.target.value)} placeholder="مثلاً 07XXXXXXXX" />
      </label>
     </div>
     <div className="head-actions">
      <button className="outline" onClick={showSelected}><Eye size={15}/> نمایش {selectedRows.length} جنس انتخاب‌شده</button>
      <button className="primary" onClick={sendWhatsApp}><MessageCircle size={15}/> ارسال انتخاب‌شده‌ها با واتساپ</button>
     </div>
    </div>
    <div className="cash-note">توجه: این پیشنهاد، ابزار کمکی برای برنامه‌ریزی است؛ خرید خودکار انجام نمی‌دهد. محاسبه بر اساس تعداد ثبت‌شده در اقلام فروش است و برگشتی‌ها، زمان تأمین فروشنده و تغییرات فصلی را فعلاً در نظر نمی‌گیرد. موجودی مربوط به گدام انتخاب‌شده است.</div>
   </div>
  </div>
 )
}
