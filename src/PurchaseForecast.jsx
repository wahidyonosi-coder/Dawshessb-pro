import { useMemo, useState } from 'react'
import { Printer, MessageCircle, Eye, Plus, Trash2, FileText } from 'lucide-react'

const money = n => new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))
const today = () => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0') }
const esc = v => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))

export default function PurchaseForecast({orgId,branchId,warehouseId,products=[],stock=[],parties=[]}) {
 const [mode,setMode]=useState('company')
 const [recipientId,setRecipientId]=useState('')
 const [phone,setPhone]=useState('')
 const [date,setDate]=useState(today())
 const [note,setNote]=useState('')
 const [lines,setLines]=useState([{product_id:'',quantity:'1',price:'0'}])
 const [error,setError]=useState('')\n const [pdfBusy,setPdfBusy]=useState(false)
 const [search,setSearch]=useState('')
 const recipients=useMemo(()=>parties.filter(p=>mode==='company'?['supplier','both'].includes(p.party_type):['customer','both'].includes(p.party_type)),[parties,mode])
 const selectedRecipient=recipients.find(p=>p.id===recipientId)
 const validLines=lines.filter(x=>x.product_id&&Number(x.quantity)>0&&Number(x.price)>=0)
 const total=validLines.reduce((s,x)=>s+Number(x.quantity)*Number(x.price),0)
 const rows=lines.map((line,index)=>({...line,index,product:products.find(p=>p.id===line.product_id)}))
 function changeMode(next){setMode(next);setRecipientId('');setPhone('');setLines([{product_id:'',quantity:'1',price:'0'}]);setError('')}
 function updateLine(index,key,value){
  setLines(old=>old.map((x,i)=>i===index?{...x,[key]:value}:x))
 }
 function chooseProduct(index,id){
  const p=products.find(x=>x.id===id)
  setLines(old=>old.map((x,i)=>i===index?{...x,product_id:id,price:String(mode==='company'?(p?.purchase_price??0):(p?.sale_price??0))}:x))
 }
 function normalizedPhone(){
  let p=(phone||selectedRecipient?.phone||'').replace(/[^0-9]/g,'')
  if(p.startsWith('0093'))p=p.slice(2)
  else if(p.startsWith('0'))p='93'+p.slice(1)
  else if(p.startsWith('7'))p='93'+p
  return p
 }
 function documentHtml(){
  const title=mode==='company'?'سفارش خرید از شرکت / فروشنده':'فهرست اجناس ارسالی به مشتری'
  const partyLabel=mode==='company'?'فروشنده / شرکت':'مشتری'
  const body=validLines.map((x,i)=>{const p=products.find(z=>z.id===x.product_id);return '<tr><td>'+(i+1)+'</td><td>'+esc(p?.name||'')+'</td><td>'+esc(p?.main_unit||'')+'</td><td>'+money(x.quantity)+'</td><td>'+money(x.price)+'</td><td>'+money(Number(x.quantity)*Number(x.price))+'</td></tr>'}).join('')
  return '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>'+title+'</title><style>@page{size:A4 portrait;margin:16mm}*{box-sizing:border-box}body{font-family:Tahoma,Arial,sans-serif;color:#172033;margin:0;font-size:12px}.sheet{min-height:265mm;position:relative}.head{border-bottom:3px solid #243b63;padding:0 0 16px;margin-bottom:22px}.brand{font-size:11px;color:#64748b}.title{font-size:22px;font-weight:bold;margin:12px 0;color:#172b4d}.meta{display:grid;grid-template-columns:1fr 1fr;gap:10px;background:#f3f6fb;padding:13px;border:1px solid #dbe3ef;border-radius:6px}.meta div{padding:3px}.meta b{color:#334155}.note{margin-top:14px;white-space:pre-wrap}table{width:100%;border-collapse:collapse;margin-top:24px}th{background:#243b63;color:#fff}th,td{padding:11px 8px;border:1px solid #d8dee9;text-align:right}tbody tr:nth-child(even){background:#f8fafc}.total{width:250px;margin:22px auto 0 0;border:2px solid #243b63;padding:12px;font-weight:bold;display:flex;justify-content:space-between}.sign{display:flex;justify-content:space-between;margin-top:70px}.foot{position:absolute;bottom:0;right:0;left:0;border-top:1px solid #d8dee9;padding-top:9px;color:#64748b;font-size:10px}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body><main class="sheet"><header class="head"><div class="brand">DAWA HISAB PRO · حسابداری دواخانه</div><div class="title">'+title+'</div></header><section class="meta"><div><b>شماره سفارش:</b> '+esc('PO-'+date.replaceAll('-','')+'-'+String(Date.now()).slice(-4))+'</div><div><b>تاریخ:</b> '+esc(date)+'</div><div><b>'+partyLabel+':</b> '+esc(selectedRecipient?.name||'—')+'</div><div><b>شماره تماس:</b> '+esc(phone||selectedRecipient?.phone||'—')+'</div></section><table><thead><tr><th>شماره</th><th>اسم جنس</th><th>واحد</th><th>مقدار</th><th>'+(mode==='company'?'قیمت خرید':'قیمت فروش')+'</th><th>مبلغ</th></tr></thead><tbody>'+body+'</tbody></table><div class="total"><span>جمع مبلغ</span><span>'+money(total)+' AFN</span></div><div class="note"><b>توضیحات:</b> '+esc(note||'—')+'</div><div class="sign"><span>امضای سفارش‌دهنده: ........................</span><span>مهر و امضا: ........................</span></div><footer class="foot">این سند سفارش پیشنهادی است و به‌تنهایی خرید، فروش یا تغییر موجودی گدام را ثبت نمی‌کند.</footer></main><script>window.onload=function(){window.print()}<\/script></body></html>'
 }
 function validate(){
  if(!recipientId){setError(mode==='company'?'لطفاً فروشنده / شرکت را انتخاب کنید.':'لطفاً مشتری را انتخاب کنید.');return false}
  if(!validLines.length){setError('حداقل یک جنس با مقدار و قیمت معتبر اضافه کنید.');return false}
  if(lines.some(x=>x.product_id&&(!Number.isFinite(Number(x.quantity))||Number(x.quantity)<=0||!Number.isFinite(Number(x.price))||Number(x.price)<0))){setError('مقدار یا قیمت یکی از اجناس درست نیست.');return false}
  setError('');return true
 }
 function printA4(){
  if(!validate())return
  const w=window.open('','_blank')
  if(!w){setError('اجازه بازشدن پنجره چاپ را بدهید.');return}
  w.document.write(documentHtml());w.document.close()
 }
 async function sharePdfDirect(){
  if(!validate())return
  if(pdfBusy)return
  setPdfBusy(true)
  let holder
  try{
   const html2pdf=(await import('html2pdf.js')).default
   const parsed=new DOMParser().parseFromString(documentHtml(),'text/html')
   holder=document.createElement('div')
   holder.setAttribute('dir','rtl')
   holder.style.cssText='position:fixed;left:-12000px;top:0;width:794px;background:#fff;z-index:-1'
   const style=document.createElement('style')
   style.textContent=parsed.querySelector('style')?.textContent||''
   holder.appendChild(style)
   const sheet=parsed.querySelector('.sheet')
   if(!sheet)throw new Error('ساختار صفحه PDF آماده نشد.')
   holder.appendChild(sheet.cloneNode(true))
   document.body.appendChild(holder)
   const blob=await html2pdf().set({
    margin:0,
    image:{type:'jpeg',quality:0.98},
    html2canvas:{scale:2,useCORS:true,backgroundColor:'#ffffff',logging:false},
    jsPDF:{unit:'mm',format:'a4',orientation:'portrait'}
   }).from(holder).outputPdf('blob')
   const file=new File([blob],'DawaHisab-order-'+date+'.pdf',{type:'application/pdf'})
   if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){
    await navigator.share({files:[file],title:'سفارش اجناس',text:'سفارش PDF از برنامه DawaHisab Pro'})
   }else{
    const url=URL.createObjectURL(blob)
    const a=document.createElement('a')
    a.href=url;a.download=file.name;document.body.appendChild(a);a.click();a.remove()
    setError('مرورگر شما ارسال مستقیم فایل را پشتیبانی نمی‌کند؛ PDF دانلود شد. آن را در واتساپ ضمیمه کنید.')
    setTimeout(()=>URL.revokeObjectURL(url),60000)
   }
  }catch(e){
   if(e?.name!=='AbortError')setError('ساخت یا اشتراک PDF انجام نشد: '+(e?.message||'خطای نامشخص'))
  }finally{
   if(holder?.parentNode)holder.parentNode.removeChild(holder)
   setPdfBusy(false)
  }
 }
 function sendWhatsApp(){
  if(!validate())return
  const p=normalizedPhone()
  if(!/^93[0-9]{9}$/.test(p)){setError('شماره واتساپ افغانستان را درست وارد کنید؛ مانند 0701234567.');return}
  const list=validLines.map((x,i)=>{const product=products.find(z=>z.id===x.product_id);return (i+1)+'. '+product?.name+' — مقدار: '+money(x.quantity)+' '+(product?.main_unit||'')+' — قیمت واحد: '+money(x.price)+' — مبلغ: '+money(Number(x.quantity)*Number(x.price))})
  const msg=[mode==='company'?'سلام، سفارش خرید اجناس:':'سلام، فهرست اجناس پیشنهادی / ارسالی:', 'طرف حساب: '+(selectedRecipient?.name||''),'تاریخ: '+date,...list,'جمع مبلغ: '+money(total)+' AFN',note?'توضیحات: '+note:'','برای دریافت نسخه PDF، از گزینه «چاپ / ذخیره PDF A4» استفاده کرده و فایل ذخیره‌شده را در واتساپ ضمیمه کنید.'].filter(Boolean).join('\n')
  window.location.href='https://wa.me/'+p+'?text='+encodeURIComponent(msg)
 }
 function showPreview(){
  if(!validate())return
  const w=window.open('','_blank')
  if(!w){setError('اجازه بازشدن پنجره نمایش را بدهید.');return}
  w.document.write(documentHtml().replace('<script>window.onload=function(){window.print()}<\\/script>',''));w.document.close()
 }
 return <div className="stack">
  <div className="panel">
   <div className="panel-head"><div><h3>سفارش خرید و ارسال اجناس</h3><p>سفارش به فروشنده یا تهیه فهرست اجناس برای مشتری؛ بدون تغییر خودکار موجودی و حسابات</p></div></div>
   <div className="head-actions" style={{marginBottom:18}}>
    <button type="button" className={mode==='company'?'primary':'outline'} onClick={()=>changeMode('company')}>شرکت / فروشنده</button>
    <button type="button" className={mode==='customer'?'primary':'outline'} onClick={()=>changeMode('customer')}>مشتریان</button>
   </div>
   <div className="form-grid three">
    <label className="field"><span>{mode==='company'?'انتخاب فروشنده / شرکت':'انتخاب مشتری'}</span><select value={recipientId} onChange={e=>{setRecipientId(e.target.value);const p=recipients.find(x=>x.id===e.target.value);setPhone(p?.phone||'')}}><option value="">انتخاب کنید</option>{recipients.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label className="field"><span>شماره واتساپ</span><input type="tel" dir="ltr" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="07XXXXXXXX"/></label>
    <label className="field"><span>تاریخ سفارش</span><input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
   </div>
   <div className="lines-head"><h4>اقلام سفارش</h4><button type="button" className="outline small" onClick={()=>setLines(old=>[...old,{product_id:'',quantity:'1',price:'0'}])}><Plus size={15}/> افزودن جنس</button></div>
   <div className="table-wrap"><table><thead><tr><th>شماره</th><th>اسم جنس</th><th>مقدار</th><th>{mode==='company'?'قیمت خرید':'قیمت فروش'}</th><th>مبلغ</th><th>حذف</th></tr></thead><tbody>
    {rows.map((x,i)=><tr key={i}><td>{i+1}</td><td><select value={x.product_id} onChange={e=>chooseProduct(i,e.target.value)}><option value="">انتخاب جنس</option>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></td><td><input type="number" min="0.001" step="0.001" value={x.quantity} onChange={e=>updateLine(i,'quantity',e.target.value)} style={{width:95}}/></td><td><input type="number" min="0" step="0.01" value={x.price} onChange={e=>updateLine(i,'price',e.target.value)} style={{width:110}}/></td><td>{money(Number(x.quantity)*Number(x.price))}</td><td><button type="button" className="icon-btn" aria-label="حذف جنس" onClick={()=>setLines(old=>old.length>1?old.filter((_,j)=>j!==i):[{product_id:'',quantity:'1',price:'0'}])}><Trash2 size={16}/></button></td></tr>)}
   </tbody></table></div>
   <label className="field" style={{marginTop:14}}><span>توضیحات</span><input value={note} onChange={e=>setNote(e.target.value)} placeholder="توضیحات اختیاری"/></label>
   <div className="transaction-total"><span>جمع مبلغ</span><strong>{money(total)} AFN</strong></div>
   {error&&<div className="alert error">{error}</div>}
   <div className="head-actions" style={{marginTop:16,flexWrap:'wrap'}}>
    <button type="button" className="outline" onClick={showPreview}><Eye size={15}/> نمایش سفارش</button>
    <button type="button" className="outline" onClick={printA4}><Printer size={15}/> چاپ A4</button>
    <button type="button" className="outline" onClick={sharePdfDirect} disabled={pdfBusy}><FileText size={15}/> {pdfBusy?'در حال ساخت PDF...':'ارسال مستقیم PDF'}</button>
    <button type="button" className="primary" onClick={sendWhatsApp}><MessageCircle size={15}/> ارسال متن در واتساپ</button>
   </div>
   <div className="cash-note" style={{marginTop:14}}><FileText size={15}/> با «ارسال مستقیم PDF»، فایل سفارش ساخته می‌شود و پنجره اشتراک‌گذاری موبایل باز می‌گردد؛ واتساپ را انتخاب کنید تا PDF به‌صورت فایل ضمیمه شود. این مرحله نیاز به تأیید شما در گوشی دارد.</div>
  </div>
 </div>
}
