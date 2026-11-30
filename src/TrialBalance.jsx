import { useEffect, useMemo, useState } from 'react'
import { Scale, RefreshCw, CalendarDays, Printer } from 'lucide-react'
import { supabase } from './supabase'

const fmt = n => new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))
const esc = v => String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')

export default function TrialBalance({orgId,branchId}) {
  const [fromDate,setFromDate]=useState('')
  const [toDate,setToDate]=useState('')
  const [currency,setCurrency]=useState('ALL')
  const [showZeroAccounts,setShowZeroAccounts]=useState(true)
  const [accountSearch,setAccountSearch]=useState('')
  const [rows,setRows]=useState([])
  const [baseAccounts,setBaseAccounts]=useState([])
  const [operationSummary,setOperationSummary]=useState({})
  const [loading,setLoading]=useState(false)
  const [error,setError]=useState('')

  async function load(){
    if(!orgId)return
    setLoading(true);setError('')
    const accountsRequest=supabase.from('chart_of_accounts')
      .select('id,code,name,is_active')
      .eq('org_id',orgId)
      .order('code')
    let query=supabase.from('journal_entry_lines')
      .select('id,account_id,debit,credit,chart_of_accounts!inner(id,code,name),journal_entries!inner(id,org_id,branch_id,voucher_date,currency,status)')
      .eq('journal_entries.org_id',orgId)
      .eq('journal_entries.status','posted')
      .order('account_id')
    if(branchId)query=query.eq('journal_entries.branch_id',branchId)
    if(fromDate)query=query.gte('journal_entries.voucher_date',fromDate)
    if(toDate)query=query.lte('journal_entries.voucher_date',toDate)
    if(currency!=='ALL')query=query.eq('journal_entries.currency',currency)
    let purchasesQuery=supabase.from('purchases').select('total,paid,currency,purchase_date').eq('org_id',orgId).eq('status','posted')
    let salesQuery=supabase.from('sales').select('total,paid,currency,sale_date').eq('org_id',orgId).eq('status','posted')
    let partyQuery=supabase.from('party_ledger').select('party_type,currency,debit,credit,entry_date').eq('org_id',orgId)
    if(branchId){purchasesQuery=purchasesQuery.eq('branch_id',branchId);salesQuery=salesQuery.eq('branch_id',branchId);partyQuery=partyQuery.eq('branch_id',branchId)}
    if(fromDate){purchasesQuery=purchasesQuery.gte('purchase_date',fromDate);salesQuery=salesQuery.gte('sale_date',fromDate)}
    if(toDate){purchasesQuery=purchasesQuery.lte('purchase_date',toDate);salesQuery=salesQuery.lte('sale_date',toDate);partyQuery=partyQuery.lte('entry_date',toDate)}
    if(currency!=='ALL'){purchasesQuery=purchasesQuery.eq('currency',currency);salesQuery=salesQuery.eq('currency',currency);partyQuery=partyQuery.eq('currency',currency)}
    const [{data:accountData,error:accountError},{data,error},purchaseRes,saleRes,partyRes]=await Promise.all([accountsRequest,query,purchasesQuery,salesQuery,partyQuery])
    const summaryError=purchaseRes.error||saleRes.error||partyRes.error
    if(accountError||error||summaryError){setError(accountError?.message||error?.message||summaryError?.message||'خطا در بارگذاری اطلاعات');setRows([]);setBaseAccounts([]);setOperationSummary({})}
    else {
      setBaseAccounts(accountData||[])
      setRows(data||[])
      const summary={}
      const ensure=cur=>summary[cur]||(summary[cur]={purchases:0,supplierPaid:0,sales:0,customerReceived:0,customerReceivable:0,supplierPayable:0,inventory:0})
      ;(purchaseRes.data||[]).forEach(x=>{const v=ensure(x.currency||'AFN');v.purchases+=Number(x.total||0);v.supplierPaid+=Number(x.paid||0)})
      ;(saleRes.data||[]).forEach(x=>{const v=ensure(x.currency||'AFN');v.sales+=Number(x.total||0);v.customerReceived+=Number(x.paid||0)})
      ;(data||[]).forEach(x=>{if(x.chart_of_accounts?.code==='1300'){const v=ensure(x.journal_entries?.currency||'AFN');v.inventory+=Number(x.debit||0)-Number(x.credit||0)}})
      ;(partyRes.data||[]).forEach(x=>{
        const v=ensure(x.currency||'AFN'),net=Number(x.debit||0)-Number(x.credit||0)
        if(x.party_type==='supplier'){if(net<0)v.supplierPayable+=Math.abs(net)}
        else if(net>0)v.customerReceivable+=net
      })
      setOperationSummary(summary)
    }
    setLoading(false)
  }

  useEffect(()=>{load()},[orgId,branchId,fromDate,toDate,currency])

  const accounts=useMemo(()=>{
    const currencies=currency==='ALL'?['AFN','USD']:[currency]
    const map=new Map()
    for(const a of baseAccounts){
      for(const cur of currencies)map.set(a.id+'|'+cur,{id:a.id,code:a.code,name:a.name,currency:cur,debit:0,credit:0})
    }
    for(const row of rows){
      const a=row.chart_of_accounts
      if(!a)continue
      const cur=row.journal_entries?.currency||'AFN'
      const key=a.id+'|'+cur
      if(!map.has(key))map.set(key,{id:a.id,code:a.code,name:a.name,currency:cur,debit:0,credit:0})
      const item=map.get(key)
      item.debit+=Number(row.debit||0)
      item.credit+=Number(row.credit||0)
    }
    return [...map.values()].map(a=>{
      const net=a.debit-a.credit
      return {...a,balanceDebit:Math.max(net,0),balanceCredit:Math.max(-net,0)}
    }).sort((a,b)=>String(a.code).localeCompare(String(b.code))||a.currency.localeCompare(b.currency))
  },[rows,baseAccounts,currency])

  const displayedAccounts=useMemo(()=>{
    const term=accountSearch.trim().toLocaleLowerCase()
    return accounts.filter(a=>{
      const hasBalance=showZeroAccounts||a.debit!==0||a.credit!==0||a.balanceDebit!==0||a.balanceCredit!==0
      const matchesName=!term||String(a.name||'').toLocaleLowerCase().includes(term)||String(a.code||'').toLocaleLowerCase().includes(term)
      return hasBalance&&matchesName
    })
  },[accounts,showZeroAccounts,accountSearch])

  const totals=useMemo(()=>displayedAccounts.reduce((s,a)=>{
    const c=a.currency
    if(!s[c])s[c]={debit:0,credit:0,balanceDebit:0,balanceCredit:0}
    s[c].debit+=a.debit;s[c].credit+=a.credit
    s[c].balanceDebit+=a.balanceDebit;s[c].balanceCredit+=a.balanceCredit
    return s
  },{}),[displayedAccounts])


  function printReport(){
    const w=window.open('','_blank')
    if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
    const body=displayedAccounts.map((a,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(a.code)+'</td><td>'+esc(a.name)+'</td><td>'+a.currency+'</td><td>'+fmt(a.debit)+'</td><td>'+fmt(a.credit)+'</td><td>'+fmt(a.balanceDebit)+'</td><td>'+fmt(a.balanceCredit)+'</td></tr>').join('')
    const sums=Object.entries(totals).map(([cur,t])=>'<p><b>'+cur+'</b> — مجموع قرضدار: '+fmt(t.debit)+' | مجموع طلبکار: '+fmt(t.credit)+' | بیلانس قرضدار: '+fmt(t.balanceDebit)+' | بیلانس طلبکار: '+fmt(t.balanceCredit)+'</p>').join('')
    w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>تراز آزمایشی</title><style>@page{size:A4 landscape;margin:10mm}body{font-family:Tahoma,Arial,sans-serif;color:#172033;font-size:11px}h2{margin-bottom:6px}p{margin:5px 0 15px;color:#475569}table{width:100%;border-collapse:collapse}th{background:#e8edf5}th,td{border:1px solid #cbd5e1;padding:6px;text-align:right}@media print{thead{display:table-header-group}}</style></head><body><h2>تراز آزمایشی</h2><p>از تاریخ: '+esc(fromDate||'ابتدای اسناد')+' &nbsp; تا تاریخ: '+esc(toDate||'آخرین اسناد')+' &nbsp; واحد پول: '+esc(currency==='ALL'?'همه واحدها':currency)+'</p><table><thead><tr><th>شماره</th><th>کُد حساب</th><th>نام حساب</th><th>واحد پول</th><th>مجموع قرضدار</th><th>مجموع طلبکار</th><th>بیلانس قرضدار</th><th>بیلانس طلبکار</th></tr></thead><tbody>'+body+'</tbody></table>'+sums+'<script>window.onload=function(){window.print()}<\\/script></body></html>')
    w.document.close()
  }

  return <div className="stack">
    <section className="panel">
      <div className="panel-head">
        <div><h3><Scale size={18} style={{verticalAlign:'middle',marginLeft:7}}/> تراز آزمایشی</h3><p>فهرست همه حساب‌ها با گردش و بیلانس اسناد ثبت نهایی‌شده</p></div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="outline" onClick={printReport} disabled={loading||!displayedAccounts.length}><Printer size={15}/> چاپ</button><button className="outline" onClick={load} disabled={loading}><RefreshCw size={15}/> تازه‌سازی</button></div>
      </div>
      <div className="panel" style={{marginTop:14}}>
        <div className="panel-head"><div><h3>خلاصه جداگانه خرید، فروش و حساب‌ها</h3><p>ارقام عملیاتی مستقل از جمع گردش تراز آزمایشی محاسبه می‌شوند.</p></div></div>
        {Object.entries(operationSummary).map(([cur,v])=><div key={cur} style={{marginBottom:14}}>
          <h4 style={{margin:'8px 0',fontSize:14}}>{cur}</h4>
          <div className="financial-grid">
            <div><span>خرید کل</span><strong>{fmt(v.purchases)}</strong></div>
            <div><span>پرداخت به فروشندگان</span><strong>{fmt(v.supplierPaid)}</strong></div>
            <div><span>فروش کل</span><strong>{fmt(v.sales)}</strong></div>
            <div><span>رسید از مشتریان</span><strong>{fmt(v.customerReceived)}</strong></div>
            <div><span>قرض مشتریان</span><strong>{fmt(v.customerReceivable)}</strong></div>
            <div><span>طلب فروشندگان</span><strong>{fmt(v.supplierPayable)}</strong></div>
            <div><span>موجودی حساب اجناس</span><strong>{fmt(v.inventory)}</strong></div>
          </div>
        </div>)}
        <p className="muted" style={{fontSize:12}}>موجودی اجناس و بیلانس حساب صندوق در جدول تراز آزمایشی جداگانه دیده می‌شود. رسید و پرداخت در این خلاصه از مبلغ پرداخت‌شدهٔ بیل‌ها و گردش حساب طرف‌ها گرفته می‌شود.</p>
      </div>
      <div className="form-grid three">
        <label className="field"><span>از تاریخ</span><input type="date" value={fromDate} onChange={e=>setFromDate(e.target.value)}/></label>
        <label className="field"><span>تا تاریخ</span><input type="date" value={toDate} onChange={e=>setToDate(e.target.value)}/></label>
        <label className="field"><span>واحد پول</span><select value={currency} onChange={e=>setCurrency(e.target.value)}><option value="ALL">همه واحدها</option><option value="AFN">افغانی</option><option value="USD">دالر</option></select></label>
        <label className="field" style={{display:'flex',alignItems:'center',justifyContent:'center',gap:9,cursor:'pointer'}}><input type="checkbox" checked={showZeroAccounts} onChange={e=>setShowZeroAccounts(e.target.checked)} style={{width:18,height:18}}/><span>نمایش حساب‌های صفر</span></label>
        <label className="field"><span>جستجوی نام حساب</span><input type="search" value={accountSearch} onChange={e=>setAccountSearch(e.target.value)} placeholder="نام یا کُد حساب را بنویسید..."/></label>
      </div>
      {error&&<div className="alert error">{error}</div>}
      <div className="table-wrap"><table>
        <thead><tr><th>کُد حساب</th><th>نام حساب</th><th>واحد پول</th><th>مجموع قرضدار</th><th>مجموع طلبکار</th><th>بیلانس قرضدار</th><th>بیلانس طلبکار</th></tr></thead>
        <tbody>{displayedAccounts.map(a=><tr key={a.id+'-'+a.currency}>
          <td><b>{a.code}</b></td><td>{a.name}</td><td>{a.currency}</td>
          <td>{fmt(a.debit)}</td><td>{fmt(a.credit)}</td><td>{fmt(a.balanceDebit)}</td><td>{fmt(a.balanceCredit)}</td>
        </tr>)}</tbody>
      </table>
      {!loading&&!displayedAccounts.length&&<div className="empty"><CalendarDays size={25}/><span>حسابی برای نمایش پیدا نشد.</span></div>}
      {loading&&<div className="empty">در حال محاسبهٔ تراز آزمایشی...</div>}</div>
      {Object.entries(totals).map(([cur,t])=><div className="financial-grid" key={cur}>
        <div><span>جمع قرضدار ({cur})</span><strong>{fmt(t.debit)}</strong></div>
        <div><span>جمع طلبکار ({cur})</span><strong>{fmt(t.credit)}</strong></div>
        <div><span>بیلانس قرضدار ({cur})</span><strong>{fmt(t.balanceDebit)}</strong></div>
        <div><span>بیلانس طلبکار ({cur})</span><strong>{fmt(t.balanceCredit)}</strong></div>
      </div>)}
      <p className="muted" style={{fontSize:12}}>با گزینهٔ «نمایش حساب‌های صفر» می‌توانید حساب‌های بدون گردش را نیز ببینید یا پنهان کنید؛ اسناد پیش‌نویس شامل محاسبه نیستند و افغانی و دالر جداگانه محاسبه می‌شوند.</p>
    </section>
  </div>
}
