import { useEffect, useMemo, useState } from 'react'
import { Wallet, RefreshCw, Printer, Filter, X } from 'lucide-react'
import { supabase } from './supabase'

const fmt = n => new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))
const esc = v => String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))

export default function AccountBalances({orgId,branchId}) {
  const [fromDate,setFromDate]=useState('')
  const [toDate,setToDate]=useState('')
  const [currency,setCurrency]=useState('ALL')
  const [rows,setRows]=useState([])
  const [accounts,setAccounts]=useState([])
  const [loading,setLoading]=useState(false)
  const [error,setError]=useState('')
  const [filtersOpen,setFiltersOpen]=useState(true)

  async function fetchAllLines(makeQuery){
    const all=[]
    for(let offset=0;;offset+=1000){
      const {data,error}=await makeQuery().order('id').range(offset,offset+999)
      if(error)throw error
      all.push(...(data||[]))
      if(!data||data.length<1000)break
    }
    return all
  }

  async function load(){
    if(!orgId)return
    setLoading(true);setError('')
    try{
      const accountQuery=supabase.from('chart_of_accounts').select('id,code,name,is_active').eq('org_id',orgId).order('code')
      const makeLineQuery=()=> {
        let q=supabase.from('journal_entry_lines')
          .select('id,account_id,debit,credit,chart_of_accounts!inner(id,code,name),journal_entries!inner(org_id,branch_id,voucher_date,currency,status)')
          .eq('journal_entries.org_id',orgId).eq('journal_entries.status','posted')
        if(branchId)q=q.eq('journal_entries.branch_id',branchId)
        if(toDate)q=q.lte('journal_entries.voucher_date',toDate)
        if(currency!=='ALL')q=q.eq('journal_entries.currency',currency)
        return q
      }
      const makeOpeningQuery=()=> {
        let q=makeLineQuery()
        if(fromDate)q=q.lt('journal_entries.voucher_date',fromDate)
        else q=q.eq('id','00000000-0000-0000-0000-000000000000')
        return q
      }
      const makePeriodQuery=()=> {
        let q=makeLineQuery()
        if(fromDate)q=q.gte('journal_entries.voucher_date',fromDate)
        return q
      }
      const [a,opening,period]=await Promise.all([
        accountQuery,fromDate?fetchAllLines(makeOpeningQuery):Promise.resolve([]),fetchAllLines(makePeriodQuery)
      ])
      if(a.error)throw a.error
      setAccounts(a.data||[])
      setRows([
        ...(opening||[]).map(line=>({...line,_bucket:'opening'})),
        ...(period||[]).map(line=>({...line,_bucket:'period'}))
      ])
    }catch(e){
      setError(e?.message||'بارگذاری گزارش انجام نشد.')
      setAccounts([]);setRows([])
    }finally{setLoading(false)}
  }
  useEffect(()=>{load()},[orgId,branchId,fromDate,toDate,currency])

  const balances=useMemo(()=>{
    const currencies=currency==='ALL'?['AFN','USD']:[currency]
    const map=new Map()
    for(const account of accounts)for(const cur of currencies)map.set(account.id+'|'+cur,{
      id:account.id,code:account.code,name:account.name,currency:cur,
      openingDebit:0,openingCredit:0,debit:0,credit:0
    })
    for(const line of rows){
      const account=line.chart_of_accounts
      if(!account)continue
      const cur=line.journal_entries?.currency||'AFN'
      const key=account.id+'|'+cur
      if(!map.has(key))map.set(key,{
        id:account.id,code:account.code,name:account.name,currency:cur,
        openingDebit:0,openingCredit:0,debit:0,credit:0
      })
      const item=map.get(key)
      const bucket=line._bucket==='opening'?'opening':'period'
      item[bucket==='opening'?'openingDebit':'debit']+=Number(line.debit||0)
      item[bucket==='opening'?'openingCredit':'credit']+=Number(line.credit||0)
    }
    return [...map.values()].map(x=>{
      const openingNet=x.openingDebit-x.openingCredit
      const closingNet=openingNet+x.debit-x.credit
      return {
        ...x,
        openingSide:openingNet>0?'قرضدار':openingNet<0?'طلبکار':'صفر',
        openingBalance:Math.abs(openingNet),
        closingSide:closingNet>0?'قرضدار':closingNet<0?'طلبکار':'صفر',
        closingBalance:Math.abs(closingNet)
      }
    }).filter(x=>x.openingDebit||x.openingCredit||x.debit||x.credit||x.closingBalance===0)
      .sort((a,b)=>String(a.code).localeCompare(String(b.code))||a.currency.localeCompare(b.currency))
  },[accounts,rows,currency])
  const totals=useMemo(()=>balances.reduce((m,x)=>{
    m[x.currency]??={debit:0,credit:0,closingDebit:0,closingCredit:0}
    m[x.currency].debit+=x.debit
    m[x.currency].credit+=x.credit
    const net=x.openingDebit-x.openingCredit+x.debit-x.credit
    m[x.currency].closingDebit+=Math.max(net,0)
    m[x.currency].closingCredit+=Math.max(-net,0)
    return m
  },{}),[balances])

  function printReport(){
    const w=window.open('','_blank')
    if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
    const body=balances.map((x,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(x.code)+'</td><td>'+esc(x.name)+'</td><td>'+x.currency+'</td><td>'+esc(x.openingSide)+'</td><td>'+fmt(x.openingBalance)+'</td><td>'+fmt(x.debit)+'</td><td>'+fmt(x.credit)+'</td><td>'+esc(x.closingSide)+'</td><td>'+fmt(x.closingBalance)+'</td></tr>').join('')
    const sums=Object.entries(totals).map(([cur,t])=>'<p><b>'+cur+'</b> — گردش قرضدار: '+fmt(t.debit)+' | گردش طلبکار: '+fmt(t.credit)+' | بیلانس نهایی قرضدار: '+fmt(t.closingDebit)+' | بیلانس نهایی طلبکار: '+fmt(t.closingCredit)+'</p>').join('')
    w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش بیلانس حساب‌ها</title><style>@page{size:A4 landscape;margin:10mm}body{font-family:Tahoma,Arial,sans-serif;color:#172033;font-size:11px}h2{margin-bottom:6px}p{margin:5px 0 15px;color:#475569}table{width:100%;border-collapse:collapse}th{background:#e8edf5}th,td{border:1px solid #cbd5e1;padding:6px;text-align:right}@media print{thead{display:table-header-group}}</style></head><body><h2>گزارش بیلانس حساب‌ها</h2><p>از تاریخ: '+esc(fromDate||'ابتدای اسناد')+' &nbsp; تا تاریخ: '+esc(toDate||'آخرین اسناد')+' &nbsp; واحد پول: '+esc(currency==='ALL'?'همه واحدها':currency)+'</p><table><thead><tr><th>شماره</th><th>کُد حساب</th><th>نام حساب</th><th>ارز</th><th>نوع بیلانس قبلی</th><th>مبلغ قبلی</th><th>گردش قرضدار</th><th>گردش طلبکار</th><th>نوع بیلانس نهایی</th><th>مبلغ نهایی</th></tr></thead><tbody>'+body+'</tbody></table>'+sums+'<script>window.onload=function(){window.print()}<\\/script></body></html>')
    w.document.close()
  }

  return <div className="stack"><section className="panel">
    <div className="panel-head"><div><h3><Wallet size={18} style={{verticalAlign:'middle',marginLeft:7}}/> گزارش بیلانس حساب‌ها</h3><p>بیلانس حساب‌ها بر اساس اسناد حسابداری ثبت‌شده</p></div><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="outline small" onClick={()=>setFiltersOpen(v=>!v)}><Filter size={15}/> فیلتر</button><button className="outline small" onClick={printReport} disabled={!balances.length}><Printer size={15}/> چاپ</button><button className="outline small" onClick={load} disabled={loading}><RefreshCw size={15}/> تازه‌سازی</button></div></div>
    {filtersOpen&&<div className="form-grid three"><label className="field"><span>از تاریخ</span><input type="date" value={fromDate} onChange={e=>setFromDate(e.target.value)}/></label><label className="field"><span>تا تاریخ</span><input type="date" value={toDate} onChange={e=>setToDate(e.target.value)}/></label><label className="field"><span>واحد پول</span><select value={currency} onChange={e=>setCurrency(e.target.value)}><option value="ALL">همه واحدها</option><option value="AFN">افغانی</option><option value="USD">دالر</option></select></label><div className="form-actions"><button className="outline small" onClick={()=>{setFromDate('');setToDate('');setCurrency('ALL')}}><X size={14}/> پاک‌کردن فیلتر</button></div></div>}
    {error&&<div className="alert error">{error}</div>}
    <div className="table-wrap"><table><thead><tr><th>شماره</th><th>کُد حساب</th><th>نام حساب</th><th>ارز</th><th>نوع بیلانس قبلی</th><th>مبلغ قبلی</th><th>گردش قرضدار</th><th>گردش طلبکار</th><th>نوع بیلانس نهایی</th><th>مبلغ نهایی</th></tr></thead><tbody>{balances.map((x,i)=><tr key={x.id+'-'+x.currency}><td>{i+1}</td><td><b>{x.code}</b></td><td>{x.name}</td><td>{x.currency}</td><td>{fmt(x.debit)}</td><td>{fmt(x.credit)}</td><td>{x.openingSide}</td><td>{fmt(x.openingBalance)}</td><td>{x.closingSide}</td><td>{fmt(x.closingBalance)}</td></tr>)}</tbody></table>{loading&&<div className="empty">در حال بارگذاری...</div>}{!loading&&!balances.length&&<div className="empty">برای این فیلترها گردش حسابی پیدا نشد.</div>}</div>
    {Object.entries(totals).map(([cur,t])=><div className="financial-grid" key={cur}><div><span>جمع گردش قرضدار ({cur})</span><strong>{fmt(t.debit)}</strong></div><div><span>جمع گردش طلبکار ({cur})</span><strong>{fmt(t.credit)}</strong></div><div><span>بیلانس نهایی قرضدار ({cur})</span><strong>{fmt(t.closingDebit)}</strong></div><div><span>بیلانس نهایی طلبکار ({cur})</span><strong>{fmt(t.closingCredit)}</strong></div></div>)}
    <p className="muted" style={{fontSize:12}}>افغانی و دالر جداگانه محاسبه می‌شوند. این گزارش گردش و بیلانس قبلی، گردش دوره و بیلانس نهایی اسناد ثبت‌شده را نشان می‌دهد؛ اسناد پیش‌نویس شامل نیستند.</p>
  </section></div>
}
