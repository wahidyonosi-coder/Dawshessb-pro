import { useEffect, useMemo, useState } from 'react'
import { Search, RefreshCw, BookOpen, AlertCircle, Plus, X, Save } from 'lucide-react'
import { supabase } from './supabase'

const groups = [
  { id:'asset', label:'دارایی‌ها' },
  { id:'liability', label:'بدهی‌ها' },
  { id:'equity', label:'سرمایه' },
  { id:'income', label:'عواید' },
  { id:'cost_of_sales', label:'بهای تمام‌شده' },
  { id:'expense', label:'مصارف' },
]

export default function ChartOfAccounts({ orgId }) {
  const [accounts,setAccounts]=useState([])
  const [search,setSearch]=useState('')
  const [type,setType]=useState('all')
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [showForm,setShowForm]=useState(false)
  const [saving,setSaving]=useState(false)
  const [notice,setNotice]=useState('')
  const [form,setForm]=useState({code:'',name:'',name_en:'',account_type:'asset',normal_balance:'debit',parent_id:'',opening_balance:'',opening_date:new Date().toISOString().slice(0,10),currency:'AFN',exchange_rate:'1'})

  async function load() {
    if(!orgId)return
    setLoading(true);setError('')
    const {data,error}=await supabase.from('chart_of_accounts')
      .select('id,code,name,name_en,account_type,normal_balance,parent_id,is_system,is_active')
      .eq('org_id',orgId).order('code')
    if(error)setError(error.message)
    else setAccounts(data||[])
    setLoading(false)
  }
  useEffect(()=>{load()},[orgId])

  async function saveAccount(e){
    e.preventDefault();setError('');setNotice('')
    if(!form.code.trim()||!form.name.trim()){setError('کود و نام حساب را وارد کنید.');return}
    const amount=Number(form.opening_balance||0)
    if(!Number.isFinite(amount)||amount<0){setError('مانده افتتاحیه باید صفر یا بیشتر باشد.');return}
    if(amount>0&&(!form.opening_date||Number(form.exchange_rate)<=0)){setError('تاریخ و نرخ تبادله را درست وارد کنید.');return}
    setSaving(true)
    const {data:created,error:insertError}=await supabase.from('chart_of_accounts').insert({org_id:orgId,code:form.code.trim(),name:form.name.trim(),name_en:form.name_en.trim()||null,account_type:form.account_type,normal_balance:form.normal_balance,parent_id:form.parent_id||null,is_system:false,is_active:true}).select('id').single()
    if(insertError){setSaving(false);setError(insertError.message.includes('duplicate')?'این کود حساب قبلاً استفاده شده است.':insertError.message);return}
    if(amount>0){
      const capital=accounts.find(a=>a.code==='3100')
      if(!capital){setSaving(false);setError('حساب سرمایه مالک برای ثبت افتتاحیه پیدا نشد؛ حساب ایجاد شد، اما افتتاحیه ثبت نگردید.');await load();return}
      const targetDebit=form.normal_balance==='debit'
      const {data:journalId,error:journalError}=await supabase.rpc('create_draft_journal_entry',{p_org_id:orgId,p_branch_id:null,p_voucher_no:null,p_voucher_date:form.opening_date,p_description:`افتتاحیه حساب ${form.name.trim()}`,p_currency:form.currency,p_exchange_rate:Number(form.exchange_rate||1),p_lines:[{account_id:created.id,description:'مانده افتتاحیه',debit:targetDebit?amount:0,credit:targetDebit?0:amount},{account_id:capital.id,description:'طرف مقابل افتتاحیه',debit:targetDebit?0:amount,credit:targetDebit?amount:0}]})
      if(journalError){setSaving(false);setError(`حساب ایجاد شد؛ اما سند افتتاحیه ثبت نشد: ${journalError.message}`);await load();return}
      const {error:postError}=await supabase.from('journal_entries').update({status:'posted',posted_at:new Date().toISOString()}).eq('id',journalId)
      if(postError){setSaving(false);setError(`حساب ایجاد شد و سند افتتاحیه به‌صورت پیش‌نویس ذخیره شد؛ ثبت نهایی نشد: ${postError.message}`);await load();return}
      setNotice('حساب جدید و سند افتتاحیه با موفقیت ثبت شد.')
    }else setNotice('حساب جدید با موفقیت ایجاد شد.')
    setForm({code:'',name:'',name_en:'',account_type:'asset',normal_balance:'debit',parent_id:'',opening_balance:'',opening_date:new Date().toISOString().slice(0,10),currency:'AFN',exchange_rate:'1'})
    setShowForm(false);setSaving(false);await load()
  }

  const filtered=useMemo(()=>accounts.filter(a=>
    (type==='all'||a.account_type===type) &&
    (a.code+' '+a.name+' '+(a.name_en||'')).toLowerCase().includes(search.trim().toLowerCase())
  ),[accounts,search,type])

  return <div className="stack">
    <div className="panel">
      <div className="panel-head">
        <div><h3><BookOpen size={18} style={{verticalAlign:'middle',marginLeft:7}}/> کدینگ حساب‌ها</h3><p>فهرست حساب‌های پایه سازمان؛ مبنای ثبت اسناد حسابداری</p></div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="primary" onClick={()=>{setShowForm(v=>!v);setError("");setNotice("")}}><Plus size={15}/> افزودن حساب جدید</button><button className="outline" onClick={load} disabled={loading}><RefreshCw size={15}/> تازه‌سازی</button></div>
      </div>
      {notice&&<div className="alert success">{notice}</div>}
      {showForm&&<form className="panel" onSubmit={saveAccount} style={{marginBottom:16,border:"1px solid var(--border)"}}><div className="panel-head"><div><h3>افزودن حساب جدید</h3><p>مانده افتتاحیه اختیاری است؛ اگر مبلغ وارد شود، سند افتتاحیه نیز ثبت می‌گردد.</p></div><button type="button" className="icon-btn" onClick={()=>setShowForm(false)}><X size={17}/></button></div><div className="form-grid three"><label className="field"><span>کود حساب *</span><input required value={form.code} onChange={e=>setForm({...form,code:e.target.value})} placeholder="مثلاً 1210"/></label><label className="field"><span>نام حساب *</span><input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="نام حساب"/></label><label className="field"><span>نام انگلیسی</span><input value={form.name_en} onChange={e=>setForm({...form,name_en:e.target.value})}/></label><label className="field"><span>گروه حساب</span><select value={form.account_type} onChange={e=>setForm({...form,account_type:e.target.value,normal_balance:["liability","equity","income"].includes(e.target.value)?"credit":"debit"})}>{groups.map(g=><option key={g.id} value={g.id}>{g.label}</option>)}</select></label><label className="field"><span>ماهیت حساب</span><select value={form.normal_balance} onChange={e=>setForm({...form,normal_balance:e.target.value})}><option value="debit">قرضدار</option><option value="credit">طلبکار</option></select></label><label className="field"><span>حساب مادر</span><select value={form.parent_id} onChange={e=>setForm({...form,parent_id:e.target.value})}><option value="">بدون حساب مادر</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}</select></label><label className="field"><span>مانده افتتاحیه</span><input type="number" min="0" step="0.01" value={form.opening_balance} onChange={e=>setForm({...form,opening_balance:e.target.value})} placeholder="0"/></label><label className="field"><span>تاریخ افتتاحیه</span><input type="date" value={form.opening_date} onChange={e=>setForm({...form,opening_date:e.target.value})}/></label><label className="field"><span>واحد پول افتتاحیه</span><select value={form.currency} onChange={e=>setForm({...form,currency:e.target.value,exchange_rate:e.target.value==="AFN"?"1":form.exchange_rate})}><option value="AFN">افغانی</option><option value="USD">دالر</option></select></label>{form.currency==="USD"&&<label className="field"><span>نرخ تبادله به افغانی</span><input type="number" min="0.000001" step="0.000001" value={form.exchange_rate} onChange={e=>setForm({...form,exchange_rate:e.target.value})}/></label>}</div>{error&&<div className="alert error">{error}</div>}<div className="form-actions"><button className="primary" type="submit" disabled={saving}>{saving?"در حال ذخیره...":<><Save size={16}/> ذخیره حساب و افتتاحیه</>}</button></div></form>}
      <div className="page-toolbar">
        <div className="searchbox"><Search size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="جستجوی کود یا نام حساب..."/></div>
        <select value={type} onChange={e=>setType(e.target.value)} aria-label="گروه حساب">
          <option value="all">همه گروه‌ها</option>
          {groups.map(g=><option key={g.id} value={g.id}>{g.label}</option>)}
        </select>
      </div>
      {error&&<div className="alert error"><AlertCircle size={16}/>{error}</div>}
      <div className="financial-grid">
        {groups.map(g=><div key={g.id}><span>{g.label}</span><strong>{accounts.filter(a=>a.account_type===g.id).length}</strong><small>حساب</small></div>)}
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>کود حساب</th><th>نام حساب</th><th>گروه</th><th>ماهیت</th><th>وضعیت</th></tr></thead>
          <tbody>{filtered.map(a=><tr key={a.id}>
            <td><b>{a.code}</b></td><td><b>{a.name}</b><small>{a.name_en||''}</small></td>
            <td>{groups.find(g=>g.id===a.account_type)?.label||a.account_type}</td>
            <td>{a.normal_balance==='debit'?'قرضدار':'طلبکار'}</td>
            <td><span className={'status '+(a.is_active?'active-status':'low-status')}>{a.is_active?'فعال':'غیرفعال'}</span></td>
          </tr>)}</tbody>
        </table>
        {!loading&&!filtered.length&&<div className="empty"><BookOpen size={26}/><span>حسابی پیدا نشد.</span></div>}
        {loading&&<div className="empty">در حال بارگذاری کدینگ حساب‌ها...</div>}
      </div>
      <div className="muted" style={{padding:'12px 4px',fontSize:12}}>حساب‌های پایه به‌صورت سیستمی ساخته شده‌اند. ثبت سند مالی هنوز در مرحله بعد فعال می‌شود.</div>
    </div>
  </div>
}
