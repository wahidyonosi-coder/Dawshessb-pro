import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { CalendarDays, Eye, Printer, RefreshCw, Search, Users, MessageCircle } from 'lucide-react'

const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
const firstDay=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-01'}
const fmt=(n,c='AFN')=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))+' '+c
const safe=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))

export default function PartyAccountReport({orgId,branchId,parties=[]}) {
  const [from,setFrom]=useState(firstDay())
  const [to,setTo]=useState(today())
  const [partyId,setPartyId]=useState('')
  const [search,setSearch]=useState('')
  const [rows,setRows]=useState([])
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')

  const load=useCallback(async()=>{
    if(!orgId||!branchId)return
    if(from>to){setError('تاریخ آغاز نمی‌تواند بعد از تاریخ ختم باشد.');return}
    setBusy(true);setError('')
    const {data,error}=await supabase.from('party_ledger')
      .select('org_id,branch_id,party_id,party_type,currency,entry_date,entry_type,reference_id,reference_no,debit,credit')
      .eq('org_id',orgId).eq('branch_id',branchId).order('entry_date',{ascending:true})
    if(error)setError(error.message||'صورت‌حساب بارگذاری نشد.')
    else setRows(data||[])
    setBusy(false)
  },[orgId,branchId,from,to])

  useEffect(()=>{load()},[load])

  const partyRows=useMemo(()=>parties.filter(p=>{
    const q=search.trim().toLowerCase()
    return (!q||(p.name+' '+(p.phone||'')+' '+(p.pharmacy_name||'')).toLowerCase().includes(q))
      && (!partyId||p.id===partyId)
  }),[parties,search,partyId])

  const report=useMemo(()=>{
    const ids=new Set(partyRows.map(p=>p.id))
    const all=rows.filter(x=>ids.has(x.party_id))
    const balances={}
    all.forEach(x=>{
      const key=x.party_id+'|'+(x.currency||'AFN')
      const sign=x.party_type==='supplier'?-1:1
      balances[key]=(balances[key]||0)+sign*(Number(x.debit||0)-Number(x.credit||0))
    })
    const period=all.filter(x=>String(x.entry_date||'').slice(0,10)>=from&&String(x.entry_date||'').slice(0,10)<=to)
    const grouped={}
    period.forEach(x=>{
      const p=parties.find(y=>y.id===x.party_id)
      const currency=x.currency||'AFN'
      const key=x.party_id+'|'+currency
      if(!grouped[key])grouped[key]={party:p,currency,rows:[],debit:0,credit:0}
      grouped[key].rows.push(x)
      grouped[key].debit+=Number(x.debit||0)
      grouped[key].credit+=Number(x.credit||0)
    })
    return {groups:Object.values(grouped).sort((a,b)=>(a.party?.name||'').localeCompare(b.party?.name||'')),balances,periodCount:period.length}
  },[rows,partyRows,parties,from,to])

  const selectedParty=parties.find(p=>p.id===partyId)
  const totals=useMemo(()=>{
    const out={}
    report.groups.forEach(g=>{
      const k=g.currency
      if(!out[k])out[k]={debit:0,credit:0,balance:0}
      out[k].debit+=g.debit;out[k].credit+=g.credit
      out[k].balance+=report.balances[g.party.id+'|'+k]||0
    })
    return out
  },[report])

  function sendCustomerWhatsApp(g){
    const phone=String(g.party?.phone||'').replace(/\\D/g,'').replace(/^0/,'93')
    if(!phone){alert('برای این مشتری شماره تماس ثبت نشده است. ابتدا شماره تماس مشتری را در بخش مشتریان ثبت کنید.');return}
    const supplier=g.rows[0]?.party_type==='supplier'
    if(supplier){alert('ارسال واتساپ از این گزینه فقط برای مشتریان فعال است.');return}
    const sign=1
    const balance=Number(report.balances[g.party.id+'|'+g.currency]||0)
    const opening=balance-(g.debit-g.credit)
    const lines=g.rows.map((x,i)=>{
      const label=({sale:'فروش',purchase:'خریداری',customer_payment:'پرداخت مشتری',supplier_payment:'پرداخت به فروشنده',initial_customer_payment:'مانده افتتاحیه مشتری'})[x.entry_type]||x.entry_type||'معامله'
      return (i+1)+'. '+String(x.entry_date||'').slice(0,10)+' | '+label+' | سند: '+(x.reference_no||'—')+' | افزایش حساب: '+fmt(x.debit,g.currency)+' | کاهش حساب: '+fmt(x.credit,g.currency)
    })
    const status=balance>0?'طلب دواخانه':balance<0?'پیش‌پرداخت مشتری':'تسویه'
    const message=[
      'DAWA HISAB PRO',
      'صورت‌حساب مشتری',
      'نام مشتری: '+(g.party?.name||'—'),
      'دوره: '+from+' الی '+to,
      'مانده قبلی: '+fmt(Math.abs(opening),g.currency)+(opening>=0?' طلب دواخانه':' پیش‌پرداخت'),
      '',
      'جزئیات معاملات:',
      ...lines,
      '',
      'جمع افزایش حساب دوره: '+fmt(g.debit,g.currency),
      'جمع کاهش حساب دوره: '+fmt(g.credit,g.currency),
      'باقی‌داری فعلی: '+fmt(Math.abs(balance),g.currency)+' ('+status+')',
      '',
      'لطفاً صورت‌حساب را بررسی فرمایید. با تشکر'
    ].join('\\n')
    window.open('https://wa.me/'+phone+'?text='+encodeURIComponent(message),'_blank','noopener,noreferrer')
  }

  function openReport(shouldPrint=false){
    const w=window.open('','_blank')
    if(!w){alert('اجازه بازشدن پنجره جدید را بدهید.');return}
    const sections=report.groups.map(g=>{
      const supplier=g.rows[0]?.party_type==='supplier'
      const sign=supplier?-1:1
      const opening=report.balances[g.party.id+'|'+g.currency]-sign*(g.debit-g.credit)
      let running=opening
      const body=g.rows.map((x,i)=>{
        running+=sign*(Number(x.debit||0)-Number(x.credit||0))
        const label=({sale:'فروش',purchase:'خریداری',customer_payment:'دریافت از مشتری',supplier_payment:'پرداخت به فروشنده',initial_customer_payment:'بیل افتتاحیه مشتری',initial_supplier_payment:'بیل افتتاحیه فروشنده'})[x.entry_type]||x.entry_type||'معامله'
        return '<tr><td>'+(i+1)+'</td><td>'+safe(String(x.entry_date||'').slice(0,10))+'</td><td>'+safe(label)+'</td><td>'+safe(x.reference_no||'—')+'</td><td>'+fmt(x.debit,g.currency)+'</td><td>'+fmt(x.credit,g.currency)+'</td><td><b>'+fmt(Math.abs(running),g.currency)+(running>=0?' طلب دواخانه':' پیش‌پرداخت')+'</b></td></tr>'
      }).join('')
      return '<section><h3>'+safe(g.party?.name||'طرف حساب')+' · '+safe(g.currency)+'</h3><table><thead><tr><th>شماره</th><th>تاریخ</th><th>تفصیل</th><th>شماره سند</th><th>افزایش حساب</th><th>کاهش حساب</th><th>مانده</th></tr></thead><tbody>'+body+'</tbody><tfoot><tr><th colspan="4">جمع دوره</th><th>'+fmt(g.debit,g.currency)+'</th><th>'+fmt(g.credit,g.currency)+'</th><th>'+fmt(Math.abs(report.balances[g.party.id+'|'+g.currency]),g.currency)+(report.balances[g.party.id+'|'+g.currency]>=0?' طلب دواخانه':' پیش‌پرداخت')+'</th></tr></tfoot></table></section>'
    }).join('')
    w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>صورت‌حساب مشتریان و فروشندگان</title><style>@page{size:A4 portrait;margin:13mm}*{box-sizing:border-box}body{font-family:Tahoma,Arial,sans-serif;color:#172033;font-size:11px}.top{border-bottom:3px solid #243b63;padding-bottom:13px;margin-bottom:18px}.brand{color:#64748b}.title{font-size:22px;font-weight:bold;margin:8px 0}.period{background:#f3f6fb;padding:10px;margin:14px 0}h3{color:#243b63;margin:22px 0 8px}table{width:100%;border-collapse:collapse;margin-bottom:18px}th{background:#243b63;color:white;padding:8px;text-align:right}td{border:1px solid #d8dee9;padding:7px;text-align:right}tfoot th{background:#e9eef6;color:#172033}.summary{border:1px solid #cbd5e1;padding:10px;margin:12px 0;display:flex;gap:25px;flex-wrap:wrap}.foot{border-top:1px solid #d8dee9;padding-top:9px;margin-top:25px;color:#64748b}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body><header class="top"><div class="brand">DAWA HISAB PRO · حسابداری دواخانه</div><div class="title">صورت‌حساب مشتریان و فروشندگان</div><div>گزارش گردش حساب طرف حساب‌ها</div></header><div class="period">از تاریخ: '+safe(from)+' &nbsp; الی: '+safe(to)+(selectedParty?' &nbsp; · &nbsp; '+safe(selectedParty.name):'')+'</div>'+sections+'<footer class="foot">DAWA HISAB PRO · گزارش چاپی A4</footer><script>window.onload=function(){if('+shouldPrint+')window.print()}<\\/script></body></html>')
    w.document.close()
  }

  return <div className="stack">
    <style>{`.pl-filters{display:flex;gap:12px;align-items:end;flex-wrap:wrap;margin:14px 0}.pl-filters label{display:flex;flex-direction:column;gap:6px;font-size:13px;color:#475569}.pl-filters input,.pl-filters select{border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;background:white;color:#172033}.pl-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:16px 0}.pl-card{border:1px solid #e2e8f0;border-radius:12px;padding:14px;background:#fff;min-width:0}.pl-card span{display:block;color:#64748b;font-size:12px;margin-bottom:8px}.pl-card strong{font-size:18px;overflow-wrap:anywhere}.pl-note{background:#f8fafc;border:1px solid #e2e8f0;padding:12px;border-radius:9px;color:#475569;font-size:12px;line-height:1.9;margin-top:14px}@media(max-width:760px){.pl-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.pl-card strong{font-size:15px}}`}</style>
    <div className="panel">
      <div className="panel-head"><div><h3>گزارش گردش حساب مشتریان و فروشندگان</h3><p>طلب دواخانه، پیش‌پرداخت‌ها و تمام معاملات ثبت‌شده در شعبه</p></div><div className="head-actions"><button className="outline" onClick={()=>openReport(false)} disabled={!report.groups.length}><Eye size={15}/> نمایش</button><button className="outline" onClick={()=>openReport(true)} disabled={!report.groups.length}><Printer size={15}/> چاپ A4</button><button className="outline" onClick={load} disabled={busy}><RefreshCw size={15}/> تازه‌سازی</button></div></div>
      <div className="pl-filters">
        <label>جستجوی طرف حساب<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="نام یا شماره تماس"/></label>
        <label>انتخاب طرف حساب<select value={partyId} onChange={e=>setPartyId(e.target.value)}><option value="">تمام مشتریان و فروشندگان</option>{parties.map(p=><option key={p.id} value={p.id}>{p.name} · {p.party_type==='supplier'?'فروشنده':'مشتری'}</option>)}</select></label>
        <label>از تاریخ<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
        <label>الی تاریخ<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
      </div>
      {error&&<div className="error">{error}</div>}
      {busy&&!rows.length&&<div className="empty">در حال بارگذاری گردش حساب...</div>}
      <div className="pl-cards">
        {Object.entries(totals).map(([currency,t])=><div className="pl-card" key={currency}><span>جمع مانده حساب‌ها · {currency}</span><strong>{fmt(Math.abs(t.balance),currency)} {t.balance>=0?'طلب دواخانه':'پیش‌پرداخت'}</strong></div>)}
        <div className="pl-card"><span>تعداد معاملات در دوره</span><strong>{report.periodCount}</strong></div>
      </div>
      <div className="table-wrap"><table><thead><tr><th>طرف حساب</th><th>نوع</th><th>ارز</th><th>افزایش حساب دوره</th><th>کاهش حساب دوره</th><th>مانده کل</th><th>عملیات</th></tr></thead><tbody>
        {report.groups.map((g,i)=>{const balance=report.balances[g.party.id+'|'+g.currency]||0;return <tr key={g.party.id+'|'+g.currency}><td><b>{g.party?.name||'—'}</b></td><td>{g.rows[0]?.party_type==='supplier'?'فروشنده':'مشتری'}</td><td>{g.currency}</td><td>{fmt(g.debit,g.currency)}</td><td>{fmt(g.credit,g.currency)}</td><td><b>{fmt(Math.abs(balance),g.currency)} {balance>=0?'طلب دواخانه':'پیش‌پرداخت'}</b></td><td><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><button className="outline small" onClick={()=>setPartyId(g.party.id)}><Search size={13}/> جزئیات</button>{g.rows[0]?.party_type!=='supplier'&&<button className="outline small" style={{color:'#15803d',borderColor:'#86efac'}} onClick={()=>sendCustomerWhatsApp(g)}><MessageCircle size={13}/> واتساپ</button>}</div></td></tr>})}
        {!report.groups.length&&<tr><td colSpan="7">برای این بازه معامله‌ای ثبت نشده است.</td></tr>}
      </tbody></table></div>
      <div className="pl-note">در حساب مشتری، افزایش حساب نشان‌دهندهٔ فروش و کاهش حساب نشان‌دهندهٔ پول دریافت‌شده است. در حساب فروشنده، افزایش حساب نشان‌دهندهٔ خرید و کاهش حساب نشان‌دهندهٔ پول پرداخت‌شده است. ارزهای مختلف جداگانه محاسبه می‌شوند و با هم جمع نمی‌گردند.</div>
    </div>
  </div>
}
