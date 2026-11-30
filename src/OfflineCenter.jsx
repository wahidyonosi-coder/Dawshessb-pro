import { useCallback, useEffect, useState } from 'react'
import { Wifi, WifiOff, RefreshCw, Download, ShieldCheck, Cloud, Smartphone, Info } from 'lucide-react'

export default function OfflineCenter() {
  const [online,setOnline]=useState(typeof navigator==='undefined'?true:navigator.onLine)
  const [installEvent,setInstallEvent]=useState(null)
  const [installed,setInstalled]=useState(false)
  const [cacheInfo,setCacheInfo]=useState({count:0,names:[]})
  const [checking,setChecking]=useState(false)
  const [message,setMessage]=useState('')

  const readCacheInfo=useCallback(async()=>{
    if(!('caches' in window)){setCacheInfo({count:0,names:[]});return}
    try{
      const names=await caches.keys()
      let count=0
      for(const name of names){const cache=await caches.open(name);count+=(await cache.keys()).length}
      setCacheInfo({count,names})
    }catch{setCacheInfo({count:0,names:[]})}
  },[])

  useEffect(()=>{
    const onOnline=()=>setOnline(true)
    const onOffline=()=>setOnline(false)
    const onInstall=e=>{e.preventDefault();setInstallEvent(e)}
    const onInstalled=()=>{setInstalled(true);setInstallEvent(null);setMessage('برنامه به صفحهٔ اصلی افزوده شد.')}
    window.addEventListener('online',onOnline)
    window.addEventListener('offline',onOffline)
    window.addEventListener('beforeinstallprompt',onInstall)
    window.addEventListener('appinstalled',onInstalled)
    readCacheInfo()
    if(window.matchMedia?.('(display-mode: standalone)').matches)setInstalled(true)
    return ()=>{
      window.removeEventListener('online',onOnline)
      window.removeEventListener('offline',onOffline)
      window.removeEventListener('beforeinstallprompt',onInstall)
      window.removeEventListener('appinstalled',onInstalled)
    }
  },[readCacheInfo])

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

  return <div className="stack">
    <div className="panel">
      <div className="panel-head"><div><h3>وضعیت اتصال</h3><p>وضعیت اینترنت و دسترسی برنامه</p></div><span className={'status '+(online?'active-status':'low-status')}>{online?'متصل به اینترنت':'بدون اینترنت'}</span></div>
      <div className="form-grid two">
        <div className="stat-card"><div className="stat-icon">{online?<Wifi size={21}/>:<WifiOff size={21}/>}</div><div><small>شبکه</small><strong>{online?'آنلاین':'آفلاین'}</strong></div></div>
        <div className="stat-card"><div className="stat-icon"><Cloud size={21}/></div><div><small>همگام‌سازی</small><strong>{online?'اتصال سرور در دسترس':'در انتظار اتصال'}</strong></div></div>
      </div>
      <div className="alert info" style={{marginTop:14}}><Info size={17}/> {online?'برنامه به اینترنت دسترسی دارد. عملیات مالی پس از تأیید سرور ثبت می‌شوند.':'نسخهٔ پوستهٔ برنامه از حافظهٔ مرورگر باز می‌شود؛ برای ثبت و تأیید تراکنش‌های مالی، اینترنت لازم است.'}</div>
    </div>

    <div className="panel">
      <div className="panel-head"><div><h3>استفاده از برنامه در حالت آفلاین</h3><p>آماده‌سازی برنامه برای بازشدن بدون اینترنت</p></div><Smartphone size={22}/></div>
      <div className="feature-list">
        <div className="feature-row"><ShieldCheck size={19}/><div><b>بازشدن پوستهٔ برنامه</b><small>فایل‌های اصلی برنامه پس از اولین بازدید در مرورگر ذخیره می‌شوند.</small></div><span className="status active-status">فعال</span></div>
        <div className="feature-row"><Cloud size={19}/><div><b>اطلاعات و تراکنش‌های مالی</b><small>خرید، فروش، رسید، پرداخت و تغییر موجودی فعلاً فقط با اتصال اینترنت ثبت می‌شوند؛ هیچ تراکنش آفلاینی به‌صورت خودکار ثبت یا صف نمی‌شود.</small></div><span className="status low-status">نیازمند اینترنت</span></div>
        <div className="feature-row"><RefreshCw size={19}/><div><b>همگام‌سازی اطلاعات</b><small>داده‌های اصلی از پایگاه مرکزی خوانده می‌شوند؛ برای جلوگیری از اختلاف صندوق و موجودی، ثبت آفلاین هنوز فعال نیست.</small></div><span className="status low-status">مرحلهٔ بعدی</span></div>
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
