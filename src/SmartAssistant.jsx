import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, BrainCircuit, CalendarClock, ChartNoAxesCombined, Package, RefreshCw, ShoppingCart, TrendingDown, TrendingUp } from 'lucide-react'
import { supabase } from './supabase'

const money = (value, currency='AFN') => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(value || 0)) + ' ' + currency
const dateOnly = date => {
  const y=date.getFullYear(), m=String(date.getMonth()+1).padStart(2,'0'), d=String(date.getDate()).padStart(2,'0')
  return y+'-'+m+'-'+d
}

export default function SmartAssistant({ orgId, branchId, warehouseId, products=[], onPage }) {
  const [loading,setLoading]=useState(false)
  const [error,setError]=useState('')
  const [stockRows,setStockRows]=useState([])
  const [expiryRows,setExpiryRows]=useState([])
  const [salesRows,setSalesRows]=useState([])
  const [expenseRows,setExpenseRows]=useState([])
  const [soldRows,setSoldRows]=useState([])
  const [costRows,setCostRows]=useState([])
  const [updatedAt,setUpdatedAt]=useState(null)

  const refresh = useCallback(async () => {
    if(!orgId||!branchId||!warehouseId)return
    setLoading(true);setError('')
    try {
      const now=new Date()
      const from=new Date(now);from.setDate(from.getDate()-29)
      const fromDate=dateOnly(from)
      const toDate=dateOnly(now)
      const [stockResult,batchResult,salesResult,expensesResult]=await Promise.all([
        supabase.from('current_stock').select('product_id,quantity').eq('org_id',orgId).eq('branch_id',branchId).eq('warehouse_id',warehouseId),
        supabase.from('batch_stock').select('product_id,batch_id,batch_number,expiry_date,current_quantity').eq('org_id',orgId).eq('branch_id',branchId).eq('warehouse_id',warehouseId).gt('current_quantity',0),
        supabase.from('sales').select('id,total,currency,exchange_rate,sale_date').eq('org_id',orgId).eq('branch_id',branchId).eq('warehouse_id',warehouseId).eq('status','posted').gte('sale_date',fromDate).lte('sale_date',toDate),
        supabase.from('expenses').select('id,amount,currency,exchange_rate,expense_date').eq('org_id',orgId).eq('branch_id',branchId).gte('expense_date',fromDate).lte('expense_date',toDate)
      ])
      for(const result of [stockResult,batchResult,salesResult,expensesResult])if(result.error)throw result.error
      const saleIds=(salesResult.data||[]).map(x=>x.id)
      let itemRows=[],allocationRows=[]
      if(saleIds.length){
        const {data,error}=await supabase.from('sale_items').select('id,sale_id,product_id,quantity,unit_price,line_total').in('sale_id',saleIds)
        if(error)throw error
        itemRows=data||[]
        if(itemRows.length){
          const {data:allocations,error:allocationError}=await supabase.from('stock_allocations').select('sale_item_id,quantity,unit_cost').in('sale_item_id',itemRows.map(x=>x.id))
          if(allocationError)throw allocationError
          allocationRows=allocations||[]
        }
      }
      setStockRows(stockResult.data||[])
      setExpiryRows(batchResult.data||[])
      setSalesRows(salesResult.data||[])
      setExpenseRows(expensesResult.data||[])
      setSoldRows(itemRows)
      setCostRows(allocationRows)
      setUpdatedAt(new Date())
    } catch(e) {
      setError(e?.message||'معلومات تحلیل هوشمند بارگذاری نشد.')
    } finally {setLoading(false)}
  },[orgId,branchId,warehouseId])

  useEffect(()=>{refresh()},[refresh])

  const analysis=useMemo(()=>{
    const stockByProduct=new Map()
    for(const row of stockRows)stockByProduct.set(row.product_id,(stockByProduct.get(row.product_id)||0)+Number(row.quantity||0))
    const soldByProduct=new Map()
    for(const row of soldRows)soldByProduct.set(row.product_id,(soldByProduct.get(row.product_id)||0)+Number(row.quantity||0))
    const demand=products.map(p=>{
      const quantity=stockByProduct.get(p.id)||0
      const sold=soldByProduct.get(p.id)||0
      const daily=sold/30
      const target=Math.max(Number(p.min_stock||0),daily*30)
      return {...p,quantity,sold,daily,coverDays:daily>0?Math.floor(quantity/daily):null,reorder:Math.max(0,Math.ceil(target-quantity)),needsMinStock:quantity===0&&sold===0&&Number(p.min_stock||0)<=0}
    })
    const low=demand.filter(p=>p.quantity<=Number(p.min_stock||0)||p.quantity===0||p.reorder>0).sort((a,b)=>a.quantity-b.quantity)
    const topSelling=[...demand].filter(p=>p.sold>0).sort((a,b)=>b.sold-a.sold).slice(0,5)
    const noSales=demand.filter(p=>p.quantity>0&&p.sold===0)
    const today=dateOnly(new Date())
    const limit=new Date();limit.setDate(limit.getDate()+90)
    const limitDate=dateOnly(limit)
    const expiring=expiryRows.filter(x=>x.expiry_date&&x.expiry_date>=today&&x.expiry_date<=limitDate).sort((a,b)=>String(a.expiry_date).localeCompare(String(b.expiry_date)))
    const expired=expiryRows.filter(x=>x.expiry_date&&x.expiry_date<today)
    const revenue=salesRows.reduce((sum,x)=>sum+Number(x.total||0)*Number(x.exchange_rate||1),0)
    const cogs=costRows.reduce((sum,x)=>sum+Number(x.quantity||0)*Number(x.unit_cost||0),0)
    const expenses=expenseRows.reduce((sum,x)=>sum+Number(x.amount||0)*Number(x.exchange_rate||1),0)
    const gross=revenue-cogs
    return {stockTotal:stockRows.reduce((sum,x)=>sum+Number(x.quantity||0),0),low,outOfStock:low.filter(x=>x.quantity<=0),topSelling,noSales,expiring,expired,revenue,cogs,expenses,gross,net:gross-expenses}
  },[products,stockRows,expiryRows,salesRows,expenseRows,soldRows,costRows])

  const productName=id=>products.find(p=>p.id===id)?.name||'جنس'
  const alerts=[
    {key:'out',title:'اجناس تمام‌شده',count:analysis.outOfStock.length,detail:'فروش این اجناس تا زمان تأمین موجودی ممکن نیست.',level:'urgent',page:'stock'},
    {key:'low',title:'کمبود یا نیاز به سفارش',count:analysis.low.length,detail:'موجودی پایین یا کمتر از نیاز فروش ۳۰ روز اخیر.',level:'warning',page:'purchase-forecast'},
    {key:'expiry',title:'بچ‌های منقضی یا نزدیک انقضا',count:analysis.expired.length+analysis.expiring.length,detail:'تاریخ بچ‌ها را بررسی و برای فروش/قرنطینه تصمیم بگیرید.',level:'warning',page:'stock'},
    {key:'idle',title:'اجناس بدون فروش',count:analysis.noSales.length,detail:'موجودی دارد اما در ۳۰ روز اخیر فروشی نداشته است.',level:'info',page:'stock'}
  ].filter(x=>x.count>0)
  return <div className="stack">
    <div className="panel">
      <div className="panel-head">
        <div><h3><BrainCircuit size={20} style={{verticalAlign:'middle',marginLeft:7}}/> دستیار هوشمند دواخانه</h3><p>تحلیل موجودی، پیشنهاد خرید، تاریخ انقضا و سودآوری بر اساس اسناد ثبت‌شدهٔ ۳۰ روز اخیر.</p></div>
        <button className="outline" onClick={refresh} disabled={loading}><RefreshCw size={15}/> {loading?'در حال تحلیل...':'تحلیل دوباره'}</button>
      </div>
      <div className="muted" style={{fontSize:12}}>این تحلیل خودکار است؛ هیچ خرید، فروش، پرداخت یا تغییر موجودی بدون تأیید شما انجام نمی‌شود.{updatedAt?' · آخرین بررسی: '+updatedAt.toLocaleTimeString('fa-AF'):''}</div>
      {error&&<div className="alert error" style={{marginTop:12}}>{error}</div>}
    </div>
    <div className="stats-grid">
      <div className="stat-card"><div className="stat-icon blue"><Package size={20}/></div><span>موجودی گدام انتخاب‌شده</span><strong>{analysis.stockTotal.toLocaleString('en-US')}</strong><small>واحد</small></div>
      <div className="stat-card"><div className="stat-icon amber"><AlertTriangle size={20}/></div><span>اجناس کم‌موجودی</span><strong>{analysis.low.length}</strong><small>{analysis.outOfStock.length} جنس تمام‌شده</small></div>
      <div className="stat-card"><div className="stat-icon violet"><CalendarClock size={20}/></div><span>نزدیک انقضا</span><strong>{analysis.expiring.length}</strong><small>{analysis.expired.length} بچ منقضی</small></div>
      <div className="stat-card"><div className="stat-icon mint"><ChartNoAxesCombined size={20}/></div><span>سود خالص تخمینی ۳۰ روز</span><strong>{money(analysis.net)}</strong><small>پس از کسر مصارف</small></div>
    </div>
    <div className="panel">
      <div className="panel-head"><div><h3><AlertTriangle size={18} style={{verticalAlign:'middle',marginLeft:6}}/> مرکز هشدارهای هوشمند</h3><p>وضعیت‌های نیازمند توجه در گدام انتخاب‌شده؛ با تازه‌سازی، اطلاعات دوباره بررسی می‌شود.</p></div><span className="status active-status">{alerts.length?alerts.length+' نوع هشدار':'وضعیت عادی'}</span></div>
      {alerts.length===0?<div className="ok-stock">در حال حاضر هشدار مهمی در موجودی و تاریخ انقضا دیده نمی‌شود.</div>:<div className="stack" style={{gap:8}}>
        {alerts.map(item=><div key={item.key} className="alert" style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,margin:0,background:item.level==='urgent'?'#fff1f0':item.level==='warning'?'#fff8e8':'#f3f6fb',borderColor:item.level==='urgent'?'#f2b8b5':item.level==='warning'?'#f0d79a':'#d9e2f0'}}>
          <div><b>{item.title} · {item.count}</b><div style={{fontSize:12,marginTop:4}}>{item.detail}</div></div>
          <button className="outline small" onClick={()=>onPage?.(item.page)}>بررسی</button>
        </div>)}
      </div>}
      <div className="muted" style={{fontSize:12,marginTop:10}}>این مرکز اعلان درون‌برنامه‌ای است و پس از ورود یا فشردن «تحلیل دوباره» تازه می‌شود؛ اعلان پس‌زمینه یا پیام واتساپ ارسال نمی‌کند.</div>
    </div>
    <div className="panel">
      <div className="panel-head"><div><h3><ShoppingCart size={18} style={{verticalAlign:'middle',marginLeft:6}}/> پیشنهاد هوشمند خرید</h3><p>مقدار پیشنهادی بر اساس فروش ۳۰ روز اخیر و حداقل موجودی تعریف‌شده.</p></div><button className="outline small" onClick={()=>onPage?.('purchase-forecast')}>رفتن به سفارش خرید</button></div>
      <div className="table-wrap"><table><thead><tr><th>جنس</th><th>موجودی فعلی</th><th>فروش ۳۰ روز</th><th>حداقل موجودی</th><th>روزهای کفایت موجودی</th><th>پیشنهاد خرید</th></tr></thead><tbody>
        {analysis.low.map(p=><tr key={p.id}><td><b>{p.name}</b></td><td>{p.quantity}</td><td>{p.sold}</td><td>{Number(p.min_stock||0)}</td><td>{p.coverDays===null?'بدون فروش':p.coverDays+' روز'}</td><td>{p.needsMinStock?<span className="status low-status">حداقل موجودی تعیین نشده</span>:<b>{p.reorder} {p.main_unit||'واحد'}</b>}</td></tr>)}
      </tbody></table>{!analysis.low.length&&<div className="ok-stock">موجودی اجناس مطابق حداقل موجودی تنظیم‌شده است.</div>}</div>
    </div>
    <div className="panel">
      <div className="panel-head"><div><h3><TrendingUp size={18} style={{verticalAlign:'middle',marginLeft:6}}/> پرفروش‌ترین اجناس</h3><p>رتبه‌بندی بر اساس تعداد فروش ثبت‌شده در ۳۰ روز اخیر.</p></div></div>
      <div className="table-wrap"><table><thead><tr><th>جنس</th><th>مقدار فروش</th><th>موجودی فعلی</th><th>کفایت موجودی</th></tr></thead><tbody>
        {analysis.topSelling.map(p=><tr key={p.id}><td><b>{p.name}</b></td><td>{p.sold}</td><td>{p.quantity}</td><td>{p.coverDays===null?'—':p.coverDays+' روز'}</td></tr>)}
      </tbody></table>{!analysis.topSelling.length&&<div className="ok-stock">در ۳۰ روز اخیر فروش ثبت‌شده‌ای پیدا نشد.</div>}</div>
      {analysis.noSales.length>0&&<div className="muted" style={{fontSize:12,marginTop:10}}>توجه: {analysis.noSales.length} جنس موجودی دارد اما در ۳۰ روز اخیر فروش نداشته است؛ ممکن است نیاز به بررسی خواب سرمایه داشته باشد.</div>}
    </div>
    <div className="panel">
      <div className="panel-head"><div><h3><CalendarClock size={18} style={{verticalAlign:'middle',marginLeft:6}}/> هشدار تاریخ انقضا</h3><p>بچ‌های دارای موجودی که تا ۹۰ روز آینده منقضی می‌شوند یا تاریخ‌شان گذشته است.</p></div><button className="text-btn" onClick={()=>onPage?.('stock')}>مشاهده گدام</button></div>
      <div className="table-wrap"><table><thead><tr><th>جنس</th><th>شماره بچ</th><th>موجودی بچ</th><th>تاریخ انقضا</th><th>وضعیت</th></tr></thead><tbody>
        {[...analysis.expired.map(x=>({...x,expired:true})),...analysis.expiring.map(x=>({...x,expired:false}))].map((x,i)=><tr key={x.batch_id||i}><td><b>{productName(x.product_id)}</b></td><td>{x.batch_number||'—'}</td><td>{x.current_quantity}</td><td>{x.expiry_date}</td><td><span className={'status '+(x.expired?'low-status':'active-status')}>{x.expired?'منقضی‌شده':'نزدیک انقضا'}</span></td></tr>)}
      </tbody></table>{!analysis.expiring.length&&!analysis.expired.length&&<div className="ok-stock">بچ نزدیک انقضا یا منقضی‌شده با موجودی پیدا نشد.</div>}</div>
    </div>
    <div className="panel">
      <div className="panel-head"><div><h3><ChartNoAxesCombined size={18} style={{verticalAlign:'middle',marginLeft:6}}/> تحلیل سود و زیان</h3><p>۳۰ روز اخیر · تمام ارقام به افغانی تبدیل شده‌اند.</p></div></div>
      <div className="financial-grid">
        <div><span>فروش</span><strong>{money(analysis.revenue)}</strong></div>
        <div><span>بهای تمام‌شده</span><strong>{money(analysis.cogs)}</strong></div>
        <div><span>سود ناخالص</span><strong>{money(analysis.gross)}</strong></div>
        <div><span>مصارف</span><strong>{money(analysis.expenses)}</strong></div>
        <div><span>سود خالص</span><strong>{money(analysis.net)}</strong></div>
      </div>
      <div className="muted" style={{fontSize:12,marginTop:12}}>این رقم بر اساس اسناد فروش، تخصیص FIFO اجناس و مصارف ثبت‌شده محاسبه می‌شود؛ برگشتی‌ها و تعدیلات دستی در این تحلیل خلاصه هنوز کسر نشده‌اند.</div>
    </div>
  </div>
}
