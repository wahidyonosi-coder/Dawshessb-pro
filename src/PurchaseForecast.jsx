import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { Printer, RefreshCw, MessageCircle, Eye } from 'lucide-react'

const today = () => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0') }
const money = n => new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))
const escapeHtml = v => String(v??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))

export default function PurchaseForecast({orgId,branchId,warehouseId,products=[],stock=[],parties=[],onCreatePurchase}) {
 const [days,setDays]=useState(30),[rows,setRows]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const [asOf]=useState(today),[supplierId,setSupplierId]=useState(''),[customerId,setCustomerId]=useState(''),[selectedCustomerIds,setSelectedCustomerIds]=useState([]),[selected,setSelected]=useState({}),[sendLinks,setSendLinks]=useState([]),[sendMessage,setSendMessage]=useState('')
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
   return {id:p.id,name:p.name,unit:p.main_unit||'واحد',sold,current,avg,cover,target,reorder:Math.max(0,Math.ceil(target-current)),min:Number(p.min_stock||0)}
  }).filter(x=>x.sold>0||x.current<=x.min)
   .sort((a,b)=>b.reorder-a.reorder||((a.cover??9999)-(b.cover??9999)))
  setRows(result);setBusy(false)
 }
 function printReport(){
  const body=rows.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+escapeHtml(r.name)+'</td><td>'+money(r.sold)+' '+escapeHtml(r.unit)+'</td><td>'+money(r.current)+' '+escapeHtml(r.unit)+'</td><td>'+(r.avg?money(r.cover)+' روز':'—')+'</td><td>'+money(r.reorder)+' '+escapeHtml(r.unit)+'</td></tr>').join('')
  const w=window.open('','_blank');if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
  w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>پیشنهاد خرید</title><style>@page{size:A4 landscape;margin:12mm}body{font-family:Tahoma,Arial;color:#172033}h2{color:#243b63}table{width:100%;border-collapse:collapse;margin-top:18px}th{background:#243b63;color:#fff}th,td{padding:9px;border:1px solid #d8dee9;text-align:right}</style></head><body><h2>سفارش خرید بر اساس مصرف قبلی</h2><p>شعبه: '+escapeHtml(branchId)+' | دوره بررسی: '+days+' روز | تاریخ گزارش: '+asOf+'</p><table><thead><tr><th>شماره</th><th>اسم جنس</th><th>فروش دوره</th><th>موجودی فعلی</th><th>پوشش موجودی</th><th>پیشنهاد خرید برای ۳۰ روز</th></tr></thead><tbody>'+body+'</tbody></table><p>این گزارش تخمینی است و بر اساس فروش ثبت‌شده در دوره انتخابی محاسبه شده است.</p><script>window.onload=function(){window.print()}<\/script></body></html>')
  w.document.close()
 }

 const selectableRows=rows.filter(r=>r.reorder>0)
 const selectedRows=selectableRows.filter(r=>selected[r.id])
 const allSelected=selectableRows.length>0&&selectedRows.length===selectableRows.length
 function toggleAll(checked){setSelected(old=>{const next={...old};for(const row of selectableRows)next[row.id]=checked;return next})}
 function showSelected(){
  if(!selectedRows.length)return
  const body=selectedRows.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+escapeHtml(r.name)+'</td><td>'+money(r.reorder)+' '+escapeHtml(r.unit)+'</td></tr>').join('')
  const w=window.open('','_blank')
  if(!w){alert('اجازه بازشدن پنجره نمایش را بدهید.');return}
  w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>اجناس انتخاب‌شده</title><style>body{font-family:Tahoma,Arial;padding:24px;color:#172033}h2{margin-bottom:8px}table{width:100%;border-collapse:collapse;margin-top:18px}th{background:#243b63;color:white}th,td{padding:10px;border:1px solid #d8dee9;text-align:right}</style></head><body><h2>فهرست اجناس انتخاب‌شده</h2><p>تعداد اجناس: '+selectedRows.length+'</p><table><thead><tr><th>شماره</th><th>اسم جنس</th><th>مقدار پیشنهادی</th></tr></thead><tbody>'+body+'</tbody></table></body></html>')
  w.document.close()
 }
 const customerParties=parties.filter(p=>['customer','both'].includes(p.party_type))
 function toggleAllCustomers(checked){setSelectedCustomerIds(checked?customerParties.map(p=>p.id):[])}
 function sendWhatsApp(type){
  const isPurchase=type==='purchase'
  if(!selectedRows.length){setSendMessage('ابتدا حداقل یک جنس را انتخاب کنید.');setSendLinks([]);return}
  const targets=isPurchase?[parties.find(p=>p.id===supplierId)].filter(Boolean)
    :(selectedCustomerIds.length?customerParties.filter(p=>selectedCustomerIds.includes(p.id)):[parties.find(p=>p.id===customerId)].filter(Boolean))
  if(!targets.length){setSendMessage(isPurchase?'ابتدا شرکت تأمین‌کننده را انتخاب کنید.':'ابتدا یک مشتری یا چند مشتری را انتخاب کنید.');setSendLinks([]);return}
  const links=[],invalid=[]
  for(const party of targets){
   let phone=String(party.phone||'').replace(/\\D/g,'')
   if(phone.startsWith('0'))phone='93'+phone.slice(1)
   else if(phone.length===9)phone='93'+phone
   if(phone.length<10){invalid.push(party.name);continue}
   const lines=[isPurchase?'سلام، لطفاً سفارش خرید اجناس زیر را بررسی کنید:':'سلام، سفارش اجناس درخواستی شما به شرح زیر است:',(isPurchase?'فروشنده: ':'خریدار: ')+party.name,'شعبه: '+(branchId||''),...selectedRows.map((r,i)=>(i+1)+'. '+r.name+' — مقدار: '+money(r.reorder)+' '+r.unit),'تعداد اجناس: '+selectedRows.length]
   links.push({id:party.id,name:party.name,url:'https://wa.me/'+phone+'?text='+encodeURIComponent(lines.join('\\n'))})
  }
  setSendLinks(links)
  setSendMessage((links.length?'برای '+links.length+' مخاطب لینک آماده شد؛ روی «بازکردن واتساپ» بزنید تا پیام آماده شود. ':'')+(invalid.length?'شماره تماس معتبر برای این مخاطبان ثبت نشده: '+invalid.join('، '):''))
 }
 const urgent=rows.filter(r=>r.avg>0&&r.cover!==null&&r.cover<7).length
 return <div className="stack"><div className="panel"><div className="panel-head"><div><h3>سفارش خرید بر اساس مصرف قبلی</h3><p>پیشنهاد مقدار خرید بر اساس فروش ثبت‌شده و موجودی فعلی گدام</p></div><div className="head-actions"><button className="outline" onClick={load} disabled={busy}><RefreshCw size={15}/> تازه‌سازی</button><button className="primary" onClick={printReport} disabled={!rows.length}><Printer size={15}/> نمایش / چاپ A4</button></div></div><div className="cash-filters"><label>شرکت تأمین‌کننده (از شرکت‌های ثبت‌شده)<select value={supplierId} onChange={e=>setSupplierId(e.target.value)}><option value="">انتخاب شرکت تأمین‌کننده</option>{parties.filter(p=>['supplier','both'].includes(p.party_type)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>ارسال به یک مشتری<select value={customerId} onChange={e=>setCustomerId(e.target.value)}><option value="">انتخاب یک مشتری</option>{customerParties.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>دوره محاسبه<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value="30">۳۰ روز اخیر</option><option value="60">۶۰ روز اخیر</option><option value="90">۹۰ روز اخیر</option></select></label><div className="cash-note">مقدار پیشنهادی، فروش متوسط روزانه را برای ۳۰ روز آینده برآورد می‌کند و موجودی فعلی از آن کم می‌شود.</div></div>{error&&<div className="alert error">{error}</div>}<div className="cash-cards"><div className="cash-card"><span>اجناس نیازمند بررسی</span><strong>{rows.length}</strong></div><div className="cash-card"><span>اجناس با پوشش کمتر از ۷ روز</span><strong>{urgent}</strong></div><div className="cash-card"><span>دوره محاسبه</span><strong>{days} روز</strong></div></div><div className="table-wrap"><table><thead><tr><th><label className="inline-select"><input type="checkbox" aria-label="انتخاب همزمان همه اجناس پیشنهادی" checked={allSelected} disabled={!selectableRows.length} onChange={e=>toggleAll(e.target.checked)}/> همه</label></th><th>شماره</th><th>اسم جنس</th><th>فروش در دوره</th><th>موجودی فعلی</th><th>پوشش موجودی</th><th>پیشنهاد خرید ۳۰ روز</th></tr></thead><tbody>{rows.map((r,i)=><tr key={r.id}><td><input type="checkbox" aria-label={'انتخاب '+r.name} checked={!!selected[r.id]} disabled={r.reorder<=0} onChange={e=>setSelected(old=>({...old,[r.id]:e.target.checked}))}/></td><td>{i+1}</td><td><b>{r.name}</b></td><td>{money(r.sold)} {r.unit}</td><td>{money(r.current)} {r.unit}</td><td>{r.avg?money(r.cover)+' روز':'بدون فروش'}</td><td><b>{money(r.reorder)} {r.unit}</b></td></tr>)}{!rows.length&&<tr><td colSpan="7">{busy?'در حال محاسبه...':'برای این دوره فروش ثبت‌شده یا جنس کم‌موجودی پیدا نشد.'}</td></tr>}</tbody></table></div><div className="head-actions"><button className="outline" disabled={!selectedRows.length} onClick={showSelected}><Eye size={15}/> نمایش {selectedRows.length} جنس انتخاب‌شده</button><button className="outline" disabled={!selectedRows.length} onClick={()=>sendWhatsApp('purchase')}><MessageCircle size={15}/> ارسال سفارش خرید به فروشنده</button><button className="primary" disabled={!selectedRows.length||(!customerId&&!selectedCustomerIds.length)} onClick={()=>sendWhatsApp('sale')}><MessageCircle size={15}/> ارسال به مشتری انتخاب‌شده</button></div>{sendMessage&&<div className="alert" role="status" style={{marginTop:12}}>{sendMessage}</div>}{sendLinks.length>0&&<div className="cash-note" style={{marginTop:10}}><b>پیام‌های آماده واتساپ</b><p>برای جلوگیری از مسدودشدن پنجره‌ها در موبایل، هر پیام را جداگانه باز کنید.</p><div className="head-actions">{sendLinks.map(link=><a key={link.id} className="primary" href={link.url} target="_blank" rel="noopener noreferrer" style={{display:'inline-flex',alignItems:'center',gap:6,padding:'9px 12px',borderRadius:8,textDecoration:'none',color:'#fff'}}><MessageCircle size={15}/> بازکردن واتساپ — {escapeHtml(link.name)}</a>)}</div></div>}<section className="cash-note" style={{marginTop:14}}><div style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',alignItems:'center'}}><b>انتخاب چند مشتری برای ارسال گروهی</b><label className="inline-select"><input type="checkbox" checked={customerParties.length>0&&selectedCustomerIds.length===customerParties.length} disabled={!customerParties.length} onChange={e=>toggleAllCustomers(e.target.checked)}/> انتخاب همه مشتریان</label></div><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:8,marginTop:10}}>{customerParties.map(p=><label key={p.id} className="inline-select"><input type="checkbox" checked={selectedCustomerIds.includes(p.id)} onChange={e=>setSelectedCustomerIds(old=>e.target.checked?[...old,p.id]:old.filter(id=>id!==p.id))}/>{p.name}</label>)}{!customerParties.length&&<span>مشتری ثبت‌شده پیدا نشد.</span>}</div><div style={{marginTop:10,display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}><span>مشتریان انتخاب‌شده: {selectedCustomerIds.length}</span><button type="button" className="primary" disabled={!selectedRows.length||!selectedCustomerIds.length} onClick={()=>sendWhatsApp('sale')}><MessageCircle size={15}/> ارسال سفارش جداگانه به {selectedCustomerIds.length} مشتری</button></div><small>برای ارسال به یک نفر، فهرست «ارسال به یک مشتری» را انتخاب کنید؛ برای ارسال به چند نفر، مشتریان را در این بخش علامت بزنید. برای هر مشتری پیام جداگانه واتساپ باز می‌شود.</small></section><div className="cash-note">توجه: این پیشنهاد، ابزار کمکی برای برنامه‌ریزی است؛ خرید خودکار انجام نمی‌دهد. محاسبه بر اساس تعداد ثبت‌شده در اقلام فروش است و برگشتی‌ها، زمان تأمین فروشنده و تغییرات فصلی را فعلاً در نظر نمی‌گیرد. موجودی مربوط به گدام انتخاب‌شده است.</div></div></div>
}
