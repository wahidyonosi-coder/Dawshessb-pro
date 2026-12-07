import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { CalendarDays, RefreshCw, Printer, Eye, TrendingUp, TrendingDown, Wallet } from 'lucide-react'

const today = () => {
  const d = new Date()
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')
}
const firstDay = () => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-01' }
const nextDate = value => { const [y,m,d]=value.split('-').map(Number); return new Date(Date.UTC(y,m-1,d+1)).toISOString().slice(0,10) }
const fmt = (n,c='AFN') => new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))+' '+c
const totalOf = (rows, key='total') => (rows||[]).reduce((s,x)=>s+Number(x[key]||0),0)

export default function ProfitLoss({orgId,branchId}) {
  const [from,setFrom]=useState('')
  const [to,setTo]=useState(today())
  const [data,setData]=useState(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')

  const load = useCallback(async () => {
    if(!orgId||!branchId||!from)return
    if(from>to){setError('تاریخ آغاز نمی‌تواند بعد از تاریخ ختم باشد.');return}
    setBusy(true);setError('')
    try {
      const [salesRes,salesReturnsRes,purchaseReturnsRes,expensesRes] = await Promise.all([
        supabase.from('sales').select('id,total,currency,exchange_rate,sale_date').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').gte('sale_date',from).lte('sale_date',to),
        supabase.from('sales_returns').select('id,sale_id,total,return_date').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').gte('return_date',from+'T00:00:00+04:30').lt('return_date',nextDate(to)+'T00:00:00+04:30'),
        supabase.from('purchase_returns').select('id,purchase_id,total,return_date').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').gte('return_date',from+'T00:00:00+04:30').lt('return_date',nextDate(to)+'T00:00:00+04:30'),
        supabase.from('expenses').select('id,expense_date,category,amount,currency,exchange_rate').eq('org_id',orgId).eq('branch_id',branchId).gte('expense_date',from).lte('expense_date',to)
      ])
      for(const r of [salesRes,salesReturnsRes,purchaseReturnsRes,expensesRes])if(r.error)throw r.error
      const sales=salesRes.data||[], salesReturns=salesReturnsRes.data||[], purchaseReturns=purchaseReturnsRes.data||[], expenses=expensesRes.data||[]
      const saleIds=sales.map(x=>x.id), returnIds=salesReturns.map(x=>x.id)
      const missingSaleIds=[...new Set(salesReturns.map(x=>x.sale_id).filter(id=>id&&!saleIds.includes(id)))]
      let oldSales=[]
      if(missingSaleIds.length){
        const {data:d,error:e}=await supabase.from('sales').select('id,currency,exchange_rate').in('id',missingSaleIds)
        if(e)throw e
        oldSales=d||[]
      }
      const allSales=[...sales,...oldSales]
      const allSaleIds=allSales.map(x=>x.id)
      let saleItems=[], allocations=[], saleReturnItems=[], returnPurchases=[], allocationPurchaseItems=[], costPurchases=[]
      if(allSaleIds.length){
        const {data:d,error:e}=await supabase.from('sale_items').select('id,sale_id,quantity').in('sale_id',allSaleIds)
        if(e)throw e
        saleItems=d||[]
        if(saleItems.length){
          const {data:a,error:ae}=await supabase.from('stock_allocations').select('sale_item_id,purchase_item_id,batch_id,quantity,unit_cost').eq('branch_id',branchId).in('sale_item_id',saleItems.map(x=>x.id))
          if(ae)throw ae
          allocations=a||[]
        }
      }
      if(returnIds.length){
        const {data:d,error:e}=await supabase.from('sales_return_items').select('return_id,sale_item_id,batch_id,quantity,disposition').in('return_id',returnIds)
        if(e)throw e
        saleReturnItems=d||[]
      }
      const allocationPurchaseItemIds=[...new Set(allocations.map(x=>x.purchase_item_id).filter(Boolean))]
      if(allocationPurchaseItemIds.length){
        const {data:d,error:e}=await supabase.from('purchase_items').select('id,purchase_id').in('id',allocationPurchaseItemIds)
        if(e)throw e
        allocationPurchaseItems=d||[]
      }
      const returnPurchaseIds=[...new Set(purchaseReturns.map(x=>x.purchase_id).filter(Boolean))]
      const costPurchaseIds=[...new Set(allocationPurchaseItems.map(x=>x.purchase_id).filter(Boolean))]
      const allPurchaseIds=[...new Set([...returnPurchaseIds,...costPurchaseIds])]
      if(allPurchaseIds.length){
        const {data:d,error:e}=await supabase.from('purchases').select('id,currency,exchange_rate').in('id',allPurchaseIds)
        if(e)throw e
        returnPurchases=d||[]
        costPurchases=d||[]
      }
      const allocatedQtyBySaleItem=new Map()
      allocations.forEach(x=>allocatedQtyBySaleItem.set(x.sale_item_id,(allocatedQtyBySaleItem.get(x.sale_item_id)||0)+Number(x.quantity||0)))
      // Only sales created inside the selected period are tested for missing FIFO cost.
      // Older invoices are loaded solely to value returns made during this period.
      const periodSaleIdSet=new Set(saleIds)
      const uncostedItems=saleItems.filter(item=>periodSaleIdSet.has(item.sale_id)&&(allocatedQtyBySaleItem.get(item.id)||0)+0.000001<Number(item.quantity||0))
      const uncostedQuantity=uncostedItems.reduce((sum,item)=>sum+Math.max(0,Number(item.quantity||0)-(allocatedQtyBySaleItem.get(item.id)||0)),0)
      const saleById=new Map(allSales.map(x=>[x.id,x]))
      const purchaseById=new Map(costPurchases.map(x=>[x.id,x]))
      const purchaseItemById=new Map(allocationPurchaseItems.map(x=>[x.id,x]))
      const groups={}
      const group=(currency)=>groups[currency||'AFN']||(groups[currency||'AFN']={currency:currency||'AFN',sales:0,returns:0,netSales:0,cost:0,returnedCost:0,netCost:0,gross:0,salesAfn:0,returnsAfn:0,costAfn:0,returnedCostAfn:0,grossAfn:0})
      sales.forEach(x=>{const g=group(x.currency);const rate=x.currency==='USD'?Number(x.exchange_rate||1):1;g.sales+=Number(x.total||0);g.salesAfn+=Number(x.total||0)*rate})
      salesReturns.forEach(x=>{const sale=saleById.get(x.sale_id);const currency=sale?.currency||'AFN';const rate=currency==='USD'?Number(sale?.exchange_rate||1):1;const g=group(currency);g.returns+=Number(x.total||0);g.returnsAfn+=Number(x.total||0)*rate})
      const saleItemById=new Map(saleItems.map(x=>[x.id,x]))
      const itemCostAfn=new Map()
      const itemBatchCostAfn=new Map()
      allocations.forEach(x=>{
        const item=saleItemById.get(x.sale_item_id), purchaseItem=purchaseItemById.get(x.purchase_item_id), purchase=purchaseById.get(purchaseItem?.purchase_id)
        const purchaseRate=purchase?.currency==='USD'?Number(purchase.exchange_rate||1):1
        const allocatedQuantity=Number(x.quantity||0)
        const cost=allocatedQuantity*Number(x.unit_cost||0)*purchaseRate
        if(item){
          itemCostAfn.set(item.id,(itemCostAfn.get(item.id)||0)+cost)
          if(x.batch_id){
            const key=item.id+'|'+x.batch_id
            const previous=itemBatchCostAfn.get(key)||{cost:0,quantity:0}
            itemBatchCostAfn.set(key,{cost:previous.cost+cost,quantity:previous.quantity+allocatedQuantity})
          }
          const sale=saleById.get(item.sale_id)
          // Historical sale allocations are needed to calculate returned cost,
          // but must not be counted as current-period cost of goods sold.
          if(periodSaleIdSet.has(item.sale_id)){
            const saleRate=sale?.currency==='USD'?Number(sale.exchange_rate||1):1
            const g=group(sale?.currency);g.costAfn+=cost;g.cost+=cost/saleRate
          }
        }
      })
      saleReturnItems.filter(x=>x.disposition==='restock').forEach(x=>{
        const item=saleItemById.get(x.sale_item_id), sale=saleById.get(item?.sale_id)
        if(!item||!sale)return
        const batchCost=x.batch_id?itemBatchCostAfn.get(item.id+'|'+x.batch_id):null
        const totalCost=batchCost?.cost??itemCostAfn.get(item.id)??0
        const costQuantity=batchCost?.quantity??Number(item.quantity||0)
        const averageCostAfn=costQuantity>0?totalCost/costQuantity:0
        const returnedAfn=Number(x.quantity||0)*averageCostAfn
        const rate=sale.currency==='USD'?Number(sale.exchange_rate||1):1
        const g=group(sale.currency);g.returnedCostAfn+=returnedAfn;g.returnedCost+=returnedAfn/rate
      })
      const uncostedCurrencies=new Set(uncostedItems.map(item=>saleById.get(item.sale_id)?.currency||'AFN'))
      Object.values(groups).forEach(g=>{g.netSales=g.sales-g.returns;g.netCost=Math.max(0,g.cost-g.returnedCost);g.gross=uncostedCurrencies.has(g.currency)?null:g.netSales-g.netCost;g.grossAfn=g.salesAfn-g.returnsAfn-g.costAfn+g.returnedCostAfn})
      const expenseGroups={}
      expenses.forEach(x=>{const currency=x.currency||'AFN';const rate=currency==='USD'?Number(x.exchange_rate||1):1;expenseGroups[currency]=(expenseGroups[currency]||0)+Number(x.amount||0);})
      const expenseTotalAfn=expenses.reduce((sum,x)=>sum+Number(x.amount||0)*(x.currency==='USD'?Number(x.exchange_rate||1):1),0)
      const purchaseCurrency=new Map(returnPurchases.map(x=>[x.id,x.currency||'AFN']))
      const purchaseReturnGroups={}
      purchaseReturns.forEach(x=>{const currency=purchaseCurrency.get(x.purchase_id)||'AFN';purchaseReturnGroups[currency]=(purchaseReturnGroups[currency]||0)+Number(x.total||0)})
      const grossAfn=Object.values(groups).reduce((sum,g)=>sum+g.grossAfn,0)
      const foreignCurrencies=Object.keys(groups).filter(c=>c!=='AFN'&&(groups[c].sales||groups[c].returns||groups[c].cost))
      setData({groups:Object.values(groups).sort((a,b)=>a.currency==='AFN'?-1:b.currency==='AFN'?1:a.currency.localeCompare(b.currency)),expenses,expenseGroups:Object.entries(expenseGroups).map(([currency,amount])=>({currency,amount})),expenseTotalAfn,netSalesAfn:Object.values(groups).reduce((sum,g)=>sum+g.salesAfn-g.returnsAfn,0),netCostAfn:Object.values(groups).reduce((sum,g)=>sum+g.costAfn-g.returnedCostAfn,0),grossAfn:uncostedItems.length?null:grossAfn,netAfn:uncostedItems.length?null:grossAfn-expenseTotalAfn,uncostedItems:uncostedItems.length,uncostedQuantity,hasForeign:foreignCurrencies.length>0,purchaseReturns,purchaseReturnGroups:Object.entries(purchaseReturnGroups).map(([currency,amount])=>({currency,amount})),from,to})
    } catch(e){setError(e?.message||'گزارش بارگذاری نشد.')}
    setBusy(false)
  },[orgId,branchId,from,to])

  useEffect(()=>{
    let active=true
    if(!orgId||!branchId){setFrom('');return ()=>{active=false}}
    setFrom('')
    const initializeRange=async()=>{
      try {
        const [sales,expenses,salesReturns,purchaseReturns]=await Promise.all([
          supabase.from('sales').select('sale_date').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').order('sale_date',{ascending:true}).limit(1),
          supabase.from('expenses').select('expense_date').eq('org_id',orgId).eq('branch_id',branchId).order('expense_date',{ascending:true}).limit(1),
          supabase.from('sales_returns').select('return_date').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').order('return_date',{ascending:true}).limit(1),
          supabase.from('purchase_returns').select('return_date').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').order('return_date',{ascending:true}).limit(1)
        ])
        for(const result of [sales,expenses,salesReturns,purchaseReturns])if(result.error)throw result.error
        const dates=[
          sales.data?.[0]?.sale_date,
          expenses.data?.[0]?.expense_date,
          salesReturns.data?.[0]?.return_date,
          purchaseReturns.data?.[0]?.return_date
        ].filter(Boolean).map(x=>String(x).slice(0,10)).sort()
        if(active)setFrom(dates[0]||firstDay())
      } catch(e) {
        if(active){setError(e?.message||'تاریخ شروع گزارش بارگذاری نشد.');setFrom(firstDay())}
      }
    }
    initializeRange()
    return ()=>{active=false}
  },[orgId,branchId])

  useEffect(()=>{load()},[load])

  const openReport=(shouldPrint=true)=>{
    if(!data)return
    const w=window.open('','_blank')
    if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
    const safe=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
    const rows=data.groups.map(g=>'<tr><td>'+safe(g.currency)+'</td><td>'+fmt(g.sales,g.currency)+'</td><td>'+fmt(g.returns,g.currency)+'</td><td>'+fmt(g.netSales,g.currency)+'</td><td>'+fmt(g.netCost,g.currency)+'</td><td>'+(g.gross===null?'محاسبه ناقص':fmt(g.gross,g.currency))+'</td></tr>').join('')
    const expenseRows=data.expenses.map((x,i)=>'<tr><td>'+(i+1)+'</td><td>'+safe(x.category)+'</td><td>'+safe(x.expense_date)+'</td><td>'+safe(x.currency||'AFN')+'</td><td>'+fmt(x.amount,x.currency||'AFN')+'</td><td>'+fmt(x.exchange_rate||1)+'</td></tr>').join('')
    const purchaseReturnRows=data.purchaseReturnGroups.map(x=>'<tr><td>'+safe(x.currency)+'</td><td>'+fmt(x.amount,x.currency)+'</td></tr>').join('')
    w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش سود و زیان</title><style>@page{size:A4 portrait;margin:14mm}*{box-sizing:border-box}body{font-family:Tahoma,Arial,sans-serif;color:#172033;font-size:11px}.top{border-bottom:3px solid #243b63;padding-bottom:14px;margin-bottom:20px}.brand{color:#64748b}.title{font-size:22px;font-weight:bold;margin:9px 0}.period{background:#f3f6fb;padding:10px;margin:15px 0}h3{margin:20px 0 9px;color:#243b63}table{width:100%;border-collapse:collapse;margin-bottom:16px}th{background:#243b63;color:#fff;padding:8px;text-align:right}td{border:1px solid #d8dee9;padding:8px;text-align:right}.net{border:2px solid #243b63;padding:12px;width:55%;margin:18px 0 0 auto;font-size:15px;font-weight:bold}.note{color:#64748b;line-height:1.8;margin-top:12px}.foot{border-top:1px solid #d8dee9;padding-top:10px;margin-top:28px;color:#64748b}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body><header class="top"><div class="brand">DAWA HISAB PRO · حسابداری دواخانه</div><div class="title">گزارش سود و زیان</div><div>گزارش مالی شعبه</div></header><div class="period">از تاریخ: '+safe(data.from)+' &nbsp;&nbsp; الی: '+safe(data.to)+'</div><h3>خلاصه فروش و سود ناخالص</h3><table><thead><tr><th>واحد پول</th><th>فروشات</th><th>برگشتی فروش</th><th>فروش خالص</th><th>بهای تمام‌شده</th><th>سود ناخالص</th></tr></thead><tbody>'+rows+'</tbody></table><h3>مصارف دواخانه</h3><table><thead><tr><th>شماره</th><th>نوع مصرف</th><th>تاریخ</th><th>ارز</th><th>مبلغ</th><th>نرخ به افغانی</th></tr></thead><tbody>'+expenseRows+'</tbody></table><div class="net">'+(data.netAfn===null?'سود خالص محاسبه نشد؛ هزینه FIFO برای '+safe(data.uncostedItems)+' قلم به‌طور کامل ثبت نیست.':(data.netAfn>=0?'سود خالص AFN: ':'زیان خالص AFN: ')+fmt(Math.abs(data.netAfn),'AFN'))+'</div><h3>برگشتی خرید (معلومات کنترولی)</h3><table><thead><tr><th>واحد پول</th><th>مبلغ برگشتی</th></tr></thead><tbody>'+purchaseReturnRows+'</tbody></table><p class="note">برگشتی خرید جداگانه به‌عنوان معلومات کنترولی ثبت شده و از سود دوباره کسر نشده است؛ بهای تمام‌شده از تخصیص واقعی FIFO محاسبه گردیده است. مصارف و بهای تمام‌شده با نرخ تبدیل ثبت‌شده در اسناد به افغانی محاسبه شده‌اند؛ ارقام فروش در جدول تفصیلی به ارز اصلی سند باقی می‌مانند.</p><footer class="foot">DAWA HISAB PRO · گزارش چاپی A4</footer><script>window.onload=function(){if('+shouldPrint+')window.print()}<\\/script></body></html>')
    w.document.close()
  }

    return <div className="stack">
    <style>{`
      .pl-filters{display:flex;gap:12px;align-items:end;flex-wrap:wrap;margin:14px 0}
      .pl-filters label{display:flex;flex-direction:column;gap:6px;font-size:13px;color:#475569}
      .pl-filters input{border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;background:white;color:#172033}
      .pl-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:16px 0}
      .pl-card{border:1px solid #e2e8f0;border-radius:12px;padding:14px;background:#fff;min-width:0}
      .pl-card span{display:block;color:#64748b;font-size:12px;margin-bottom:8px}
      .pl-card strong{font-size:18px;overflow-wrap:anywhere}
      .pl-note{background:#f8fafc;border:1px solid #e2e8f0;padding:12px;border-radius:9px;color:#475569;font-size:12px;line-height:1.9;margin-top:14px}
      @media(max-width:760px){.pl-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.pl-card strong{font-size:15px}}
      @media(max-width:420px){.pl-cards{grid-template-columns:1fr 1fr;gap:8px}.pl-card{padding:10px}}
    `}</style>
    <div className="panel">
      <div className="panel-head"><div><h3>گزارش سود و زیان دواخانه</h3><p>محاسبه بر اساس اسناد نهایی‌شده و مصارف ثبت‌شده</p></div><div className="head-actions"><button className="outline" onClick={()=>openReport(false)} disabled={!data}><Eye size={15}/> نمایش</button><button className="outline" onClick={()=>openReport(true)} disabled={!data}><Printer size={15}/> چاپ</button><button className="outline" onClick={load} disabled={busy}><RefreshCw size={15}/> تازه‌سازی</button></div></div>
      <div className="pl-filters"><label>از تاریخ<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>الی تاریخ<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
      {error&&<div className="error">{error}</div>}
      {busy&&!data&&<div className="empty">در حال محاسبه گزارش...</div>}
      {data&&<>
        <div className="pl-cards">
          <div className="pl-card"><span>فروشات خالص AFN</span><strong>{fmt(data.netSalesAfn)}</strong></div>
          <div className="pl-card"><span>بهای تمام‌شده اجناس فروخته‌شده</span><strong>{fmt(data.netCostAfn)}</strong></div>
          <div className="pl-card"><span>سود ناخالص AFN</span><strong>{data.grossAfn===null?'محاسبه ناقص':fmt(data.grossAfn)}</strong></div>
          <div className="pl-card"><span>مصارف تبدیل‌شده به افغانی</span><strong>{fmt(data.expenseTotalAfn)}</strong></div>
        </div>
        <div className="panel-head"><div><h3>تفصیل فروش و سود</h3><p>برگشتی فروش از فروشات کسر شده است.</p></div></div>
        <div className="table-wrap"><table><thead><tr><th>واحد پول</th><th>فروشات</th><th>برگشتی فروش</th><th>فروش خالص</th><th>بهای تمام‌شده</th><th>سود ناخالص</th></tr></thead><tbody>
          {data.groups.map(g=><tr key={g.currency}><td><b>{g.currency}</b></td><td>{fmt(g.sales,g.currency)}</td><td>{fmt(g.returns,g.currency)}</td><td>{fmt(g.netSales,g.currency)}</td><td>{fmt(g.netCost,g.currency)}</td><td><b>{g.gross===null?'محاسبه ناقص':fmt(g.gross,g.currency)}</b></td></tr>)}
          {!data.groups.length&&<tr><td colSpan="6">در این دوره فروش ثبت‌شده وجود ندارد.</td></tr>}
        </tbody></table></div>
        <div className="panel-head"><div><h3>مصارف دواخانه</h3><p>مجموع مصارف ثبت‌شده در همین دوره</p></div><strong>{fmt(data.expenseTotalAfn)}</strong></div>
        <div className="table-wrap"><table><thead><tr><th>شماره</th><th>نوع مصرف</th><th>تاریخ</th><th>ارز</th><th>مبلغ</th><th>نرخ به افغانی</th></tr></thead><tbody>{data.expenses.map((x,i)=><tr key={x.id}><td>{i+1}</td><td>{x.category}</td><td>{x.expense_date}</td><td>{x.currency||'AFN'}</td><td>{fmt(x.amount,x.currency||'AFN')}</td><td>{Number(x.exchange_rate||1).toLocaleString('en-US')}</td></tr>)}{!data.expenses.length&&<tr><td colSpan="6">در این دوره مصرف ثبت نشده است.</td></tr>}</tbody></table></div>
        <div className="panel-head"><div><h3>برگشتی خرید (معلومات کنترولی)</h3><p>مبلغ برگشتی بر اساس واحد پول</p></div><strong>{data.purchaseReturns.length} سند</strong></div>
        <div className="table-wrap"><table><thead><tr><th>واحد پول</th><th>مبلغ برگشتی</th></tr></thead><tbody>{data.purchaseReturnGroups.map(x=><tr key={x.currency}><td>{x.currency}</td><td><b>{fmt(x.amount,x.currency)}</b></td></tr>)}{!data.purchaseReturnGroups.length&&<tr><td colSpan="2">برگشتی خرید در این دوره ثبت نشده است.</td></tr>}</tbody></table></div>
        <div className="pl-card"><span>{data.netAfn===null?'سود خالص قابل تأیید نیست':data.netAfn>=0?'سود خالص AFN':'زیان خالص AFN'}</span><strong>{data.netAfn===null?'محاسبه ناقص':fmt(Math.abs(data.netAfn))}</strong></div>
        {data.uncostedItems>0&&<div className="error">هشدار: بهای تمام‌شده FIFO برای {data.uncostedItems} قلم فروش به‌طور کامل ثبت نشده است (کمبود تخصیص: {data.uncostedQuantity}). برای جلوگیری از نمایش سود نادرست، سود خالص این دوره محاسبه نمی‌شود. اسناد فروش و موجودی را بررسی کنید.</div>}
        <div className="pl-note">نکته حسابداری: برگشتی خرید از موجودی و حساب فروشنده کم می‌شود، اما در این گزارش دوباره از سود کسر نمی‌گردد؛ زیرا بهای تمام‌شده از هزینه واقعی اجناس فروخته‌شده (FIFO) محاسبه شده است. برگشتی فروش فقط زمانی بهای تمام‌شده را کاهش می‌دهد که جنس سالم دوباره به گدام برگشته باشد. نرخ تبدیل هر سند در زمان ثبت ذخیره می‌شود و مبالغ برای سود خالص به افغانی تبدیل می‌گردند.</div>
      </>}
    </div>
  </div>
}
