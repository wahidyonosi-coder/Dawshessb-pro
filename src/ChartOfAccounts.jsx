import { useEffect, useMemo, useState } from 'react'
import { Search, RefreshCw, BookOpen, AlertCircle } from 'lucide-react'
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

  const filtered=useMemo(()=>accounts.filter(a=>
    (type==='all'||a.account_type===type) &&
    (a.code+' '+a.name+' '+(a.name_en||'')).toLowerCase().includes(search.trim().toLowerCase())
  ),[accounts,search,type])

  return <div className="stack">
    <div className="panel">
      <div className="panel-head">
        <div><h3><BookOpen size={18} style={{verticalAlign:'middle',marginLeft:7}}/> کدینگ حساب‌ها</h3><p>فهرست حساب‌های پایه سازمان؛ مبنای ثبت اسناد حسابداری</p></div>
        <button className="outline" onClick={load} disabled={loading}><RefreshCw size={15}/> تازه‌سازی</button>
      </div>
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
            <td>{a.normal_balance==='debit'?'بدهکار':'بستانکار'}</td>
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
