import { useEffect, useMemo, useState } from 'react'
import { RefreshCw, Printer, Eye, Search, Package, CalendarDays, AlertTriangle } from 'lucide-react'
import { supabase } from './supabase'

const fmt = n => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(n || 0))
const today = () => { const d=new Date(); return new Date(d.getFullYear(),d.getMonth(),d.getDate()) }
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))

export default function StockReports({ orgId, branchId, warehouses=[], products=[], onRefresh }) {
  const [tab,setTab]=useState('stock')
  const [stockRows,setStockRows]=useState([])
  const [batchRows,setBatchRows]=useState([])
  const [valuationRows,setValuationRows]=useState([])
  const [usdRate,setUsdRate]=useState('')
  const [search,setSearch]=useState('')
  const [loading,setLoading]=useState(false)
  const [error,setError]=useState('')
  const [preview,setPreview]=useState(false)
  const [expiryMonths,setExpiryMonths]=useState('3')

  async function load() {
    if(!orgId || !branchId) return
    setLoading(true); setError('')
    const [stockResult,batchResult,valuationResult]=await Promise.all([
      supabase.from('current_stock').select('warehouse_id,product_id,quantity').eq('org_id',orgId).eq('branch_id',branchId),
      supabase.from('batch_stock').select('batch_id,warehouse_id,product_id,batch_number,expiry_date,quantity:current_quantity').eq('org_id',orgId).eq('branch_id',branchId).gt('current_quantity',0).order('expiry_date',{ascending:true}),
      supabase.from('stock_valuation').select('batch_id,warehouse_id,product_id,batch_number,expiry_date,current_quantity,layer_quantity,inventory_value_afn,value_complete,unvalued_movement_count,layer_count').eq('org_id',orgId).eq('branch_id',branchId).gt('current_quantity',0)
    ])
    if(stockResult.error || batchResult.error || valuationResult.error) {
      setError(stockResult.error?.message || batchResult.error?.message || valuationResult.error?.message || 'بارگذاری گزارش انجام نشد.')
    } else {
      setStockRows(stockResult.data||[])
      setBatchRows(batchResult.data||[])
      setValuationRows(valuationResult.data||[])
    }
    setLoading(false)
  }
  useEffect(()=>{load()},[orgId,branchId])

  const productMap=useMemo(()=>new Map(products.map(p=>[p.id,p])),[products])
  const warehouseMap=useMemo(()=>new Map(warehouses.map(w=>[w.id,w])),[warehouses])
  const stockMap=useMemo(()=>{
    const map=new Map()
    for(const row of stockRows) map.set(row.warehouse_id+'|'+row.product_id,Number(row.quantity||0))
    return map
  },[stockRows])
  const stockReport=useMemo(()=>{
    const rows=[]
    for(const warehouse of warehouses) for(const product of products) {
      const quantity=stockMap.get(warehouse.id+'|'+product.id)||0
      rows.push({product,warehouse,quantity,min:Number(product.min_stock||0)})
    }
    return rows.filter(r=>(r.product.name+' '+r.warehouse.name).toLowerCase().includes(search.toLowerCase()))
  },[warehouses,products,stockMap,search])
  const lowReport=useMemo(()=>{
    const byProduct=new Map()
    for(const row of stockReport){
      const current=byProduct.get(row.product.id)||{...row,quantity:0,warehouse:{id:'all',name:'تمام گدام‌ها'}}
      current.quantity+=Number(row.quantity||0)
      byProduct.set(row.product.id,current)
    }
    return [...byProduct.values()].filter(row=>row.quantity<=row.min)
  },[stockReport])
  const expiryReport=useMemo(()=>{
    const now=today()
    const horizon=new Date(now)
    horizon.setMonth(horizon.getMonth()+Number(expiryMonths))
    const maxDays=Math.ceil((horizon-now)/86400000)
    return batchRows.map(b=>{
      const product=productMap.get(b.product_id)
      const warehouse=warehouseMap.get(b.warehouse_id)
      const expiry=b.expiry_date ? new Date(b.expiry_date+'T00:00:00') : null
      const days=expiry ? Math.ceil((expiry-now)/86400000) : null
      return {...b,product,warehouse,days}
    }).filter(r=>r.product && r.expiry_date && r.days<=maxDays && (r.product.name+' '+(r.batch_number||'')+' '+(r.warehouse?.name||'')).toLowerCase().includes(search.toLowerCase()))
  },[batchRows,productMap,warehouseMap,search,expiryMonths])

  const valuationReport=useMemo(()=>valuationRows.map(r=>({...r,product:productMap.get(r.product_id),warehouse:warehouseMap.get(r.warehouse_id)})).filter(r=>r.product && r.warehouse && (r.product.name+' '+(r.batch_number||'')+' '+r.warehouse.name).toLowerCase().includes(search.toLowerCase())),[valuationRows,productMap,warehouseMap,search])
  const rows = tab==='stock' ? stockReport.filter(r=>r.quantity>0) : tab==='expiry' ? expiryReport : tab==='valuation' ? valuationReport : lowReport
  const title = tab==='stock' ? 'گزارش موجودی گدام' : tab==='expiry' ? 'گزارش تاریخ انقضای اجناس' : tab==='valuation' ? 'گزارش ارزش موجودی اجناس' : 'گزارش اجناس کم‌موجود و تمام‌شده'
  const columns = tab==='valuation'
    ? ['شماره','اسم جنس','گدام','شماره بچ','مقدار باقی','بهای فی واحد (AFN)','ارزش موجودی (AFN)','ارزش (USD)','وضعیت']
    : tab==='stock'
      ? ['شماره','اسم جنس','گدام','موجودی','حداقل موجودی','وضعیت']
      : tab==='expiry'
        ? ['شماره','اسم جنس','گدام','شماره بچ','تاریخ انقضا','روزهای باقی‌مانده','مقدار باقی','وضعیت']
        : ['شماره','اسم جنس','گدام','موجودی','حداقل موجودی','وضعیت']
  const rate=Number(usdRate)
  const totalValuationAfn=valuationReport.filter(r=>r.value_complete).reduce((sum,r)=>sum+Number(r.inventory_value_afn||0),0)
  const totalValuationUsd=rate>0?totalValuationAfn/rate:null
  const incompleteValuations=valuationReport.filter(r=>!r.value_complete).length
  const warehouseValuationSummary=useMemo(()=>{
    const grouped=new Map()
    for(const row of valuationRows){
      const warehouse=warehouseMap.get(row.warehouse_id)
      if(!warehouse) continue
      const current=grouped.get(warehouse.id)||{id:warehouse.id,name:warehouse.name,value:0,batches:0,incomplete:0}
      if(row.value_complete){current.value+=Number(row.inventory_value_afn||0);current.batches+=1}
      else current.incomplete+=1
      grouped.set(warehouse.id,current)
    }
    return [...grouped.values()].sort((a,b)=>a.name.localeCompare(b.name))
  },[valuationRows,warehouseMap])
  const tableRows = rows.map((r,i)=>tab==='valuation'
    ? [i+1,r.product?.name,r.warehouse?.name||'—',r.batch_number||'—',fmt(r.current_quantity),r.value_complete?fmt(Number(r.inventory_value_afn||0)/Number(r.current_quantity||1)):'—',r.value_complete?fmt(r.inventory_value_afn):'نیازمند بررسی',r.value_complete&&rate>0?fmt(Number(r.inventory_value_afn||0)/rate):'—',r.value_complete?'محاسبه‌شده':'نیازمند بررسی']
    : tab==='expiry'
      ? [i+1,r.product?.name,r.warehouse?.name||'—',r.batch_number||'—',r.expiry_date,r.days<0?'گذشته از انقضا: '+fmt(Math.abs(r.days))+' روز':fmt(r.days)+' روز',fmt(r.quantity),r.days<0?'منقضی‌شده':'در انتظار انقضا']
      : [i+1,r.product.name,r.warehouse.name,fmt(r.quantity),fmt(r.min),r.quantity<=0?'تمام‌شده':r.quantity<=r.min?'کم‌موجود':'موجود'])

  function openReport(printNow=false) {
    const w=window.open('','_blank')
    if(!w){alert('اجازه بازشدن پنجره نمایش و چاپ را بدهید.');return}
    const body=tableRows.map(row=>'<tr>'+row.map(cell=>'<td>'+esc(cell)+'</td>').join('')+'</tr>').join('')
    const valuationFooter=tab==='valuation'?'<tr class="total-row"><th colspan="6">جمع کل ارزش موجودی</th><th>'+esc(fmt(totalValuationAfn))+' AFN</th><th>'+esc(totalValuationUsd===null?'—':fmt(totalValuationUsd)+' USD')+'</th><th></th></tr>':''
    const html='<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>@page{size:A4 landscape;margin:14mm}body{font-family:Arial,sans-serif;color:#172033;padding:8px}h2{text-align:center;margin:0 0 8px}.meta{text-align:center;color:#555;margin-bottom:18px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #aab2bf;padding:8px;text-align:right;font-size:12px}th{background:#eef2f7}.total-row th{background:#e5eaf1;font-weight:bold}.sum{margin-top:14px;text-align:left;font-weight:bold}</style></head><body><h2>'+esc(title)+'</h2><div class="meta">تاریخ گزارش: '+esc(new Date().toLocaleDateString('en-GB'))+'</div><table><thead><tr>'+columns.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+body+valuationFooter+'</tbody></table><div class="sum">تعداد ردیف‌ها: '+rows.length+'</div><script>window.onload=function(){'+(printNow?'window.print();':'')+'}<\\/script></body></html>'
    w.document.write(html);w.document.close()
  }

  return <div className="panel">
    <div className="panel-head"><div><h3>گزارش موجودی و انقضای اجناس</h3><p>گزارش تمام گدام‌های این شعبه</p></div><div className="head-actions"><button className="outline" onClick={load} disabled={loading}><RefreshCw size={15}/> تازه‌سازی</button><button className="outline" onClick={()=>openReport(false)}><Eye size={15}/> نمایش</button><button className="primary" onClick={()=>openReport(true)}><Printer size={15}/> چاپ A4</button></div></div>
    <div className="head-actions" style={{flexWrap:'wrap',marginBottom:16}}>
      <button className={tab==='stock'?'primary':'outline'} onClick={()=>setTab('stock')}><Package size={15}/> موجودی تمام گدام‌ها</button>
      <button className={tab==='expiry'?'primary':'outline'} onClick={()=>setTab('expiry')}><CalendarDays size={15}/> تاریخ انقضا</button>
      <button className={tab==='low'?'primary':'outline'} onClick={()=>setTab('low')}><AlertTriangle size={15}/> کم‌موجود / تمام‌شده</button>
      <button className={tab==='valuation'?'primary':'outline'} onClick={()=>setTab('valuation')}><Package size={15}/> ارزش موجودی</button>
    </div>
    <div className="search-box" style={{maxWidth:420,marginBottom:14}}><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="جستجوی جنس، گدام یا شماره بچ..."/></div>
    {error&&<div className="alert error">{error}</div>}
    {loading&&<p>در حال بارگذاری گزارش...</p>}
    {!loading&&tab==='expiry'&&<div style={{marginBottom:16}}><div style={{fontWeight:600,marginBottom:9}}>بازه گزارش تاریخ انقضا — فقط یک گزینه را انتخاب کنید:</div><div className="head-actions" style={{flexWrap:'wrap',gap:10}}>{['3','6','9','12'].map(month=><button key={month} type="button" aria-pressed={expiryMonths===month} className={expiryMonths===month?'primary':'outline'} onClick={()=>setExpiryMonths(month)} style={{minWidth:112}}>{expiryMonths===month?'✓ انتخاب‌شده':'□'}　{month==='3'?'۳':month==='6'?'۶':month==='9'?'۹':'۱۲'} ماه</button>)}</div></div>}
    {!loading&&tab==='valuation'&&<div className="panel" style={{marginBottom:14}}><div className="form-grid"><label>نرخ یک دالر به افغانی<input type="number" min="0.01" step="0.01" value={usdRate} onChange={e=>setUsdRate(e.target.value)} placeholder="نرخ امروز را وارد کنید"/></label></div><div className="stats-grid" style={{marginTop:12}}><div className="stat-card"><span>ارزش موجودی به افغانی</span><strong>{fmt(totalValuationAfn)} AFN</strong></div><div className="stat-card"><span>ارزش معادل به دالر</span><strong>{totalValuationUsd===null?'نرخ را وارد کنید':fmt(totalValuationUsd)+' USD'}</strong></div><div className="stat-card"><span>بچ‌های نیازمند بررسی</span><strong>{incompleteValuations}</strong></div></div><div className="warehouse-low-stock" style={{marginTop:14}}><h4>ارزش موجودی به تفکیک گدام‌ها</h4><div className="financial-grid">{warehouseValuationSummary.map(w=><div key={w.id}><span>{w.name}</span><strong>{fmt(w.value)} AFN</strong><small>{rate>0?fmt(w.value/rate)+' USD · ':''}{w.batches} بچ محاسبه‌شده{w.incomplete?' · '+w.incomplete+' بچ نیازمند بررسی':''}</small></div>)}</div></div><p className="muted">ارزش بر اساس بهای خرید هر لایه و نرخ ثبت‌شده در سند خرید محاسبه می‌شود؛ برگشت فروش قابل فروش دوباره نیز در محاسبه منظور شده است. جمع هر گدام و مجموع تمام گدام‌ها در همین گزارش نمایش داده می‌شود.</p></div>}
    {!loading&&<><div className="panel-head"><div><h3>{title}</h3><p>{tab==='stock' ? new Set(rows.map(r=>r.product.id)).size+' جنس دارای موجودی' : rows.length+' ردیف'}{tab==='expiry'?' · بازه '+expiryMonths+' ماه آینده':''}</p></div></div><div className="table-wrap"><table><thead><tr>{columns.map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{tableRows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody>{tab==='valuation'&&<tfoot><tr><th colSpan={6}>جمع کل ارزش موجودی</th><th>{fmt(totalValuationAfn)} AFN</th><th>{totalValuationUsd===null?'—':fmt(totalValuationUsd)+' USD'}</th><th>—</th></tr></tfoot>}</table>{!rows.length&&<div className="empty"><Package size={26}/><span>{tab==='expiry'?'بچ دارای تاریخ انقضای موجود پیدا نشد.':'معلوماتی برای نمایش پیدا نشد.'}</span></div>}</div></>}
    {preview&&<div className="alert">نمایش گزارش آماده است.</div>}
  </div>
}
