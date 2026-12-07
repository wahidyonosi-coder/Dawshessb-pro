import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { CalendarDays, Eye, Printer, RefreshCw, Search, Users, MessageCircle } from 'lucide-react'

const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
const firstDay=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-01'}
const fmt=(n,c='AFN')=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))+' '+c
const safe=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const methodName=v=>({cash:'نقدی',hawala:'حواله',bank:'بانک',credit:'نسیه',partial:'قسمی'}[String(v||'').toLowerCase()]||v||'—')

export default function PartyAccountReport({orgId,branchId,branches=[],parties=[],initialPartyId=''}) {
  const [reportBranchId,setReportBranchId]=useState(branchId||'')
  const [from,setFrom]=useState('')
  const [to,setTo]=useState(today())
  const [partyId,setPartyId]=useState('')
  const [search,setSearch]=useState('')
  const [rows,setRows]=useState([])
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [whatsAppTarget,setWhatsAppTarget]=useState(null)

  useEffect(()=>{setReportBranchId(branchId||'')},[branchId])
  useEffect(()=>{if(initialPartyId){setPartyId(initialPartyId);setSearch('')}},[initialPartyId])

  const load=useCallback(async()=>{
    if(!orgId||(!reportBranchId&&!branches.length&&!branchId))return
    if(from>to){setError('تاریخ آغاز نمی‌تواند بعد از تاریخ ختم باشد.');return}
    setBusy(true);setError('')
    let query=supabase.from('party_ledger').select('org_id,branch_id,party_id,party_type,currency,entry_date,entry_type,reference_id,reference_no,debit,credit,payment_method,transfer_number').eq('org_id',orgId).order('entry_date',{ascending:true})
    if(reportBranchId)query=query.eq('branch_id',reportBranchId)
    else if(branches.length)query=query.in('branch_id',branches.map(b=>b.id))
    else query=query.eq('branch_id',branchId)
    const {data,error}=await query
    if(error)setError(error.message||'صورت‌حساب بارگذاری نشد.')
    else setRows(data||[])
    setBusy(false)
  },[orgId,branchId,branches,reportBranchId,from,to])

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
    all.forEach(x=>{
      const p=parties.find(y=>y.id===x.party_id)
      const currency=x.currency||'AFN'
      const key=x.party_id+'|'+currency
      if(!grouped[key])grouped[key]={party:p,currency,rows:[],debit:0,credit:0,increase:0,decrease:0,methodTotals:{}}
    })
    period.forEach(x=>{
      const currency=x.currency||'AFN'
      const key=x.party_id+'|'+currency
      if(!grouped[key])return
      grouped[key].rows.push(x)
      grouped[key].debit+=Number(x.debit||0)
      grouped[key].credit+=Number(x.credit||0)
      if(x.party_type==='supplier'){
        grouped[key].increase+=Number(x.credit||0)
        grouped[key].decrease+=Number(x.debit||0)
      }else{
        grouped[key].increase+=Number(x.debit||0)
        grouped[key].decrease+=Number(x.credit||0)
      }
      if(['customer_payment','supplier_payment','initial_customer_payment','initial_supplier_payment'].includes(x.entry_type)){
        const method=methodName(x.payment_method)
        grouped[key].methodTotals[method]=(grouped[key].methodTotals[method]||0)+Math.abs(Number(x.debit||0)-Number(x.credit||0))
      }
    })
    return {groups:Object.values(grouped).sort((a,b)=>(a.party?.name||'').localeCompare(b.party?.name||'')),balances,periodCount:period.length}
  },[rows,partyRows,parties,from,to])

  const selectedParty=parties.find(p=>p.id===partyId)
  const totals=useMemo(()=>{
    const out={}
    report.groups.forEach(g=>{
      const k=g.currency
      if(!out[k])out[k]={customerReceivable:0,customerAdvance:0,supplierPayable:0,supplierAdvance:0}
      const balance=Number(report.balances[g.party.id+'|'+k]||0)
      if(g.party?.party_type==='supplier'){
        if(balance>=0)out[k].supplierPayable+=balance;else out[k].supplierAdvance+=Math.abs(balance)
      }else{
        if(balance>=0)out[k].customerReceivable+=balance;else out[k].customerAdvance+=Math.abs(balance)
      }
    })
    return out
  },[report])

  function sendCustomerWhatsApp(g,mode='summary'){
    const phone=String(g.party?.phone||'').replace(/\D/g,'').replace(/^0/,'93')
    if(!phone){alert('برای این طرف حساب شماره تماس ثبت نشده است.');return}
    const supplier=g.party?.party_type==='supplier'
    const balance=Number(report.balances[g.party.id+'|'+g.currency]||0)
    const sign=supplier?-1:1
    const opening=balance-sign*(g.debit-g.credit)
    const status=balance>0?(supplier?'باقی پرداختی به فروشنده':'طلب دواخانه'):balance<0?(supplier?'طلب از فروشنده':'پیش‌پرداخت مشتری'):'تسویه'
    const title=(supplier?'فروشنده: ':'مشتری: ')+(g.party?.name||'—')
    let message=''
    if(mode==='balance'){
      message=['DawaHisab Pro | صرف باقی',title,'باقی فعلی: '+fmt(Math.abs(balance),g.currency),status].join('\n')
    }else if(mode==='receipts'){
      const receipts=g.rows.filter(x=>['customer_payment','supplier_payment','initial_customer_payment','initial_supplier_payment'].includes(x.entry_type))
      const lines=receipts.map((x,i)=>(i+1)+') '+String(x.entry_date||'').slice(0,10)+' '+(['customer_payment','initial_customer_payment'].includes(x.entry_type)?'دریافت پول':'پرداخت پول')+(x.entry_type.startsWith('initial_')?' هنگام ثبت بیل':'')+(x.reference_no?' #'+x.reference_no:'')+'؛ '+methodName(x.payment_method)+(x.transfer_number?'؛ حواله '+x.transfer_number:'')+'؛ '+fmt(Math.abs(Number(x.debit||0)-Number(x.credit||0)),g.currency))
      message=['DawaHisab Pro | رسیدها',title,'دوره: '+from+' تا '+to,...(lines.length?lines:['در این دوره رسیدی ثبت نشده است.']),'باقی فعلی: '+fmt(Math.abs(balance),g.currency)+' - '+status].join('\n')
    }else{
      message=['DawaHisab Pro | جمع باقی حساب',title,'دوره: '+from+' تا '+to,'مانده قبلی: '+fmt(Math.abs(opening),g.currency),'جمع افزایش حساب: '+fmt(g.increase,g.currency),'جمع کاهش حساب/رسید: '+fmt(g.decrease,g.currency),'باقی فعلی: '+fmt(Math.abs(balance),g.currency),status].join('\n')
    }
    window.open('https://wa.me/'+phone+'?text='+encodeURIComponent(message),'_blank','noopener,noreferrer')
  }

  function openPartyStatement(g,shouldPrint=false){
    const w=window.open('','_blank')
    if(!w){alert('اجازه بازشدن پنجره جدید را بدهید.');return}
    const supplier=g.party?.party_type==='supplier'
    const sign=supplier?-1:1
    const balance=Number(report.balances[g.party.id+'|'+g.currency]||0)
    const opening=balance-sign*(g.debit-g.credit)
    let running=opening
    const labels={sale:'فروش',purchase:'خریداری',purchase_return:'برگشت از خرید',sales_return:'برگشت از فروش',customer_payment:'دریافت از مشتری',supplier_payment:'پرداخت به فروشنده',initial_customer_payment:'دریافت اولیه هنگام فروش',initial_supplier_payment:'پرداخت اولیه هنگام خرید',opening_balance:'موجودی اول دوره'}
    const body=g.rows.map((x,i)=>{
      running+=sign*(Number(x.debit||0)-Number(x.credit||0))
      const label=labels[x.entry_type]||x.entry_type||'معامله'
      const increase=supplier?Number(x.credit||0):Number(x.debit||0)
      const decrease=supplier?Number(x.debit||0):Number(x.credit||0)
      return '<tr><td data-label="شماره">'+(i+1)+'</td><td data-label="تاریخ">'+safe(String(x.entry_date||'').slice(0,10))+'</td><td data-label="تفصیل">'+safe(label)+'</td><td data-label="شماره سند">'+safe(x.reference_no||'—')+'</td><td data-label="روش پرداخت">'+safe(methodName(x.payment_method))+'</td><td data-label="شماره حواله">'+safe(x.transfer_number||'—')+'</td><td data-label="افزایش حساب">'+fmt(increase,g.currency)+'</td><td data-label="کاهش حساب">'+fmt(decrease,g.currency)+'</td><td data-label="مانده"><b>'+fmt(Math.abs(running),g.currency)+(running>=0?' طلب دواخانه':' پیش‌پرداخت')+'</b></td></tr>'
    }).join('')
    const balanceText=fmt(Math.abs(balance),g.currency)+' '+(balance>0?(supplier?'باقی پرداختی به فروشنده':'طلب دواخانه'):balance<0?(supplier?'طلب از فروشنده':'پیش‌پرداخت مشتری'):'تسویه')
    const paymentSummary=Object.entries(g.methodTotals||{}).map(([method,amount])=>'<div class="card"><span>پرداخت '+safe(method)+'</span><b>'+fmt(amount,g.currency)+'</b></div>').join('')||'<div class="card"><span>پرداخت‌ها</span><b>در این دوره پرداختی ثبت نشده است</b></div>'
    w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>صورت‌حساب '+safe(g.party?.name||'')+'</title><style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font-family:Tahoma,Arial,sans-serif;color:#172033;background:#f1f5f9;margin:0;padding:18px;font-size:13px}.sheet{max-width:1050px;margin:auto;background:white;padding:26px;border:1px solid #e2e8f0;border-radius:12px}.actions{max-width:1050px;margin:0 auto 12px;display:flex;gap:8px}.actions button{border:0;border-radius:8px;padding:10px 16px;background:#243b63;color:white;font:inherit;cursor:pointer}.actions button.secondary{background:#e2e8f0;color:#172033}.brand{color:#64748b;font-size:12px}.title{font-size:23px;font-weight:bold;margin:8px 0 18px}.meta{display:flex;gap:12px;flex-wrap:wrap;background:#f8fafc;padding:12px;border-radius:8px}.summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:14px 0}.card{border:1px solid #e2e8f0;border-radius:8px;padding:12px}.card span{display:block;color:#64748b;font-size:11px;margin-bottom:7px}.card b{font-size:16px;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;margin-top:18px}th{background:#243b63;color:white;padding:10px;text-align:right}td{border:1px solid #d8dee9;padding:9px;text-align:right}tfoot th{background:#e9eef6;color:#172033}.foot{border-top:1px solid #d8dee9;padding-top:12px;margin-top:22px;color:#64748b}@media(max-width:760px){body{padding:0;background:#fff;overflow-x:hidden}.actions{padding:10px;margin:0;position:sticky;top:0;background:#fff;z-index:2}.sheet{width:100%;max-width:none;min-width:0;margin:0;padding:12px;border:0;border-radius:0}.title{font-size:19px}.meta{display:grid;grid-template-columns:1fr;gap:8px}.summary{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.card{padding:9px}.card b{font-size:13px}.table-wrap{width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}table{display:table;width:100%;min-width:900px;margin-top:12px;table-layout:auto}thead{display:table-header-group}tbody{display:table-row-group}tbody tr{display:table-row;border:0;border-radius:0}tbody td{display:table-cell;min-width:0;padding:8px;border:1px solid #d8dee9;font-size:11px;overflow-wrap:normal;white-space:nowrap}tbody td:before{content:none}tfoot{display:table-footer-group}tfoot tr{display:table-row}tfoot th{padding:8px;font-size:11px}}@media print{body{background:white;padding:0}.sheet{border:0;border-radius:0;padding:0;max-width:none}.actions{display:none}.brand,.title,.meta{text-align:center;justify-content:center}.summary,.sheet>.card,.foot{display:none!important}.table-wrap{overflow:visible}.table-wrap table{display:table;width:100%;min-width:0;table-layout:auto;margin-top:8px}thead{display:table-header-group}tbody{display:table-row-group}tbody tr{display:table-row;border:0;border-radius:0}tbody td{display:table-cell;padding:7px;border:1px solid #d8dee9;white-space:normal}tbody td:before{content:none}tfoot{display:table-footer-group}tfoot tr{display:table-row}tfoot th{print-color-adjust:exact;-webkit-print-color-adjust:exact}th{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body><div class="actions"><button onclick="window.print()">چاپ صورت‌حساب</button><button class="secondary" onclick="window.close()">بستن</button></div><main class="sheet"><div class="brand">DAWA HISAB PRO · حسابداری دواخانه</div><div class="title">صورت‌حساب '+(supplier?'فروشنده':'مشتری')+'</div><div class="meta"><span>نام: <b>'+safe(g.party?.name||'—')+'</b></span><span>شماره تماس: '+safe(g.party?.phone||'—')+'</span><span>دوره: '+safe(from)+' الی '+safe(to)+'</span><span>ارز: '+safe(g.currency)+'</span></div><div class="summary"><div class="card"><span>مانده قبلی</span><b>'+fmt(Math.abs(opening),g.currency)+'</b></div><div class="card"><span>جمع افزایش حساب دوره</span><b>'+fmt(g.increase,g.currency)+'</b></div><div class="card"><span>جمع کاهش حساب دوره</span><b>'+fmt(g.decrease,g.currency)+'</b></div></div><div class="summary">'+paymentSummary+'</div><div class="card"><span>مانده فعلی</span><b>'+balanceText+'</b></div><div class="table-wrap"><table><thead><tr><th>شماره</th><th>تاریخ</th><th>تفصیل</th><th>شماره سند</th><th>روش پرداخت</th><th>شماره حواله</th><th>افزایش حساب</th><th>کاهش حساب</th><th>مانده</th></tr></thead><tbody>'+body+'</tbody><tfoot><tr><th colspan="6">جمع دوره</th><th>'+fmt(g.increase,g.currency)+'</th><th>'+fmt(g.decrease,g.currency)+'</th><th>'+balanceText+'</th></tr></tfoot></table></div><footer class="foot">DAWA HISAB PRO · با تشکر از همکاری شما</footer></main><script>window.onload=function(){if('+shouldPrint+')window.print()}</script></body></html>')
    w.document.close()
  }

  function openReport(shouldPrint=false){
    const w=window.open('','_blank')
    if(!w){alert('اجازه بازشدن پنجره جدید را بدهید.');return}
    const sections=report.groups.map(g=>{
      const supplier=g.party?.party_type==='supplier'
      const sign=supplier?-1:1
      const opening=report.balances[g.party.id+'|'+g.currency]-sign*(g.debit-g.credit)
      let running=opening
      const body=g.rows.map((x,i)=>{
        running+=sign*(Number(x.debit||0)-Number(x.credit||0))
        const label=({sale:'فروش',purchase:'خریداری',purchase_return:'برگشت از خرید',sales_return:'برگشت از فروش',customer_payment:'دریافت از مشتری',supplier_payment:'پرداخت به فروشنده',initial_customer_payment:'دریافت اولیه هنگام فروش',initial_supplier_payment:'پرداخت اولیه هنگام خرید',opening_balance:'موجودی اول دوره'})[x.entry_type]||x.entry_type||'معامله'
        const increase=supplier?Number(x.credit||0):Number(x.debit||0)
        const decrease=supplier?Number(x.debit||0):Number(x.credit||0)
        return '<tr><td>'+(i+1)+'</td><td>'+safe(String(x.entry_date||'').slice(0,10))+'</td><td>'+safe(label)+'</td><td>'+safe(x.reference_no||'—')+'</td><td>'+safe(x.payment_method||'—')+'</td><td>'+safe(x.transfer_number||'—')+'</td><td>'+fmt(increase,g.currency)+'</td><td>'+fmt(decrease,g.currency)+'</td><td><b>'+fmt(Math.abs(running),g.currency)+(running>=0?' طلب دواخانه':' پیش‌پرداخت')+'</b></td></tr>'
      }).join('')
      return '<section class="party-page"><h3>'+safe(g.party?.name||'طرف حساب')+' · '+safe(g.currency)+'</h3><table><thead><tr><th>شماره</th><th>تاریخ</th><th>تفصیل</th><th>شماره سند</th><th>روش پرداخت</th><th>شماره حواله</th><th>افزایش حساب</th><th>کاهش حساب</th><th>مانده</th></tr></thead><tbody>'+body+'</tbody><tfoot><tr><th colspan="6">جمع دوره</th><th>'+fmt(g.increase,g.currency)+'</th><th>'+fmt(g.decrease,g.currency)+'</th><th>'+fmt(Math.abs(report.balances[g.party.id+'|'+g.currency]),g.currency)+(report.balances[g.party.id+'|'+g.currency]>=0?(supplier?' باقی پرداختی به فروشنده':' طلب دواخانه'):(supplier?' طلب از فروشنده':' پیش‌پرداخت مشتری'))+'</th></tr></tfoot></table></section>'
    }).join('')
    w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>صورت‌حساب مشتریان و فروشندگان</title><style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font-family:Tahoma,Arial,sans-serif;color:#172033;font-size:11px}.top{border-bottom:3px solid #243b63;padding-bottom:13px;margin-bottom:18px}.brand{color:#64748b}.title{font-size:22px;font-weight:bold;margin:8px 0}.period{background:#f3f6fb;padding:10px;margin:14px 0}h3{color:#243b63;margin:22px 0 8px}table{width:100%;border-collapse:collapse;margin-bottom:18px}th{background:#243b63;color:white;padding:8px;text-align:right}td{border:1px solid #d8dee9;padding:7px;text-align:right}tfoot th{background:#e9eef6;color:#172033}.summary{border:1px solid #cbd5e1;padding:10px;margin:12px 0;display:flex;gap:25px;flex-wrap:wrap}.foot{border-top:1px solid #d8dee9;padding-top:9px;margin-top:25px;color:#64748b}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}.party-page{break-after:page;page-break-after:always}.party-page:last-of-type{break-after:auto;page-break-after:auto}}</style></head><body><header class="top"><div class="brand">DAWA HISAB PRO · حسابداری دواخانه</div><div class="title">صورت‌حساب مشتریان و فروشندگان</div><div>گزارش گردش حساب طرف حساب‌ها</div></header><div class="period">از تاریخ: '+safe(from)+' &nbsp; الی: '+safe(to)+(selectedParty?' &nbsp; · &nbsp; '+safe(selectedParty.name):'')+'</div>'+sections+'<footer class="foot">DAWA HISAB PRO · گزارش چاپی A4</footer><script>window.onload=function(){if('+shouldPrint+')window.print()}<\\/script></body></html>')
    w.document.close()
  }

  return <div className="stack">
    <style>{`.pl-filters{display:flex;gap:12px;align-items:end;flex-wrap:wrap;margin:14px 0}.pl-filters label{display:flex;flex-direction:column;gap:6px;font-size:13px;color:#475569}.pl-filters input,.pl-filters select{border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;background:white;color:#172033}.pl-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:16px 0}.pl-card{border:1px solid #e2e8f0;border-radius:12px;padding:14px;background:#fff;min-width:0}.pl-card span{display:block;color:#64748b;font-size:12px;margin-bottom:8px}.pl-card strong{font-size:18px;overflow-wrap:anywhere}.pl-note{background:#f8fafc;border:1px solid #e2e8f0;padding:12px;border-radius:9px;color:#475569;font-size:12px;line-height:1.9;margin-top:14px}@media(max-width:760px){.pl-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.pl-card strong{font-size:15px}}`}</style>
    <div className="panel">
      <div className="panel-head"><div><h3>گزارش گردش حساب مشتریان و فروشندگان</h3><p>طلب دواخانه، پیش‌پرداخت‌ها و تمام معاملات ثبت‌شده در شعبه</p></div><div className="head-actions"><button className="outline" onClick={()=>openReport(false)} disabled={!report.groups.length}><Eye size={15}/> نمایش</button><button className="outline" onClick={()=>openReport(true)} disabled={!report.groups.length}><Printer size={15}/> چاپ A4</button><button className="outline" onClick={load} disabled={busy}><RefreshCw size={15}/> تازه‌سازی</button></div></div>
      <div className="pl-filters">
        <label>شعبه<select value={reportBranchId} onChange={e=>setReportBranchId(e.target.value)}><option value="">تمام شعبه‌های مجاز</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label>جستجوی طرف حساب<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="نام یا شماره تماس"/></label>
        <label>انتخاب طرف حساب<select value={partyId} onChange={e=>setPartyId(e.target.value)}><option value="">تمام مشتریان و فروشندگان</option>{parties.map(p=><option key={p.id} value={p.id}>{p.name} · {p.party_type==='supplier'?'فروشنده':'مشتری'}</option>)}</select></label>
        <label>از تاریخ<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
        <label>الی تاریخ<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
      </div>
      {error&&<div className="error">{error}</div>}
      {busy&&!rows.length&&<div className="empty">در حال بارگذاری گردش حساب...</div>}
      <div className="pl-cards">
        {Object.entries(totals).flatMap(([currency,t])=>[
          <div className="pl-card" key={currency+'-receivable'}><span>طلب از مشتریان · {currency}</span><strong>{fmt(t.customerReceivable,currency)}</strong></div>,
          <div className="pl-card" key={currency+'-payable'}><span>بدهی به فروشندگان · {currency}</span><strong>{fmt(t.supplierPayable,currency)}</strong></div>,
          <div className="pl-card" key={currency+'-customer-advance'}><span>پیش‌پرداخت مشتریان · {currency}</span><strong>{fmt(t.customerAdvance,currency)}</strong></div>,
          <div className="pl-card" key={currency+'-supplier-advance'}><span>پیش‌پرداخت به فروشندگان · {currency}</span><strong>{fmt(t.supplierAdvance,currency)}</strong></div>
        ])}
        <div className="pl-card"><span>تعداد معاملات در دوره</span><strong>{report.periodCount}</strong></div>
      </div>
      <div className="table-wrap"><table><thead><tr><th>طرف حساب</th><th>نوع</th><th>ارز</th><th>افزایش حساب دوره</th><th>کاهش حساب دوره</th><th>تفکیک پرداخت‌ها</th><th>مانده کل</th><th>عملیات</th></tr></thead><tbody>
        {report.groups.map((g,i)=>{const balance=report.balances[g.party.id+'|'+g.currency]||0;return <tr key={g.party.id+'|'+g.currency}><td><b>{g.party?.name||'—'}</b></td><td>{g.party?.party_type==='supplier'?'فروشنده':'مشتری'}</td><td>{g.currency}</td><td>{fmt(g.increase,g.currency)}</td><td>{fmt(g.decrease,g.currency)}</td><td>{Object.entries(g.methodTotals||{}).map(([m,v])=>m+': '+fmt(v,g.currency)).join(' · ')||'—'}</td><td><b>{fmt(Math.abs(balance),g.currency)} {g.party?.party_type==='supplier'?(balance>=0?'باقی پرداختی به فروشنده':'طلب از فروشنده'):(balance>=0?'طلب دواخانه':'پیش‌پرداخت مشتری')}</b></td><td><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><button className="outline small" onClick={()=>openPartyStatement(g)}><Eye size={13}/> نمایش</button><button className="outline small" onClick={()=>openPartyStatement(g,true)}><Printer size={13}/> چاپ</button><button className="outline small" style={{color:'#15803d',borderColor:'#86efac'}} onClick={()=>setWhatsAppTarget(g)}><MessageCircle size={13}/> ارسال با واتساپ</button></div></td></tr>})}
        {!report.groups.length&&<tr><td colSpan="8">برای این بازه معامله‌ای ثبت نشده است.</td></tr>}
      </tbody></table></div>
      <div className="pl-note">در حساب مشتری، افزایش حساب نشان‌دهندهٔ فروش و کاهش حساب نشان‌دهندهٔ پول دریافت‌شده است. در حساب فروشنده، افزایش حساب نشان‌دهندهٔ خرید و کاهش حساب نشان‌دهندهٔ پول پرداخت‌شده است. ارزهای مختلف جداگانه محاسبه می‌شوند و با هم جمع نمی‌گردند.</div>
    </div>
    {whatsAppTarget&&<div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setWhatsAppTarget(null)}}><section className="modal"><header className="modal-head"><h3>ارسال صورت‌حساب با واتساپ</h3><button className="icon-btn" onClick={()=>setWhatsAppTarget(null)}>×</button></header><p style={{margin:'0 0 14px',color:'#64748b'}}>نوع پیام برای {whatsAppTarget.party?.name||'طرف حساب'} را انتخاب کنید:</p><div style={{display:'grid',gap:9}}><button className="outline" onClick={()=>{sendCustomerWhatsApp(whatsAppTarget,'summary');setWhatsAppTarget(null)}}>جمع باقی حساب</button><button className="outline" onClick={()=>{sendCustomerWhatsApp(whatsAppTarget,'receipts');setWhatsAppTarget(null)}}>رسیدها</button><button className="outline" onClick={()=>{sendCustomerWhatsApp(whatsAppTarget,'balance');setWhatsAppTarget(null)}}>صرف باقی</button><button className="outline" onClick={()=>setWhatsAppTarget(null)}>لغو</button></div></section></div>}
  </div>
}
