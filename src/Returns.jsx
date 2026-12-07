import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { Plus, RefreshCw, Printer, Eye, RotateCcw } from 'lucide-react'

const money = (n,c='AFN') => new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))+' '+c
const dateToday = () => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0') }

export default function Returns({orgId,branchId,warehouseId,products,parties,onRefresh}) {
  const [kind,setKind]=useState('purchase')
  const [purchases,setPurchases]=useState([])
  const [sales,setSales]=useState([])
  const [purchaseReturns,setPurchaseReturns]=useState([])
  const [salesReturns,setSalesReturns]=useState([])
  const [showForm,setShowForm]=useState(false)
  const [selectedBill,setSelectedBill]=useState('')
  const [sourceItems,setSourceItems]=useState([])
  const [saleBatches,setSaleBatches]=useState({})
  const [quantities,setQuantities]=useState({})
  const [conditions,setConditions]=useState({})
  const [dispositions,setDispositions]=useState({})
  const [batchChoices,setBatchChoices]=useState({})
  const [reason,setReason]=useState('')
  const [detail,setDetail]=useState(null)
  const [detailItems,setDetailItems]=useState([])
  const [returnPayments,setReturnPayments]=useState([])
  const [paymentForm,setPaymentForm]=useState({payment_date:dateToday(),payment_method:'cash',amount:''})
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')

  const sourceBills=kind==='purchase'?purchases:sales
  const selectedReturnTotal=sourceItems.reduce((sum,item)=>{
    const qty=Number(quantities[item.id]||0)
    const unit=Number(item.quantity)>0?Number(item.line_total||Number(item.quantity)*Number(item.unit_price||0))/Number(item.quantity):0
    return sum+Math.round(qty*unit*100)/100
  },0)
  const productName=id=>products.find(p=>p.id===id)?.name||'جنس'
  const partyName=id=>parties.find(p=>p.id===id)?.name||'—'

  async function loadAll(){
    if(!branchId)return
    setBusy(true);setError('')
    try{
      const [pu,sa,pr,sr]=await Promise.all([
        supabase.from('purchases').select('id,invoice_no,purchase_date,currency,supplier_id,warehouse_id').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').not('supplier_id','is',null).order('purchase_date',{ascending:false}),
        supabase.from('sales').select('id,invoice_no,sale_date,currency,customer_id,warehouse_id').eq('org_id',orgId).eq('branch_id',branchId).eq('status','posted').order('sale_date',{ascending:false}),
        supabase.from('purchase_returns').select('id,purchase_id,supplier_id,return_date,total,reason,status').eq('org_id',orgId).eq('branch_id',branchId).order('return_date',{ascending:false}),
        supabase.from('sales_returns').select('id,sale_id,customer_id,return_date,total,reason,status').eq('org_id',orgId).eq('branch_id',branchId).order('return_date',{ascending:false})
      ])
      for(const r of [pu,sa,pr,sr])if(r.error)throw r.error
      setPurchases(pu.data||[]);setSales(sa.data||[]);setPurchaseReturns(pr.data||[]);setSalesReturns(sr.data||[])
    }catch(e){setError(e.message||'بارگذاری برگشتی‌ها انجام نشد.')}
    setBusy(false)
  }
  useEffect(()=>{loadAll()},[orgId,branchId])

  async function chooseBill(id){
    setSelectedBill(id);setSourceItems([]);setQuantities({});setConditions({});setDispositions({});setBatchChoices({});setSaleBatches({});setError('')
    if(!id)return
    setBusy(true)
    try{
      if(kind==='purchase'){
        const {data,error}=await supabase.from('purchase_items').select('id,purchase_id,product_id,quantity,unit_price,discount,line_total,batch_id,batch_number,expiry_date').eq('purchase_id',id)
        if(error)throw error
        setSourceItems(data||[])
      }else{
        const {data,error}=await supabase.from('sale_items').select('id,sale_id,product_id,quantity,unit_price,discount,line_total').eq('sale_id',id)
        if(error)throw error
        setSourceItems(data||[])
        const ids=(data||[]).map(x=>x.id)
        if(ids.length){
          const {data:movements,error:mErr}=await supabase.from('stock_movements').select('sale_item_id,batch_id,quantity').in('sale_item_id',ids).eq('movement_type','sale')
          if(mErr)throw mErr
          const grouped={}
          for(const m of movements||[])(grouped[m.sale_item_id]??=[]).push(m)
          setSaleBatches(grouped)
        }
      }
    }catch(e){setError(e.message||'اقلام بیل بارگذاری نشد.')}
    setBusy(false)
  }

  async function submitReturn(){
    setError('');setNotice('')
    const selected=sourceItems.filter(x=>Number(quantities[x.id]||0)>0)
    if(!selected.length){setError('مقدار حداقل یک جنس برگشتی را وارد کنید.');return}
    if(!reason.trim()){setError('علت برگشت را وارد کنید.');return}
    setBusy(true)
    try{
      let result
      if(kind==='purchase'){
        const p_items=selected.map(x=>({purchase_item_id:x.id,quantity:Number(quantities[x.id])}))
        result=await supabase.rpc('create_purchase_return',{p_purchase_id:selectedBill,p_reason:reason.trim(),p_items})
      }else{
        const p_items=selected.map(x=>({sale_item_id:x.id,quantity:Number(quantities[x.id]),batch_id:batchChoices[x.id]||null,condition:conditions[x.id]||'pending',disposition:dispositions[x.id]||'quarantine'}))
        result=await supabase.rpc('create_sales_return',{p_sale_id:selectedBill,p_reason:reason.trim(),p_items})
      }
      if(result.error)throw result.error
      setNotice('برگشتی با موفقیت ثبت شد.')
      setShowForm(false);setSelectedBill('');setReason('');setSourceItems([])
      await loadAll();onRefresh?.()
    }catch(e){setError(e.message||'ثبت برگشتی انجام نشد.')}
    setBusy(false)
  }

  async function openDetail(doc){
    setDetail({...doc,kind})
    setDetailItems([])
    const table=kind==='purchase'?'purchase_return_items':'sales_return_items'
    const {data,error}=await supabase.from(table).select('*').eq('return_id',doc.id)
    if(error){setError(error.message);return}
    let enriched=data||[]
    if(kind==='sale'&&enriched.length){
      const ids=[...new Set(enriched.map(x=>x.sale_item_id))]
      const {data:originals,error:oErr}=await supabase.from('sale_items').select('id,quantity,line_total,unit_price').in('id',ids)
      if(oErr){setError(oErr.message);return}
      const byId=Object.fromEntries((originals||[]).map(x=>[x.id,x]))
      enriched=enriched.map(x=>{const original=byId[x.sale_item_id];const unit=original&&Number(original.quantity)>0?Number(original.line_total||original.unit_price*original.quantity)/Number(original.quantity):0;return {...x,returnUnitPrice:unit,returnLineTotal:unit*Number(x.quantity)}})
    }else{
      enriched=enriched.map(x=>({...x,returnUnitPrice:Number(x.unit_cost||0),returnLineTotal:Number(x.line_total||0)}))
    }
    setDetailItems(enriched)
    const {data:payRows,error:payError}=await supabase.from('return_payments').select('id,payment_date,payment_method,amount,currency,description').eq('return_kind',kind).eq('return_id',doc.id).order('payment_date',{ascending:false})
    if(payError){setError(payError.message);return}
    setReturnPayments(payRows||[])
    setPaymentForm({payment_date:dateToday(),payment_method:'cash',amount:''})
  }

  async function saveReturnPayment(e){
    e.preventDefault();setError('')
    if(!detail)return
    const bill=billFor(detail)
    const amount=Number(paymentForm.amount)
    const already=returnPayments.reduce((n,p)=>n+Number(p.amount||0),0)
    const remaining=Math.max(0,Number(detail.total||0)-already)
    if(!paymentForm.payment_date||!/^\d{4}-\d{2}-\d{2}$/.test(paymentForm.payment_date)){setError('تاریخ پرداخت را درست انتخاب کنید.');return}if(!['cash','hawala'].includes(paymentForm.payment_method)){setError('روش پرداخت فقط نقدی یا حواله است.');return}if(!Number.isFinite(amount)||amount<=0||amount>remaining){setError('مبلغ باید بیشتر از صفر و حداکثر برابر باقی‌مانده برگشتی باشد.');return}
    setBusy(true)
    const {error:insertError}=await supabase.from('return_payments').insert({org_id:orgId,branch_id:branchId,return_kind:detail.kind,return_id:detail.id,payment_date:paymentForm.payment_date,payment_method:paymentForm.payment_method,amount,currency:bill?.currency||'AFN',description:paymentForm.payment_method==='cash'?'پرداخت نقدی برگشتی':'حواله برگشتی'})
    if(insertError)setError(insertError.message||'ثبت پرداخت برگشتی انجام نشد.')
    else{
      const {data:rows,error:loadError}=await supabase.from('return_payments').select('id,payment_date,payment_method,amount,currency,description').eq('return_kind',detail.kind).eq('return_id',detail.id).order('payment_date',{ascending:false})
      if(loadError)setError(loadError.message);else{setReturnPayments(rows||[]);setPaymentForm({payment_date:dateToday(),payment_method:'cash',amount:''});setNotice('پرداخت برگشتی ثبت شد.')}
    }
    setBusy(false)
  }

  function printReturn(doc,items){
    const isPurchase=doc.kind==='purchase'
    const rows=items.map((x,i)=>'<tr><td>'+(i+1)+'</td><td>'+productName(x.product_id)+'</td><td>'+Number(x.quantity||0)+' × '+Number(x.returnUnitPrice??x.unit_cost??0)+'</td><td>'+money(x.returnLineTotal??x.line_total??Number(x.quantity||0)*Number(x.unit_cost||0),(sourceBills.find(b=>b.id===(isPurchase?doc.purchase_id:doc.sale_id))||{}).currency||'AFN')+'</td></tr>').join('')
    const sourceBill=sourceBills.find(b=>b.id===(isPurchase?doc.purchase_id:doc.sale_id))
    const total=money(doc.total,sourceBill?.currency||'AFN')
    const w=window.open('','_blank');if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
    w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>برگشتی</title><style>@page{size:A4;margin:18mm}body{font-family:Tahoma,Arial;padding:8px;color:#172033}.head{border-bottom:3px solid #243b63;padding-bottom:16px;margin-bottom:24px}h2{color:#243b63}table{width:100%;border-collapse:collapse;margin-top:22px}th{background:#243b63;color:white}th,td{border:1px solid #d8dee9;padding:11px;text-align:right}.total{width:30%;margin:22px auto 0 0;text-align:left;direction:ltr;border:2px solid #243b63;padding:10px;font-weight:bold}</style></head><body><header class="head"><b>DAWA HISAB PRO · حسابداری دواخانه</b><h2>'+ (isPurchase?'برگشت از خرید':'برگشت از فروش') +'</h2><div>شماره برگشتی: '+(isPurchase?'PR-':'SR-')+doc.id.slice(0,6).toUpperCase()+'　 شماره بیل اصلی: '+(sourceBill?.invoice_no||'—')+'　 تاریخ: '+String(doc.return_date||'').slice(0,10)+'</div><div>علت: '+(doc.reason||'—')+'</div></header><table><thead><tr><th>شماره</th><th>اسم جنس</th><th>تفصیلات قیمت</th><th>مبلغ</th></tr></thead><tbody>'+rows+'</tbody></table><div class="total">جمع مبلغ: '+total+'</div><script>window.onload=()=>window.print()<\\/script></body></html>')
    w.document.close()
  }

  const docs=kind==='purchase'?purchaseReturns:salesReturns
  const billFor=doc=>(kind==='purchase'?purchases.find(x=>x.id===doc.purchase_id):sales.find(x=>x.id===doc.sale_id))
  return <div className="stack">
    <div className="panel">
      <div className="panel-head"><div><h3>برگشتی‌های خرید و فروش</h3><p>برگشت‌ها به بیل اصلی وصل می‌شوند و موجودی و حساب طرف حساب اصلاح می‌گردد.</p></div><div className="head-actions"><button className="outline" onClick={loadAll} disabled={busy}><RefreshCw size={15}/> تازه‌سازی</button><button className="primary" onClick={()=>{setShowForm(true);setSelectedBill('');setSourceItems([]);setReason('');setError('')}}><Plus size={16}/> ثبت برگشتی</button></div></div>
      <div className="head-actions" style={{marginBottom:16}}><button className={kind==='purchase'?'primary':'outline'} onClick={()=>{setKind('purchase');setDetail(null)}}>برگشت از خرید</button><button className={kind==='sale'?'primary':'outline'} onClick={()=>{setKind('sale');setDetail(null)}}>برگشت از فروش</button></div>
      <div className="table-wrap"><table><thead><tr><th>شماره برگشتی</th><th>شماره بیل اصلی</th><th>{kind==='purchase'?'فروشنده':'مشتری'}</th><th>تاریخ</th><th>جمع مبلغ</th><th>علت</th><th>عملیات</th></tr></thead><tbody>
        {docs.map(doc=>{const b=billFor(doc);const partyId=kind==='purchase'?doc.supplier_id:doc.customer_id;return <tr key={doc.id}><td><b>{(kind==='purchase'?'PR-':'SR-')+doc.id.slice(0,6).toUpperCase()}</b></td><td>{b?.invoice_no||'—'}</td><td>{partyName(partyId)}</td><td>{String(doc.return_date||'').slice(0,10)}</td><td>{money(doc.total,b?.currency||'AFN')}</td><td>{doc.reason||'—'}</td><td><div className="head-actions"><button className="outline small" onClick={()=>openDetail({...doc,kind})}><Eye size={14}/> نمایش</button></div></td></tr>})}
      </tbody></table>{!docs.length&&<div className="empty">برگشتی ثبت نشده است.</div>}</div>
    </div>
    {showForm&&<div className="panel"><div className="panel-head"><div><h3>{kind==='purchase'?'ثبت برگشت از خرید':'ثبت برگشت از فروش'}</h3><p>بیل اصلی و جنس‌های برگشتی را انتخاب کنید.</p></div><button className="outline" onClick={()=>setShowForm(false)}>بستن</button></div>
      <div className="form-grid"><label className="field"><span>انتخاب بیل اصلی</span><select value={selectedBill} onChange={e=>chooseBill(e.target.value)}><option value="">انتخاب بیل</option>{sourceBills.map(b=><option key={b.id} value={b.id}>{b.invoice_no||b.id.slice(0,8)} — {kind==='purchase'?partyName(b.supplier_id):partyName(b.customer_id)} — {money(b.total,b.currency)}</option>)}</select></label><label className="field"><span>علت برگشت</span><input value={reason} onChange={e=>setReason(e.target.value)} placeholder="علت برگشت را بنویسید"/></label></div>
      {sourceItems.length>0&&<div className="table-wrap"><table><thead><tr><th>جنس</th><th>تعداد اصلی</th><th>مقدار برگشتی</th>{kind==='sale'&&<><th>وضعیت جنس</th><th>نحوه ثبت</th><th>بچ</th></>}</tr></thead><tbody>{sourceItems.map(item=><tr key={item.id}><td>{productName(item.product_id)}</td><td>{item.quantity}</td><td><input style={{width:100}} type="number" min="0" max={item.quantity} step="0.001" value={quantities[item.id]||''} onChange={e=>setQuantities(v=>({...v,[item.id]:e.target.value}))}/></td>{kind==='sale'&&<><td><select value={conditions[item.id]||'pending'} onChange={e=>{setConditions(v=>({...v,[item.id]:e.target.value}));if(e.target.value!=='good')setDispositions(v=>({...v,[item.id]:'quarantine'}))}}><option value="pending">بررسی‌نشده</option><option value="good">سالم</option><option value="damaged">خراب</option><option value="expired">منقضی</option><option value="unknown_batch">بچ نامشخص</option></select></td><td><select value={dispositions[item.id]||'quarantine'} onChange={e=>setDispositions(v=>({...v,[item.id]:e.target.value}))}><option value="quarantine">قرنطین</option><option value="restock">برگشت به گدام</option><option value="scrap">اسقاط</option></select></td><td><select value={batchChoices[item.id]||''} onChange={e=>setBatchChoices(v=>({...v,[item.id]:e.target.value}))}><option value="">نامشخص</option>{(saleBatches[item.id]||[]).map((b,i)=><option key={i} value={b.batch_id}>{String(b.batch_id||'').slice(0,8)} ({b.quantity})</option>)}</select></td></>}</tr>)}</tbody></table></div>}
      {sourceItems.length>0&&<div className="transaction-total invoice-summary"><span>مبلغ برگشتی {kind==='sale'?'قابل کسر از حساب مشتری':'قابل کسر از حساب فروشنده'}</span><strong>{money(selectedReturnTotal,(sourceBills.find(b=>b.id===selectedBill)||{}).currency||'AFN')}</strong><small style={{gridColumn:'1 / -1',color:'#64748b'}}>با تغییر مقدار برگشتی، مبلغ به‌صورت خودکار محاسبه می‌شود و پس از ثبت برگشتی در حساب طرف حساب منظور می‌گردد.</small></div>}
      {error&&<div className="alert error">{error}</div>}
      <div className="form-actions"><button className="primary" disabled={busy||!sourceItems.length||selectedReturnTotal<=0} onClick={submitReturn}><RotateCcw size={15}/> ثبت برگشتی</button></div>
    </div>}
    {detail&&<div className="panel"><div className="panel-head"><div><h3>جزئیات برگشتی {(detail.kind==='purchase'?'خرید':'فروش')}</h3><p>شماره {(detail.kind==='purchase'?'PR-':'SR-')+detail.id.slice(0,6).toUpperCase()} · {detail.reason}</p></div><button className="outline" onClick={()=>setDetail(null)}>بستن</button></div><div className="table-wrap"><table><thead><tr><th>شماره</th><th>اسم جنس</th><th>تفصیلات قیمت</th><th>مبلغ</th></tr></thead><tbody>{detailItems.map((x,i)=><tr key={x.id}><td>{i+1}</td><td>{productName(x.product_id)}</td><td>{x.quantity} × {Number(x.returnUnitPrice??x.unit_cost??0)}</td><td>{money(x.returnLineTotal??x.line_total??Number(x.quantity)*Number(x.unit_cost),(billFor(detail)||{}).currency||'AFN')}</td></tr>)}</tbody></table></div><div className="panel-head" style={{marginTop:18}}><div><h3>پرداخت / استرداد پول</h3><p>پرداخت‌ها فقط نقدی یا حواله و به‌صورت قسمی ثبت می‌شوند.</p></div></div><div className="table-wrap"><table><thead><tr><th>تاریخ</th><th>روش</th><th>مبلغ</th><th>تفصیلات</th></tr></thead><tbody>{returnPayments.map(p=><tr key={p.id}><td>{String(p.payment_date||'').slice(0,10)}</td><td>{p.payment_method==='cash'?'نقدی':'حواله'}</td><td>{money(p.amount,p.currency)}</td><td>{p.description||'—'}</td></tr>)}{!returnPayments.length&&<tr><td colSpan="4">تا هنوز پرداختی ثبت نشده است.</td></tr>}</tbody></table></div><form onSubmit={saveReturnPayment} className="form-grid" style={{marginTop:12}}><label className="field"><span>تاریخ پرداخت</span><input type="date" value={paymentForm.payment_date} onChange={e=>setPaymentForm(v=>({...v,payment_date:e.target.value}))} required/></label><label className="field"><span>روش پرداخت</span><select value={paymentForm.payment_method} onChange={e=>setPaymentForm(v=>({...v,payment_method:e.target.value}))}><option value="cash">نقدی</option><option value="hawala">حواله</option></select></label><label className="field"><span>مبلغ پرداخت</span><input type="number" min="0.01" step="0.01" max={Math.max(0,Number(detail.total||0)-returnPayments.reduce((n,p)=>n+Number(p.amount||0),0))} value={paymentForm.amount} onChange={e=>setPaymentForm(v=>({...v,amount:e.target.value}))} required/></label><div className="form-actions"><button className="primary" disabled={busy||returnPayments.reduce((n,p)=>n+Number(p.amount||0),0)>=Number(detail.total||0)}><Plus size={15}/> ثبت پرداخت</button><button type="button" className="outline" onClick={()=>printReturn(detail,detailItems)}><Printer size={15}/> چاپ A4</button></div></form></div>}
    {notice&&<div className="alert success">{notice}</div>}
    {error&&!showForm&&<div className="alert error">{error}</div>}
  </div>
}
