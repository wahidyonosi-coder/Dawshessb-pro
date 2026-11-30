const DB_NAME='dawahisab-offline-v1'
const STORE_NAME='drafts'
const DB_VERSION=3

function openDb(){
  return new Promise((resolve,reject)=>{
    if(!('indexedDB' in window)){reject(new Error('حافظهٔ آفلاین در این مرورگر پشتیبانی نمی‌شود.'));return}
    const request=indexedDB.open(DB_NAME,DB_VERSION)
    request.onupgradeneeded=()=>{
      const db=request.result
      if(!db.objectStoreNames.contains('sync_events')){const events=db.createObjectStore('sync_events',{keyPath:'id'});events.createIndex('scope','scope',{unique:false});events.createIndex('created_at','created_at',{unique:false})}
      if(!db.objectStoreNames.contains('transaction_form_drafts'))db.createObjectStore('transaction_form_drafts',{keyPath:'scope'})
      if(!db.objectStoreNames.contains(STORE_NAME)){
        const store=db.createObjectStore(STORE_NAME,{keyPath:'id'})
        store.createIndex('scope','scope',{unique:false})
        store.createIndex('created_at','created_at',{unique:false})
      }
    }
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error||new Error('حافظهٔ آفلاین باز نشد.'))
  })
}

export async function saveOfflineDraft(input){
  const db=await openDb()
  const draft={
    ...input,
    id:crypto.randomUUID(),
    scope:input.org_id+':'+input.user_id,
    created_at:new Date().toISOString(),
    status:'waiting_for_internet_review',
    sync_key:crypto.randomUUID()
  }
  try{
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE_NAME,'readwrite')
      tx.objectStore(STORE_NAME).add(draft)
      tx.oncomplete=resolve
      tx.onerror=()=>reject(tx.error||new Error('پیش‌نویس ذخیره نشد.'))
      tx.onabort=()=>reject(tx.error||new Error('ذخیرهٔ پیش‌نویس لغو شد.'))
    })
    return draft
  }finally{db.close()}
}

export async function listOfflineDrafts(orgId,userId){
  if(!orgId||!userId)return []
  const db=await openDb()
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE_NAME,'readonly')
      const request=tx.objectStore(STORE_NAME).index('scope').getAll(orgId+':'+userId)
      request.onsuccess=()=>resolve((request.result||[]).sort((a,b)=>b.created_at.localeCompare(a.created_at)))
      request.onerror=()=>reject(request.error||new Error('پیش‌نویس‌ها خوانده نشدند.'))
    })
  }finally{db.close()}
}

export async function deleteOfflineDraft(id,orgId,userId){
  const db=await openDb()
  try{
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE_NAME,'readwrite')
      const store=tx.objectStore(STORE_NAME)
      const request=store.get(id)
      request.onsuccess=()=>{
        const row=request.result
        if(!row||row.org_id!==orgId||row.user_id!==userId){tx.abort();return}
        store.delete(id)
      }
      request.onerror=()=>reject(request.error||new Error('پیش‌نویس پیدا نشد.'))
      tx.oncomplete=resolve
      tx.onerror=()=>reject(tx.error||new Error('پیش‌نویس حذف نشد.'))
      tx.onabort=()=>reject(tx.error||new Error('اجازهٔ حذف این پیش‌نویس وجود ندارد.'))
    })
  }finally{db.close()}
}

export async function updateOfflineDraftReview(id,orgId,userId,review){
  const db=await openDb()
  try{
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE_NAME,'readwrite')
      const store=tx.objectStore(STORE_NAME)
      const request=store.get(id)
      request.onsuccess=()=>{
        const row=request.result
        if(!row||row.org_id!==orgId||row.user_id!==userId){tx.abort();return}
        store.put({...row,review,reviewed_at:new Date().toISOString(),status:review.ready?'review_passed':'review_needs_attention'})
      }
      request.onerror=()=>reject(request.error||new Error('پیش‌نویس پیدا نشد.'))
      tx.oncomplete=resolve
      tx.onerror=()=>reject(tx.error||new Error('نتیجهٔ بررسی ذخیره نشد.'))
      tx.onabort=()=>reject(tx.error||new Error('اجازهٔ تغییر این پیش‌نویس وجود ندارد.'))
    })
  }finally{db.close()}
}

export async function addOfflineSyncEvent(input){
  const db=await openDb()
  const event={id:crypto.randomUUID(),scope:input.org_id+':'+input.user_id,org_id:input.org_id,user_id:input.user_id,created_at:new Date().toISOString(),...input}
  try{await new Promise((resolve,reject)=>{const tx=db.transaction('sync_events','readwrite');tx.objectStore('sync_events').add(event);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error('ثبت تاریخچه انجام نشد.'));tx.onabort=()=>reject(tx.error||new Error('ثبت تاریخچه لغو شد.'))});return event}
  finally{db.close()}
}
export async function listOfflineSyncEvents(orgId,userId,limit=40){
  if(!orgId||!userId)return []
  const db=await openDb()
  try{return await new Promise((resolve,reject)=>{const tx=db.transaction('sync_events','readonly');const req=tx.objectStore('sync_events').index('scope').getAll(orgId+':'+userId);req.onsuccess=()=>resolve((req.result||[]).sort((x,y)=>y.created_at.localeCompare(x.created_at)).slice(0,limit));req.onerror=()=>reject(req.error||new Error('تاریخچه خوانده نشد.'))})}
  finally{db.close()}
}

export async function restoreOfflineDraft(input){
  if(!input?.org_id||!input?.user_id||!input?.sync_key)throw new Error('اطلاعات پیش‌نویس ابری ناقص است.')
  const db=await openDb()
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE_NAME,'readwrite')
      const store=tx.objectStore(STORE_NAME)
      const req=store.index('scope').getAll(input.org_id+':'+input.user_id)
      let restored=false
      req.onsuccess=()=>{
        const rows=req.result||[]
        if(rows.some(row=>row.sync_key===input.sync_key))return
        const draft={...input,id:crypto.randomUUID(),scope:input.org_id+':'+input.user_id,status:'waiting_for_internet_review'}
        delete draft.review
        delete draft.reviewed_at
        store.add(draft)
        restored=true
      }
      req.onerror=()=>reject(req.error||new Error('پیش‌نویس ابری خوانده نشد.'))
      tx.oncomplete=()=>resolve(restored)
      tx.onerror=()=>reject(tx.error||new Error('بازیابی پیش‌نویس انجام نشد.'))
      tx.onabort=()=>reject(tx.error||new Error('بازیابی پیش‌نویس لغو شد.'))
    })
  }finally{db.close()}
}

export async function saveTransactionFormDraft(input){
  if(!input?.org_id||!input?.user_id||!['purchase','sale'].includes(input.kind))return
  const db=await openDb()
  const scope=input.org_id+':'+input.user_id
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('transaction_form_drafts','readwrite')
    tx.objectStore('transaction_form_drafts').put({...input,scope,updated_at:new Date().toISOString()})
    tx.oncomplete=resolve
    tx.onerror=()=>reject(tx.error||new Error('ذخیرهٔ خودکار پیش‌نویس ناموفق بود.'))
    tx.onabort=()=>reject(tx.error||new Error('ذخیرهٔ خودکار پیش‌نویس لغو شد.'))
  })}finally{db.close()}
}
export async function loadTransactionFormDraft(orgId,userId){
  if(!orgId||!userId)return null
  const db=await openDb()
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('transaction_form_drafts','readonly')
    const req=tx.objectStore('transaction_form_drafts').get(orgId+':'+userId)
    req.onsuccess=()=>resolve(req.result||null)
    req.onerror=()=>reject(req.error||new Error('پیش‌نویس نیمه‌کاره خوانده نشد.'))
  })}finally{db.close()}
}
export async function deleteTransactionFormDraft(orgId,userId){
  if(!orgId||!userId)return
  const db=await openDb()
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('transaction_form_drafts','readwrite')
    tx.objectStore('transaction_form_drafts').delete(orgId+':'+userId)
    tx.oncomplete=resolve
    tx.onerror=()=>reject(tx.error||new Error('حذف پیش‌نویس ناموفق بود.'))
  })}finally{db.close()}
}
