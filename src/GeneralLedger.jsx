import { useEffect, useMemo, useState } from 'react'
import { BookOpen, RefreshCw, Search, CalendarDays, Printer, Filter, RotateCcw } from 'lucide-react'
import { supabase } from './supabase'

const fmt = n => new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))
const shortVoucherNo = entry => {
  const prefixes = { purchase:'PUR', purchase_return:'RET-PUR', sale:'SAL', sales_return:'RET-SAL', expense:'EXP', customer_payment:'RCPT', supplier_payment:'PAY', return_payment:'RET-PAY' }
  if (!entry?.voucher_no?.startsWith('AUTO-')) return entry?.voucher_no || '—'
  const prefix = prefixes[entry.source_type] || 'AUTO'
  const shortId = String(entry.source_id || '').replace(/-/g,'').slice(0,8).toUpperCase()
  return shortId ? `${prefix}-${shortId}` : entry.voucher_no.slice(0,16)
}

export default function GeneralLedger({orgId,branchId}) {
  const [accounts,setAccounts]=useState([])
  const [accountId,setAccountId]=useState('all')
  const [fromDate,setFromDate]=useState('')
  const [toDate,setToDate]=useState('')
  const [search,setSearch]=useState('')
  const [rows,setRows]=useState([])
  const [loading,setLoading]=useState(false)
  const [error,setError]=useState('')
  const [showFilters,setShowFilters]=useState(false)

  async function loadAccounts(){
    if(!orgId)return
    const {data,error}=await supabase.from('chart_of_accounts')
      .select('id,code,name,account_type').eq('org_id',orgId).eq('is_active',true).order('code')
    if(error)setError(error.message)
    else {
      const list=data||[]
      setAccounts(list)
      if(!accountId)setAccountId('all')
    }
  }

  async function loadLedger(){
    if(!orgId)return
    setLoading(true);setError('')
    let query=supabase.from('journal_entry_lines')
      .select('id,line_no,description,debit,credit,journal_entries!inner(id,org_id,branch_id,voucher_no,source_type,source_id,voucher_date,description,currency,status)')
      .eq('journal_entries.org_id',orgId)
      .eq('journal_entries.status','posted')
      .order('line_no',{ascending:true})
    if(accountId&&accountId!=='all')query=query.eq('account_id',accountId)
    if(branchId)query=query.eq('journal_entries.branch_id',branchId)
    if(fromDate)query=query.gte('journal_entries.voucher_date',fromDate)
    if(toDate)query=query.lte('journal_entries.voucher_date',toDate)
    const {data,error}=await query
    if(error)setError(error.message)
    else setRows((data||[]).sort((a,b)=>{
      const d=(a.journal_entries?.voucher_date||'').localeCompare(b.journal_entries?.voucher_date||'')
      return d||String(a.journal_entries?.voucher_no||'').localeCompare(String(b.journal_entries?.voucher_no||''))
    }))
    setLoading(false)
  }

  useEffect(()=>{loadAccounts()},[orgId])
  useEffect(()=>{if(accountId)loadLedger()},[accountId,orgId,branchId,fromDate,toDate])

  const ledger=useMemo(()=>{
    const balances={}
    return rows.map(row=>{
      const key=row.account_id
      balances[key] ||= {AFN:0,USD:0}
      const currency=row.journal_entries?.currency||'AFN'
      balances[key][currency]=(balances[key][currency]||0)+Number(row.debit||0)-Number(row.credit||0)
      return {...row,afnBalance:balances[key].AFN,usdBalance:balances[key].USD}
    })
  },[rows])
  const totals=useMemo(()=>rows.reduce((s,r)=>{
    const c=r.journal_entries?.currency||'AFN'
    s[c]=s[c]||{debit:0,credit:0}
    s[c].debit+=Number(r.debit||0);s[c].credit+=Number(r.credit||0)
    return s
  },{}),[rows])
  const visible=ledger.filter(r=>{
    const e=r.journal_entries||{}
    return (e.voucher_no+' '+shortVoucherNo(e)+' '+e.description+' '+(r.description||'')).toLowerCase().includes(search.trim().toLowerCase())
  })
  const selected=accounts.find(a=>a.id===accountId)

  return <div className="stack">
    <section className="panel general-ledger-print">
      <div className="panel-head">
        <div><h3><BookOpen size={18} style={{verticalAlign:'middle',marginLeft:7}}/> دفتر کل حساب‌ها</h3><p>گردش قرضدار و طلبکار حساب‌ها بر بنیاد اسناد ثبت نهایی‌شده</p></div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="outline" onClick={()=>setShowFilters(v=>!v)}><Filter size={15}/> فیلتر</button><button className="outline" onClick={()=>window.print()}><Printer size={15}/> چاپ</button><button className="outline" onClick={loadLedger} disabled={loading}><RefreshCw size={15}/> تازه‌سازی</button></div>
      </div>
      {showFilters&&<div className="form-grid three filter-panel">
        <label className="field"><span>انتخاب حساب</span><select value={accountId} onChange={e=>setAccountId(e.target.value)}><option value="all">تمام حساب‌ها</option><option value="">انتخاب حساب</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}</select></label>
        <label className="field"><span>از تاریخ</span><input type="date" value={fromDate} onChange={e=>setFromDate(e.target.value)}/></label>
        <label className="field"><span>تا تاریخ</span><input type="date" value={toDate} onChange={e=>setToDate(e.target.value)}/></label>
        <div style={{display:"flex",alignItems:"end"}}><button className="outline" onClick={()=>{setAccountId("all");setFromDate("");setToDate("");setSearch("")}}><RotateCcw size={15}/> پاک‌کردن فیلترها</button></div>
      </div>}
      {selected&&<div className="muted" style={{margin:'8px 0'}}>حساب انتخاب‌شده: <b>{selected.code} - {selected.name}</b></div>}
      <div className="page-toolbar"><div className="searchbox"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="جستجوی شماره سند یا شرح"/></div></div>
      <style>{'@media print { body * { visibility:hidden !important; } .general-ledger-print,.general-ledger-print * { visibility:visible !important; } .general-ledger-print { position:absolute !important; inset:0 !important; width:100% !important; } .general-ledger-print button,.general-ledger-print input,.general-ledger-print select,.general-ledger-print .page-toolbar,.general-ledger-print .filter-panel,.general-ledger-print .muted,.general-ledger-print .financial-grid { display:none !important; } .general-ledger-print .panel { border:0 !important; box-shadow:none !important; } .general-ledger-print .table-wrap { overflow:visible !important; } .general-ledger-print table { width:100% !important; font-size:10px !important; } .general-ledger-print th,.general-ledger-print td { padding:5px !important; } @page { size:A4 landscape; margin:12mm; } }'}</style>
      {error&&<div className="alert error">{error}</div>}
      <div className="financial-grid">
        <div><span>قرضدار افغانی</span><strong>{fmt(totals.AFN?.debit||0)}</strong><small>AFN</small></div>
        <div><span>طلبکار افغانی</span><strong>{fmt(totals.AFN?.credit||0)}</strong><small>AFN</small></div>
        <div><span>قرضدار دالر</span><strong>{fmt(totals.USD?.debit||0)}</strong><small>USD</small></div>
        <div><span>طلبکار دالر</span><strong>{fmt(totals.USD?.credit||0)}</strong><small>USD</small></div>
      </div>
      <div className="table-wrap"><table>
        <thead><tr><th>تاریخ</th><th>شماره سند</th><th>حساب</th><th>شرح</th><th>قرضدار</th><th>طلبکار</th><th>بیلانس AFN</th><th>بیلانس USD</th></tr></thead>
        <tbody>{visible.map(r=><tr key={r.id}>
          <td>{r.journal_entries?.voucher_date||'—'}</td><td><b title={r.journal_entries?.voucher_no||''}>{shortVoucherNo(r.journal_entries)}</b></td>
          <td>{accounts.find(a=>a.id===r.account_id)?.code} - {accounts.find(a=>a.id===r.account_id)?.name}</td><td>{r.description||r.journal_entries?.description||'—'}</td>
          <td>{fmt(r.debit)} {r.journal_entries?.currency}</td><td>{fmt(r.credit)} {r.journal_entries?.currency}</td>
          <td>{fmt(r.afnBalance)}</td><td>{fmt(r.usdBalance)}</td>
        </tr>)}</tbody>
      </table>
      {!loading&&!visible.length&&<div className="empty"><CalendarDays size={25}/><span>برای این حساب در اسناد ثبت نهایی‌شده، گردش پیدا نشد.</span></div>}
      {loading&&<div className="empty">در حال بارگذاری دفتر کل...</div>}</div>
      <p className="muted" style={{fontSize:12}}>اسناد پیش‌نویس در دفتر کل نمایش داده نمی‌شوند. بیلانس افغانی و دالر جداگانه محاسبه می‌گردد.</p>
    </section>
  </div>
}
