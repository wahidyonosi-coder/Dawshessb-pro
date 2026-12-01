import { useCallback, useEffect, useState, useRef } from 'react'
import { Wifi, WifiOff, RefreshCw, Download, ShieldCheck, Cloud, Smartphone, Info, FileClock, Trash2 } from 'lucide-react'
import { listOfflineDrafts, deleteOfflineDraft, updateOfflineDraftReview, addOfflineSyncEvent, listOfflineSyncEvents, restoreOfflineDraft } from './offlineStore'
import { supabase } from './supabase'

const money=(n,c='AFN')=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))+' '+c
const dateLabel=value=>{try{return new Date(value).toLocaleString('fa-AF')}catch{return value}}

export default function OfflineCenter({orgId,userId,branchId,warehouseId,onSynced}) {
  const [online,setOnline]=useState(typeof navigator==='undefined'?true:navigator.onLine)
  const [installEvent,setInstallEvent]=useState(null)
  const [installed,setInstalled]=useState(false)
  const [cacheInfo,setCacheInfo]=useState({count:0,names:[]})
  const [checking,setChecking]=useState(false)
  const [message,setMessage]=useState('')
  const [drafts,setDrafts]=useState([])
  const [history,setHistory]=useState([])
  const [draftBusy,setDraftBusy]=useState(false)
  const [reviewingId,setReviewingId]=useState('')
  const [syncingId,setSyncingId]=useState('')
  const [reviewingAll,setReviewingAll]=useState(false)
  const reconnectReviewRef=useRef(false)

  const readCacheInfo=useCallback(async()=>{
    if(!('caches' in window)){setCacheInfo({count:0,names:[]});return}
    try{
      const names=await caches.keys()
      let count=0
      for(const name of names){const cache=await caches.open(name);count+=(await cache.keys()).length}
      setCacheInfo({count,names})
    }catch{setCacheInfo({count:0,names:[]})}
  },[])

  const readDrafts=useCallback(async()=>{
    if(!orgId||!userId){setDrafts([]);return}
    let rows=[]
    try{
      rows=await listOfflineDrafts(orgId,userId)
      if(navigator.onLine){
        try{
          for(const draft of rows){
            const {error}=await supabase.rpc('save_offline_draft_backup',{p_payload:draft})
            if(error)throw error
          }
          const {data:backups,error:backupError}=await supabase.rpc('list_offline_draft_backups',{p_org_id:orgId})
          if(backupError)throw backupError
          let restored=0
          for(const backup of backups||[]){
            if(backup.payload?.org_id===orgId&&backup.payload?.user_id===userId&&backup.payload?.sync_key===backup.sync_key){
              if(await restoreOfflineDraft(backup.payload))restored++
            }
          }
          if(restored)setMessage(restored+' پیش‌نویس از فضای ابری بازیابی شد؛ برای ثبت نهایی باید جداگانه تأیید کنید.')
          rows=await listOfflineDrafts(orgId,userId)
        }catch(cloudError){
          setMessage('پیش‌نویس‌های همین دستگاه محفوظ‌اند؛ پشتیبان‌گیری یا بازیابی ابری کامل نشد: '+(cloudError.message||'خطای ارتباط'))
        }
      }
      setDrafts(rows)
      const [events,cloudResult]=await Promise.all([
        listOfflineSyncEvents(orgId,userId),
        supabase.rpc('list_offline_sync_history',{p_org_id:orgId,p_limit:40})
      ])
      const cloudEvents=(cloudResult.error?[]:(cloudResult.data||[])).map(r=>({
        id:'cloud-'+r.id,created_at:r.created_at,kind:r.document_type,action:'post',
        result:r.status==='completed'||r.status==='posted'?'success':'failed',
        message:(r.status==='completed'||r.status==='posted'?'ثبت‌شده در سرور · ':'وضعیت سرور: '+r.status+' · ')+(r.invoice_no?'شماره سند: '+r.invoice_no:'')
      }))
      setHistory([...events,...cloudEvents].sort((x,y)=>y.created_at.localeCompare(x.created_at)).slice(0,40))
    }catch(e){setDrafts(rows);setMessage(e.message||'خواندن پیش‌نویس‌های محلی ممکن نشد.')}
  },[orgId,userId])

  useEffect(()=>{
    const onOnline=async()=>{
      setOnline(true)
      if(reconnectReviewRef.current||!orgId||!userId)return
      reconnectReviewRef.current=true
      setMessage('اینترنت وصل شد؛ پیش‌نویس‌ها با فضای ابری همگام و سپس بررسی می‌شوند. هیچ بیلی بدون تأیید شما ثبت نخواهد شد.')
      try{
        await readDrafts()
        const rows=await listOfflineDrafts(orgId,userId)
        for(const row of rows){
          if(row.org_id===orgId&&row.user_id===userId)await reviewDraft(row)
        }
        setMessage('بررسی خودکار پیش‌نویس‌ها تمام شد. برای هر بیل آماده، ثبت نهایی را جداگانه تأیید کنید.')
      }catch(e){setMessage('بررسی خودکار کامل نشد: '+(e.message||'خطای ارتباط'))}
      finally{reconnectReviewRef.current=false}
    }
    const onOffline=()=>setOnline(false)
    const onInstall=e=>{e.preventDefault();setInstallEvent(e)}
    const onInstalled=()=>{setInstalled(true);setInstallEvent(null);setMessage('برنامه به صفحهٔ اصلی افزوده شد.')}
    window.addEventListener('online',onOnline)
    window.addEventListener('offline',onOffline)
    window.addEventListener('beforeinstallprompt',onInstall)
    window.addEventListener('appinstalled',onInstalled)
    readCacheInfo();readDrafts()
    if(window.matchMedia?.('(display-mode: standalone)').matches)setInstalled(true)
    return ()=>{
      window.removeEventListener('online',onOnline)
      window.removeEventListener('offline',onOffline)
      window.removeEventListener('beforeinstallprompt',onInstall)
      window.removeEventListener('appinstalled',onInstalled)
    }
  },[readCacheInfo,readDrafts])

  async function checkForUpdates(){
    setChecking(true);setMessage('')
    try{
      if(!('serviceWorker' in navigator))throw new Error('مرورگر از سرویس آفلاین پشتیبانی نمی‌کند.')
      const registration=await navigator.serviceWorker.getRegistration()
      if(registration)await registration.update()
      await readCacheInfo()
      setMessage(registration?'بررسی نسخهٔ تازه انجام شد. اگر نسخهٔ جدید موجود باشد، پس از بارگذاری دوباره فعال می‌شود.':'سرویس آفلاین هنوز در مرورگر فعال نشده است؛ صفحه را یک‌بار تازه کنید.')
    }catch(e){setMessage(e.message||'بررسی انجام نشد.')}
    finally{setChecking(false)}
  }

  async function installApp(){
    if(!installEvent)return
    await installEvent.prompt()
    const result=await installEvent.userChoice
    if(result?.outcome==='accepted'){setInstalled(true);setMessage('درخواست نصب پذیرفته شد.')}
    setInstallEvent(null)
  }

  async function reviewDraft(draft){
    if(!navigator.onLine){setMessage('برای بررسی سرور، ابتدا اینترنت را وصل کنید.');return}
    if(!orgId||!userId||draft.org_id!==orgId||draft.user_id!==userId){setMessage('این پیش‌نویس با حساب فعلی مطابقت ندارد.');return}
    setReviewingId(draft.id);setMessage('')
    const issues=[]
    try{
      const [branchResult,warehouseResult,productsResult]=await Promise.all([
        supabase.from('branches').select('id').eq('id',draft.branch_id).eq('org_id',orgId).eq('is_active',true).maybeSingle(),
        supabase.from('warehouses').select('id').eq('id',draft.warehouse_id).eq('org_id',orgId).eq('branch_id',draft.branch_id).eq('is_active',true).maybeSingle(),
        supabase.from('products').select('id,name,expiry_tracking,is_active').eq('org_id',orgId).in('id',draft.items.map(i=>i.product_id))
      ])
      if(branchResult.error)throw branchResult.error
      if(warehouseResult.error)throw warehouseResult.error
      if(productsResult.error)throw productsResult.error
      if(!branchResult.data)issues.push('شعبه انتخاب‌شده فعال نیست یا دسترسی ندارید.')
      if(!warehouseResult.data)issues.push('گدام انتخاب‌شده فعال نیست یا مربوط به این شعبه نیست.')
      const products=new Map((productsResult.data||[]).map(p=>[p.id,p]))
      for(const item of draft.items){
        const product=products.get(item.product_id)
        if(!product||product.is_active===false)issues.push('جنس «'+item.product_name+'» پیدا نشد یا غیرفعال است.')
        else if(draft.kind==='purchase'&&product.expiry_tracking!==false&&!item.expiry_date)issues.push('تاریخ انقضای «'+item.product_name+'» وارد نشده است.')
      }
      if(products.size!==new Set(draft.items.map(i=>i.product_id)).size)issues.push('برخی اجناس در سرور پیدا نشدند.')
      if(draft.party_id){
        const role=draft.kind==='purchase'?'supplier':'customer'
        const {data:party,error}=await supabase.from('parties').select('id,party_type,branch_id').eq('id',draft.party_id).eq('org_id',orgId).maybeSingle()
        if(error)throw error
        if(!party||party.party_type!==role||party.branch_id!==draft.branch_id)issues.push(draft.kind==='purchase'?'فروشنده انتخاب‌شده معتبر نیست.':'مشتری انتخاب‌شده معتبر نیست.')
      }else if(draft.payment_type!=='cash'){
        issues.push(draft.kind==='purchase'?'برای خرید نسیه یا قسمی فروشنده لازم است.':'برای فروش نسیه یا قسمی مشتری لازم است.')
      }
      if(draft.kind==='sale'&&products.size===new Set(draft.items.map(i=>i.product_id)).size){
        const ids=[...new Set(draft.items.map(i=>i.product_id))]
        const {data:stocks,error:stockError}=await supabase.from('batch_stock').select('product_id,current_quantity,expiry_date').eq('org_id',orgId).eq('branch_id',draft.branch_id).eq('warehouse_id',draft.warehouse_id).gt('current_quantity',0).in('product_id',ids)
        if(stockError)throw stockError
        const available={}
        const today=new Date().toISOString().slice(0,10)
        for(const row of stocks||[]){
          const product=products.get(row.product_id)
          const usable=product?.expiry_tracking===false||Boolean(row.expiry_date&&row.expiry_date>=today)
          if(usable)available[row.product_id]=(available[row.product_id]||0)+Number(row.current_quantity||0)
        }
        const requested={}
        for(const item of draft.items)requested[item.product_id]=(requested[item.product_id]||0)+Number(item.quantity||0)
        for(const id of ids)if((available[id]||0)+1e-9<requested[id])issues.push('موجودی «'+(products.get(id)?.name||'جنس')+'» کافی نیست؛ موجود: '+(available[id]||0)+'، درخواست: '+requested[id]+'.')
      }
      const review={ready:issues.length===0,issues,checked_at:new Date().toISOString(),note:'بررسی مقدماتی انجام شد؛ ثبت نهایی سرور همه چیز را دوباره به‌صورت اتمی کنترل می‌کند.'}
      await updateOfflineDraftReview(draft.id,orgId,userId,review)
      await addOfflineSyncEvent({org_id:orgId,user_id:userId,draft_id:draft.id,kind:draft.kind,action:'review',result:review.ready?'success':'needs_attention',message:review.ready?'بررسی سرور موفق بود.':issues.join('؛ ')})
      await readDrafts()
      setMessage(issues.length?'بررسی انجام شد؛ این پیش‌نویس نیاز به اصلاح دارد.':'بررسی مقدماتی موفق بود؛ اکنون می‌توانید ثبت نهایی امن را اجرا کنید.')
    }catch(e){try{await addOfflineSyncEvent({org_id:orgId,user_id:userId,draft_id:draft.id,kind:draft.kind,action:'review',result:'failed',message:e.message||'خطای نامشخص'})}catch{};await readDrafts();setMessage('بررسی سرور انجام نشد: '+(e.message||'خطای نامشخص'))}
    finally{setReviewingId('')}
  }

  async function reviewAllDrafts(){
    if(!navigator.onLine){setMessage('برای بررسی سرور، ابتدا اینترنت را وصل کنید.');return}
    if(reviewingAll)return
    setReviewingAll(true);setMessage('')
    try{
      const rows=await listOfflineDrafts(orgId,userId)
      if(!rows.length){setMessage('پیش‌نویسی برای بررسی موجود نیست.');return}
      for(const row of rows){
        if(row.org_id===orgId&&row.user_id===userId)await reviewDraft(row)
      }
      setMessage('بررسی همهٔ پیش‌نویس‌ها انجام شد. ثبت هر بیل همچنان به تأیید جداگانهٔ شما نیاز دارد.')
    }catch(e){setMessage('بررسی همه انجام نشد: '+(e.message||'خطای نامشخص'))}
    finally{setReviewingAll(false)}
  }

  async function syncDraft(draft){
    if(!online){setMessage('برای ثبت نهایی، اینترنت را وصل کنید.');return}
    if(!draft.review?.ready){setMessage('ابتدا بررسی سرور را با نتیجهٔ موفق انجام دهید.');return}
    if(!draft.sync_key){setMessage('شناسه یکتای این پیش‌نویس موجود نیست؛ آن را حذف نکنید و با پشتیبانی تماس بگیرید.');return}
    if(draft.org_id!==orgId||draft.user_id!==userId){setMessage('این پیش‌نویس با حساب فعلی مطابقت ندارد.');return}
    if(!window.confirm('این پیش‌نویس به بیل قطعی تبدیل شود؟ موجودی و صندوق مطابق روش پرداخت تغییر می‌کند.'))return
    setSyncingId(draft.id);setMessage('')
    let posted=null
    try{
      const {data,error}=await supabase.rpc('post_offline_document',{p_sync_key:draft.sync_key,p_payload:draft})
      if(error)throw error
      if(!data?.success||!data?.document_id)throw new Error('سرور نتیجهٔ قطعی ثبت را برنگرداند.')
      posted=data
    }catch(e){
      try{await addOfflineSyncEvent({org_id:orgId,user_id:userId,draft_id:draft.id,kind:draft.kind,action:'post',result:'failed',message:e.message||'خطای نامشخص'})}catch{};await readDrafts();setMessage('ثبت نهایی انجام نشد؛ پیش‌نویس در دستگاه محفوظ است. '+(e.message||'اگر ارتباط قطع شده، دوباره با همین پیش‌نویس تلاش کنید.'))
      setSyncingId('')
      return
    }
    try{
      await addOfflineSyncEvent({org_id:orgId,user_id:userId,draft_id:draft.id,kind:draft.kind,action:'post',result:posted.duplicate?'duplicate':'success',message:(posted.duplicate?'سند قبلاً ثبت شده بود؛ ثبت تکراری انجام نشد. ':'سند با موفقیت ثبت شد. ')+'شماره سند: '+posted.invoice_no,invoice_no:posted.invoice_no})
      await supabase.rpc('delete_offline_draft_backup',{p_sync_key:draft.sync_key})
      await deleteOfflineDraft(draft.id,orgId,userId)
      await readDrafts()
    }catch(e){
      setMessage('بیل در سرور ثبت شده است، اما حذف نسخهٔ محلی انجام نشد. دوباره «ثبت نهایی امن» را بزنید؛ شناسه یکتا مانع ثبت تکراری می‌شود. شماره سند: '+posted.invoice_no)
      setSyncingId('')
      return
    }
    setMessage((posted.duplicate?'این بیل قبلاً ثبت شده بود و تکراری ثبت نشد. ':'بیل با موفقیت ثبت شد. ')+'شماره سند: '+posted.invoice_no)
    if(onSynced){
      try{await onSynced()}catch{setMessage('بیل با موفقیت ثبت شد؛ برای تازه‌شدن گزارش‌ها صفحه را تازه کنید. شماره سند: '+posted.invoice_no)}
    }
    setSyncingId('')
  }

  async function removeDraft(id){
    if(!online){setMessage('برای حذف پیش‌نویس از همه دستگاه‌ها، اینترنت را وصل کنید.');return}
    if(!window.confirm('این پیش‌نویس از فضای ابری و همه دستگاه‌های این حساب حذف شود؟'))return
    setDraftBusy(true);setMessage('')
    try{const draft=drafts.find(x=>x.id===id);if(draft?.sync_key){const {error}=await supabase.rpc('delete_offline_draft_backup',{p_sync_key:draft.sync_key});if(error)throw error}await deleteOfflineDraft(id,orgId,userId);await readDrafts();setMessage('پیش‌نویس از فضای ابری و دستگاه حذف شد.')}
    catch(e){setMessage(e.message||'حذف پیش‌نویس انجام نشد.')}
    finally{setDraftBusy(false)}
  }

  return <div className="stack">
    <div className="panel">
      <div className="panel-head"><div><h3>وضعیت اتصال</h3><p>وضعیت اینترنت و دسترسی برنامه</p></div><span className={'status '+(online?'active-status':'low-status')}>{online?'متصل به اینترنت':'بدون اینترنت'}</span></div>
      <div className="form-grid two">
        <div className="stat-card"><div className="stat-icon">{online?<Wifi size={21}/>:<WifiOff size={21}/>}</div><div><small>شبکه</small><strong>{online?'آنلاین':'آفلاین'}</strong></div></div>
        <div className="stat-card"><div className="stat-icon"><Cloud size={21}/></div><div><small>همگام‌سازی</small><strong>ثبت نهایی با بررسی سرور و شناسه یکتا</strong></div></div>
      </div>
      <div className="alert info" style={{marginTop:14}}><Info size={17}/> {online?'پیش‌نویس‌ها در دستگاه ذخیره و پس از اتصال در فضای ابری پشتیبان می‌شوند؛ ثبت هر بیل همچنان نیازمند تأیید جداگانهٔ شما است.':'می‌توانید خرید و فروش را آفلاین پیش‌نویس کنید؛ پس از اتصال، نسخهٔ پشتیبان ابری ساخته می‌شود. صندوق و موجودی تا ثبت نهایی تغییر نمی‌کنند.'}</div>
    </div>

    <div className="panel">
      <div className="panel-head"><div><h3>پیش‌نویس‌های ذخیره‌شده در این دستگاه</h3><p>پیش‌نویس‌ها با حساب شما میان دستگاه‌ها بازیابی می‌شوند</p></div><div className="form-actions"><button className="outline small" onClick={reviewAllDrafts} disabled={!online||reviewingAll||reviewingId!==''||syncingId!==''||draftBusy}><RefreshCw size={14}/>{reviewingAll?'در حال بررسی همه...':'بررسی همه'}</button><FileClock size={22}/></div></div>
      {drafts.length? <div className="table-wrap"><table><thead><tr><th>نوع سند</th><th>تاریخ ذخیره</th><th>مجموع</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>
        {drafts.map(d=><tr key={d.id}><td>{d.kind==='purchase'?'خرید':'فروش'}<small style={{display:'block'}}>{d.items?.length||0} قلم جنس</small></td><td>{dateLabel(d.created_at)}</td><td>{money(d.total,d.currency)}</td><td><span className={'status '+(d.review?.ready?'active-status':'low-status')}>{d.review?.ready?'بررسی مقدماتی موفق':d.review?'نیازمند اصلاح':'منتظر بررسی'}</span>{d.review?.issues?.length>0&&<small style={{display:'block',maxWidth:220,whiteSpace:'normal'}}>{d.review.issues.join('؛ ')}</small>}</td><td><div className="form-actions" style={{gap:6,flexWrap:'wrap'}}><button className="outline small" disabled={!online||reviewingId===d.id||syncingId===d.id||draftBusy} onClick={()=>reviewDraft(d)}><RefreshCw size={13}/>{reviewingId===d.id?'بررسی...':'بررسی سرور'}</button>{d.review?.ready&&<button className="primary small" disabled={!online||syncingId===d.id||reviewingId===d.id||draftBusy} onClick={()=>syncDraft(d)}><Cloud size={13}/>{syncingId===d.id?'در حال ثبت...':'ثبت نهایی امن'}</button>}<button className="danger small" disabled={draftBusy||reviewingId===d.id||syncingId===d.id} onClick={()=>removeDraft(d.id)}><Trash2 size={14}/> حذف</button></div></td></tr>)}
      </tbody></table></div>:<div className="empty"><FileClock size={26}/><span>پیش‌نویس آفلاین موجود نیست.</span></div>}
      <div className="alert info" style={{marginTop:12}}>با وصل‌شدن اینترنت، پیش‌نویس‌ها خودکار بررسی می‌شوند. پس از بررسی موفق، «ثبت نهایی امن» سند را در یک تراکنش دیتابیس ثبت می‌کند. سرور دوباره دسترسی، موجودی، تاریخ انقضا و موجودی صندوق را بررسی می‌کند. شناسه یکتا مانع ثبت تکراری در صورت قطع اینترنت یا تکرار کلیک می‌شود. اگر ثبت ناموفق باشد، پیش‌نویس در دستگاه باقی می‌ماند.</div>
    </div>

    <div className="panel">
      <div className="panel-head"><div><h3>تاریخچه همگام‌سازی</h3><p>۴۰ رویداد اخیر؛ ثبت‌های سرور در دستگاه‌های دیگر نیز دیده می‌شوند</p></div><FileClock size={22}/></div>
      {history.length?<div className="table-wrap"><table><thead><tr><th>زمان</th><th>عملیات</th><th>نتیجه</th><th>جزئیات</th></tr></thead><tbody>{history.map(ev=><tr key={ev.id}><td>{dateLabel(ev.created_at)}</td><td>{ev.kind==='purchase'?'خرید':ev.kind==='sale'?'فروش':'—'} · {ev.action==='review'?'بررسی': 'ثبت نهایی'}</td><td><span className={'status '+(ev.result==='success'||ev.result==='duplicate'?'active-status':'low-status')}>{ev.result==='success'?'موفق':ev.result==='duplicate'?'قبلاً ثبت شده':ev.result==='needs_attention'?'نیازمند اصلاح':'ناموفق'}</span></td><td style={{whiteSpace:'normal',minWidth:180}}>{ev.message||'—'}</td></tr>)}</tbody></table></div>:<div className="empty"><FileClock size={24}/><span>هنوز رویدادی در تاریخچه ثبت نشده است.</span></div>}
      <div className="alert info" style={{marginTop:10}}>رویدادهای محلی روی همین دستگاه می‌مانند؛ اما ثبت‌های نهایی از سرور میان دستگاه‌ها مشترک‌اند.</div>
    </div>

    <div className="panel">
      <div className="panel-head"><div><h3>استفاده از برنامه در حالت آفلاین</h3><p>آماده‌سازی برنامه برای بازشدن بدون اینترنت</p></div><Smartphone size={22}/></div>
      <div className="feature-list">
        <div className="feature-row"><ShieldCheck size={19}/><div><b>بازشدن پوستهٔ برنامه</b><small>فایل‌های اصلی برنامه پس از اولین بازدید در مرورگر ذخیره می‌شوند.</small></div><span className="status active-status">فعال</span></div>
        <div className="feature-row"><FileClock size={19}/><div><b>ذخیرهٔ محلی پیش‌نویس خرید و فروش</b><small>پیش‌نویس پس از وصل‌شدن اینترنت در فضای ابری همین حساب پشتیبان می‌شود و در دستگاه دیگر قابل بازیابی است.</small></div><span className="status active-status">فعال</span></div>
        <div className="feature-row"><RefreshCw size={19}/><div><b>ثبت نهایی و همگام‌سازی</b><small>ثبت یک‌مرحله‌ای خرید و فروش با کنترل اتمی صندوق و موجودی و جلوگیری از ثبت تکراری.</small></div><span className="status active-status">فعال</span></div>
      </div>
    </div>

    <div className="panel">
      <div className="panel-head"><div><h3>نصب و نگهداری</h3><p>دسترسی سریع از صفحهٔ اصلی موبایل یا کمپیوتر</p></div><Download size={21}/></div>
      <div className="form-grid two">
        <div className="info-tile"><small>وضعیت نصب</small><strong>{installed?'نصب‌شده':'قابل نصب از مرورگر'}</strong></div>
        <div className="info-tile"><small>فایل‌های ذخیره‌شده</small><strong>{cacheInfo.count} فایل</strong></div>
      </div>
      <div className="form-actions" style={{justifyContent:'flex-start',marginTop:14}}>
        {installEvent&&<button className="primary" onClick={installApp}><Download size={16}/> نصب برنامه</button>}
        <button className="outline" onClick={checkForUpdates} disabled={checking}><RefreshCw size={16}/> {checking?'در حال بررسی...':'بررسی نسخه و حافظه'}</button>
      </div>
      {!installEvent&&!installed&&<small>اگر دکمهٔ نصب دیده نمی‌شود، از منوی مرورگر گزینهٔ «Add to Home screen / افزودن به صفحهٔ اصلی» را انتخاب کنید.</small>}
      {message&&<div className="alert info" style={{marginTop:12}}>{message}</div>}
    </div>
  </div>
}
