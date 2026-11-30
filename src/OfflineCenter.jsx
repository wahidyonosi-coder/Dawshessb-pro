import { useCallback, useEffect, useState } from 'react'
import { Wifi, WifiOff, RefreshCw, Download, ShieldCheck, Cloud, Smartphone, Info, FileClock, Trash2 } from 'lucide-react'
import { listOfflineDrafts, deleteOfflineDraft } from './offlineStore'

const money=(n,c='AFN')=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))+' '+c
const dateLabel=value=>{try{return new Date(value).toLocaleString('fa-AF')}catch{return value}}

export default function OfflineCenter({orgId,userId,branchId,warehouseId}) {
  const [online,setOnline]=useState(typeof navigator==='undefined'?true:navigator.onLine)
  const [installEvent,setInstallEvent]=useState(null)
  const [installed,setInstalled]=useState(false)
  const [cacheInfo,setCacheInfo]=useState({count:0,names:[]})
  const [checking,setChecking]=useState(false)
  const [message,setMessage]=useState('')
  const [drafts,setDrafts]=useState([])
  const [draftBusy,setDraftBusy]=useState(false)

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
    try{setDrafts(await listOfflineDrafts(orgId,userId))}
    catch(e){setMessage(e.message||'خواندن پیش‌نویس‌های محلی ممکن نشد.')}
  },[orgId,userId])

  useEffect(()=>{
    const onOnline=()=>setOnline(true)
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

  async function removeDraft(id){
    if(!window.confirm('این پیش‌نویس فقط از همین دستگاه حذف شود؟'))return
    setDraftBusy(true);setMessage('')
    try{await deleteOfflineDraft(id,orgId,userId);await readDrafts();setMessage('پیش‌نویس از دستگاه حذف شد.')}
    catch(e){setMessage(e.message||'حذف پیش‌نویس انجام نشد.')}
    finally{setDraftBusy(false)}
  }

  return <div className="stack">
    <div className="panel">
      <div className="panel-head"><div><h3>وضعیت اتصال</h3><p>وضعیت اینترنت و دسترسی برنامه</p></div><span className={'status '+(online?'active-status':'low-status')}>{online?'متصل به اینترنت':'بدون اینترنت'}</span></div>
      <div className="form-grid two">
        <div className="stat-card"><div className="stat-icon">{online?<Wifi size={21}/>:<WifiOff size={21}/>}</div><div><small>شبکه</small><strong>{online?'آنلاین':'آفلاین'}</strong></div></div>
        <div className="stat-card"><div className="stat-icon"><Cloud size={21}/></div><div><small>همگام‌سازی</small><strong>ثبت نهایی هنوز دستی و نیازمند بررسی سرور است</strong></div></div>
      </div>
      <div className="alert info" style={{marginTop:14}}><Info size={17}/> {online?'پیش‌نویس‌های محلی هنوز سند مالی نیستند؛ ثبت نهایی فقط پس از بررسی سرور انجام می‌شود.':'می‌توانید خرید و فروش را به شکل پیش‌نویس روی همین دستگاه نگه دارید؛ صندوق و موجودی تا ثبت نهایی تغییر نمی‌کنند.'}</div>
    </div>

    <div className="panel">
      <div className="panel-head"><div><h3>پیش‌نویس‌های ذخیره‌شده در این دستگاه</h3><p>فقط برای همین حساب و همین دستگاه قابل مشاهده است</p></div><FileClock size={22}/></div>
      {drafts.length? <div className="table-wrap"><table><thead><tr><th>نوع سند</th><th>تاریخ ذخیره</th><th>مجموع</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>
        {drafts.map(d=><tr key={d.id}><td>{d.kind==='purchase'?'خرید':'فروش'}<small style={{display:'block'}}>{d.items?.length||0} قلم جنس</small></td><td>{dateLabel(d.created_at)}</td><td>{money(d.total,d.currency)}</td><td><span className="status low-status">منتظر بررسی و ثبت</span></td><td><button className="danger small" disabled={draftBusy} onClick={()=>removeDraft(d.id)}><Trash2 size={14}/> حذف</button></td></tr>)}
      </tbody></table></div>:<div className="empty"><FileClock size={26}/><span>پیش‌نویس آفلاین موجود نیست.</span></div>}
      <div className="alert info" style={{marginTop:12}}>این پیش‌نویس‌ها هنوز به سرور ارسال نمی‌شوند. برای جلوگیری از ثبت تکراری یا اختلاف موجودی، دکمهٔ همگام‌سازی تا آماده‌شدن بررسی اتمی سرور فعال نشده است.</div>
    </div>

    <div className="panel">
      <div className="panel-head"><div><h3>استفاده از برنامه در حالت آفلاین</h3><p>آماده‌سازی برنامه برای بازشدن بدون اینترنت</p></div><Smartphone size={22}/></div>
      <div className="feature-list">
        <div className="feature-row"><ShieldCheck size={19}/><div><b>بازشدن پوستهٔ برنامه</b><small>فایل‌های اصلی برنامه پس از اولین بازدید در مرورگر ذخیره می‌شوند.</small></div><span className="status active-status">فعال</span></div>
        <div className="feature-row"><FileClock size={19}/><div><b>ذخیرهٔ محلی پیش‌نویس خرید و فروش</b><small>اطلاعات فقط روی همین دستگاه نگهداری می‌شود و هنوز بیل قطعی، رسید، پرداخت یا تغییر موجودی نیست.</small></div><span className="status active-status">فعال</span></div>
        <div className="feature-row"><RefreshCw size={19}/><div><b>ثبت نهایی و همگام‌سازی</b><small>پس از اتصال، باید موجودی، صندوق، طرف حساب و شناسهٔ یکتای سند در سرور بررسی شود؛ این مرحله هنوز فعال نشده است.</small></div><span className="status low-status">در حال ساخت</span></div>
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
