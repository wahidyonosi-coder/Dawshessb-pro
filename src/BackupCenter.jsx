import { useState } from 'react'
import { supabase } from './supabase'
import { Download, ShieldCheck, Database, RefreshCw } from 'lucide-react'
const TABLES=[['org_members','org'],['branches','org'],['warehouses','org'],['products','org'],['categories','org'],['parties','org'],['party_opening_balances','org'],['purchases','org'],['purchase_items','purchase'],['sales','org'],['sale_items','sale'],['customer_payments','org'],['supplier_payments','org'],['customer_payment_allocations','org'],['supplier_payment_allocations','org'],['expenses','org'],['cashbox_entries','org'],['purchase_returns','org'],['purchase_return_items','purchaseReturn'],['sales_returns','org'],['sales_return_items','salesReturn'],['return_payments','org'],['product_batches','org'],['stock_movements','org'],['stock_allocations','org'],['quarantine_stock','org'],['saraf_accounts','org'],['saraf_transactions','org'],['saraf_exchanges','org'],['warehouse_transfers','org'],['warehouse_transfer_items','transfer'],['order_requests','org'],['order_request_items','order'],['document_number_counters','org'],['chart_of_accounts','org'],['journal_entries','org'],['journal_entry_lines','journal']]
const PARENTS={purchase:['purchases','purchase_id'],sale:['sales','sale_id'],purchaseReturn:['purchase_returns','return_id'],salesReturn:['sales_returns','return_id'],transfer:['warehouse_transfers','transfer_id'],order:['order_requests','order_id'],journal:['journal_entries','journal_entry_id']}
const safeName=v=>String(v||'DawaHisab').replace(/[^a-zA-Z0-9-_]+/g,'_')
export default function BackupCenter({orgId,branchId,orgName}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[lastBackup,setLastBackup]=useState(''),[validation,setValidation]=useState(''),[checking,setChecking]=useState(false),[restorePayload,setRestorePayload]=useState(null),[restoring,setRestoring]=useState(false)
 async function checkBackupFile(file){
  setValidation('');setRestorePayload(null);if(!file)return
  setChecking(true)
  try{
   if(file.size>18*1024*1024)throw new Error('حجم فایل بیش از حد مجاز بازیابی (۱۸ مگابایت) است.')
   const payload=JSON.parse(await file.text())
   if(payload?.format!=='DawaHisabProBackup'||payload?.version!==1||!payload?.organization?.id||!payload?.branch_id||!payload?.tables||typeof payload.tables!=='object')throw new Error('ساختار فایل با بک‌آپ DawaHisab Pro سازگار نیست.')
   const required=['organizations','branch_members',...TABLES.map(([name])=>name)]
   const missing=required.filter(name=>!Array.isArray(payload.tables[name]))
   if(missing.length)throw new Error('فایل بک‌آپ کامل نیست؛ جدول‌های ضروری موجود نیست: '+missing.join('، '))
   const invalid=Object.entries(payload.tables).filter(([name,rows])=>!Array.isArray(rows))
   if(invalid.length)throw new Error('ساختار جدول‌ها ناقص است: '+invalid.map(x=>x[0]).join('، '))
   if(!(payload.tables.organizations||[]).some(row=>row.id===payload.organization.id))throw new Error('اطلاعات سازمان در فایل بک‌آپ موجود نیست.')
   if(!(payload.tables.branches||[]).some(row=>row.id===payload.branch_id&&row.org_id===payload.organization.id))throw new Error('شعبهٔ ثبت‌شده در فایل با سازمان آن مطابقت ندارد.')
   const branchScoped=new Set(['branch_members','customer_payment_allocations','customer_payments','document_number_counters','expenses','cashbox_entries','journal_entries','order_requests','party_opening_balances','product_batches','purchase_returns','purchases','quarantine_stock','return_payments','sales','sales_returns','saraf_accounts','saraf_exchanges','saraf_transactions','stock_allocations','stock_movements','supplier_payment_allocations','supplier_payments','warehouse_transfers'])
   for(const [table,rows] of Object.entries(payload.tables)){
    for(const row of rows){
     if(row.org_id&&row.org_id!==payload.organization.id)throw new Error('ردیف متعلق به سازمان دیگری در جدول '+table+' پیدا شد.')
     if(branchScoped.has(table)&&row.branch_id&&row.branch_id!==payload.branch_id)throw new Error('ردیف متعلق به شعبهٔ دیگری در جدول '+table+' پیدا شد.')
    }
   }
   const actual=Object.fromEntries(Object.entries(payload.tables).map(([name,rows])=>[name,rows.length]))
   if(payload.counts&&Object.entries(actual).some(([name,count])=>Number(payload.counts[name])!==count))throw new Error('تعداد ردیف‌های ثبت‌شده با محتوای فایل مطابقت ندارد.')
   setRestorePayload(payload)
   setValidation('فایل سالم و قابل شناسایی است؛ '+Object.values(actual).reduce((a,b)=>a+b,0)+' ردیف در '+Object.keys(actual).length+' جدول. سازمان: '+(payload.organization.name||payload.organization.id)+'؛ تاریخ: '+(payload.created_at||'نامشخص')+'. فقط بررسی شد و هیچ اطلاعاتی بازیابی یا تغییر نکرد.')
  }catch(e){setValidation('بررسی ناموفق: '+(e?.message||'فایل معتبر نیست.'))}finally{setChecking(false)}
 }
 async function restoreBackup(){
  if(!restorePayload||restoring)return
  if(restorePayload.organization?.id!==orgId||restorePayload.branch_id!==branchId){
   setValidation('این بک‌آپ مربوط به سازمان یا شعبهٔ انتخاب‌شده نیست؛ ابتدا همان سازمان و شعبه را انتخاب کنید.')
   return
  }
  const total=Object.values(restorePayload.tables||{}).reduce((n,rows)=>n+(Array.isArray(rows)?rows.length:0),0)
  if(!window.confirm('بازیابی '+total+' ردیف آغاز شود؟ فقط ردیف‌های موجودنبودۀ دارای شناسه اضافه می‌شوند؛ اطلاعات فعلی حذف یا بازنویسی نمی‌شود. این کار پس از آغاز قابل برگشت خودکار نیست.'))return
  setRestoring(true);setValidation('')
  try{
   const {data,error}=await supabase.rpc('restore_dawahisab_backup',{p_payload:restorePayload})
   if(error)throw error
   setValidation('بازیابی انجام شد: '+Number(data?.inserted_rows||0)+' ردیف تازه اضافه شد. ردیف‌های تکراری بدون تغییر باقی ماندند. برای اطمینان، گزارش‌ها و موجودی را بررسی کنید.')
  }catch(e){setValidation('بازیابی انجام نشد: '+(e?.message||'خطای نامشخص'))}finally{setRestoring(false)}
 }
 async function makeBackup(){
  if(!orgId||!branchId||busy)return
  setBusy(true);setError('');setMessage('')
  try{
   const result={}
   const fetchRows=async(table,filter)=>{let rows=[];for(let start=0;;start+=1000){let q=supabase.from(table).select('*').range(start,start+999);if(filter)q=filter(q);const {data,error}=await q;if(error)throw new Error(table+': '+error.message);rows=rows.concat(data||[]);if(!data||data.length<1000)break}return rows}
   result.organizations=await fetchRows('organizations',q=>q.eq('id',orgId))
   result.branch_members=await fetchRows('branch_members',q=>q.eq('branch_id',branchId))
   await Promise.all(TABLES.filter(([,s])=>s==='org').map(async([table])=>{result[table]=await fetchRows(table,q=>q.eq('org_id',orgId))}))
   const ids={purchases:(result.purchases||[]).map(x=>x.id),sales:(result.sales||[]).map(x=>x.id),purchase_returns:(result.purchase_returns||[]).map(x=>x.id),sales_returns:(result.sales_returns||[]).map(x=>x.id),warehouse_transfers:(result.warehouse_transfers||[]).map(x=>x.id),order_requests:(result.order_requests||[]).map(x=>x.id),journal_entries:(result.journal_entries||[]).map(x=>x.id)}
   for(const [table,scope] of TABLES.filter(([,s])=>s!=='org')){const [parent,column]=PARENTS[scope],parentIds=ids[parent]||[];result[table]=parentIds.length?await fetchRows(table,q=>q.in(column,parentIds)):[]}
   const branchTables=['customer_payment_allocations','customer_payments','document_number_counters','expenses','cashbox_entries','journal_entries','order_requests','party_opening_balances','product_batches','purchase_returns','purchases','quarantine_stock','return_payments','sales','sales_returns','saraf_accounts','saraf_exchanges','saraf_transactions','stock_allocations','stock_movements','supplier_payment_allocations','supplier_payments','warehouse_transfers']
   for(const table of branchTables)result[table]=(result[table]||[]).filter(row=>row.branch_id===branchId)
   const allowed={purchases:new Set(result.purchases.map(x=>x.id)),sales:new Set(result.sales.map(x=>x.id)),purchase_returns:new Set(result.purchase_returns.map(x=>x.id)),sales_returns:new Set(result.sales_returns.map(x=>x.id)),warehouse_transfers:new Set(result.warehouse_transfers.map(x=>x.id)),order_requests:new Set(result.order_requests.map(x=>x.id)),journal_entries:new Set(result.journal_entries.map(x=>x.id))}
   for(const [table,scope] of TABLES.filter(([,s])=>s!=='org')){const [parent,column]=PARENTS[scope];result[table]=(result[table]||[]).filter(row=>allowed[parent]?.has(row[column]))}
   const payload={format:'DawaHisabProBackup',version:1,created_at:new Date().toISOString(),organization:{id:orgId,name:orgName||''},branch_id:branchId,scope:'organization masters + selected branch transactions',tables:result,counts:Object.fromEntries(Object.entries(result).map(([k,v])=>[k,v.length]))}
   const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a')
   a.href=url;a.download='DawaHisab-Backup-'+safeName(orgName)+'-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url)
   setLastBackup(new Date().toLocaleString());setMessage('نسخهٔ پشتیبان دانلود شد؛ '+Object.values(result).reduce((n,x)=>n+x.length,0)+' ردیف از '+Object.keys(result).length+' جدول.')
  }catch(e){setError(e?.message||'تهیه نسخه پشتیبان انجام نشد.')}finally{setBusy(false)}
 }
 return <div className="stack"><div className="panel"><div className="panel-head"><div><h3><Database size={18} style={{verticalAlign:'middle',marginLeft:7}}/> پشتیبان‌گیری معلومات</h3><p>نسخهٔ پشتیبان سازمان و معاملات شعبهٔ انتخاب‌شده</p></div><span className="status active-status">فعال</span></div><div className="pl-note" style={{marginTop:0}}>شامل اجناس، مشتریان و فروشندگان، گدام و موجودی، خرید و فروش، پرداخت‌ها، برگشتی‌ها، مصارف، صندوق، صراف، انتقال گدام و اسناد حسابداری.</div><div className="head-actions" style={{marginTop:16}}><button className="primary" onClick={makeBackup} disabled={busy||!orgId||!branchId}>{busy?<RefreshCw size={16}/>:<Download size={16}/>} {busy?'در حال تهیه بک‌آپ...':'تهیه و دانلود بک‌آپ'}</button></div>{message&&<div className="alert success" style={{marginTop:12}}><ShieldCheck size={17}/>{message}</div>}{error&&<div className="alert error" style={{marginTop:12}}>{error}</div>}{lastBackup&&<p className="muted">آخرین بک‌آپ در این نشست: {lastBackup}</p>}</div><div className="panel"><h3>بررسی و بازیابی فایل بک‌آپ</h3><p>ابتدا فایل JSON را بررسی کنید. پس از تأیید سلامت و تطبیق سازمان و شعبه، امکان بازیابی امن فعال می‌شود.</p><input type="file" accept=".json,application/json" disabled={checking||restoring} onChange={e=>checkBackupFile(e.target.files?.[0])}/>{checking&&<p className="muted">در حال بررسی فایل...</p>}{validation&&<div className={validation.startsWith("بررسی ناموفق")||validation.startsWith("بازیابی انجام نشد")||validation.startsWith("این بک‌آپ")?"alert error":"alert success"} style={{marginTop:12}}>{validation}</div>}{restorePayload&&<button className="primary" style={{marginTop:12}} disabled={restoring||checking||restorePayload.organization?.id!==orgId||restorePayload.branch_id!==branchId} onClick={restoreBackup}>{restoring?"در حال بازیابی...":"بازیابی امن همین فایل"}</button>}{restorePayload&&(restorePayload.organization?.id!==orgId||restorePayload.branch_id!==branchId)&&<p className="muted">برای بازیابی، سازمان و شعبهٔ فایل باید انتخاب شده باشد.</p>}</div><div className="panel"><h3>نکات مهم</h3><ul style={{lineHeight:2,paddingRight:22}}><li>فایل را در موبایل و یک محل امن دیگر نگهداری کنید.</li><li>فایل شامل معلومات مالی محرمانه است؛ آن را به افراد غیرمجاز ندهید.</li><li>بک‌آپ خودکار پایگاه داده هر روز ساعت ۰۶:۳۰ صبح به وقت افغانستان ثبت می‌شود و نسخه‌های قدیمی‌تر از ۳۰ روز پاک می‌شوند. این نسخه‌ها فعلاً داخل همان پایگاه داده نگهداری می‌شوند و در صورت از دست رفتن کامل پروژه، جای بک‌آپ مستقل را نمی‌گیرند.</li><li>برای نگهداری مستقل، از گزینهٔ «تهیه و دانلود بک‌آپ» فایل JSON بگیرید و در موبایل یا فضای امن جداگانه ذخیره کنید. فایل‌های بزرگ‌تر از ۱۸ مگابایت در این نسخه قابل بازیابی نیستند.</li><li>این عملیات فقط معلومات را می‌خواند و هیچ معامله‌ای را تغییر یا حذف نمی‌کند.</li></ul></div></div>
}