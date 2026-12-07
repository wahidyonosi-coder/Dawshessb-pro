import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity, ArrowDownLeft, ArrowUpRight, Boxes, BookOpen, Building2, CalendarDays, Scale, Eye, BrainCircuit, Database,
  Check, ChevronDown, CircleDollarSign, ClipboardList, FilePlus2, LayoutDashboard,
  LogOut, Menu, Package, Pencil, Plus, Search, Settings, ShoppingBag, ShoppingCart, ArrowLeftRight,
  Users, Wallet, Warehouse, X, AlertCircle, RefreshCw, Printer, Phone, Trash2, RotateCcw, FileDown, MessageCircle, Wifi
} from 'lucide-react'
import { supabase, configReady } from './supabase'
import QRCode from 'qrcode'
import html2pdf from 'html2pdf.js'
import Returns from './Returns'
import ProfitLoss from './ProfitLoss'
import StockReports from './StockReports'
import PartyAccountReport from './PartyAccountReport'
import DailySummaryReport from './DailySummaryReport'
import Cashbox from './Cashbox'
import SarafAccounts from './SarafAccounts'
import HawalaReport from './HawalaReport'
import PurchaseForecast from './PurchaseForecast'
import SmartAssistant from './SmartAssistant'
import StockTransfers from './StockTransfers'
import OfflineCenter from './OfflineCenter'
import BackupCenter from './BackupCenter'
import { saveOfflineDraft, saveTransactionFormDraft, loadTransactionFormDraft, deleteTransactionFormDraft } from './offlineStore'

const money = (n, c='AFN') => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(n || 0)) + ' ' + c
const localDate = d => { const y=d.getFullYear(); const m=String(d.getMonth()+1).padStart(2,'0'); const day=String(d.getDate()).padStart(2,'0'); return `${y}-${m}-${day}` }
const today = () => localDate(new Date())
const monthStart = () => localDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
const errText = e => e?.message || 'عملیات انجام نشد. دوباره کوشش کنید.'
const navGroups = [
  { id:'operations', label:'خرید و فروش', icon:ShoppingCart, items:[
    { id:'purchases', label:'بیل خرید', icon:ShoppingCart },
    { id:'sales', label:'بیل فروش', icon:ShoppingBag },
    { id:'returns', label:'برگشتی‌های خرید و فروش', icon:RotateCcw },
    { id:'purchase-forecast', label:'سفارش خرید', icon:ShoppingCart },
  ]},
  { id:'inventory', label:'اجناس و گدام', icon:Warehouse, items:[
    { id:'products', label:'فهرست اجناس', icon:Package },
    { id:'stock', label:'موجودی گدام', icon:Warehouse },
    { id:'stock-transfers', label:'انتقال بین گدام‌ها', icon:ArrowLeftRight },
  ]},
  { id:'parties', label:'مشتریان و پرداخت‌ها', icon:Users, items:[
    { id:'parties', label:'مشتریان و فروشندگان', icon:Users },
    { id:'customer-receipts', label:'رسید مشتریان', icon:CircleDollarSign },
    { id:'supplier-payments', label:'پرداخت فروشندگان', icon:Wallet },
    { id:'party-accounts', label:'گردش حساب مشتریان و فروشندگان', icon:ClipboardList },
  ]},
  { id:'finance', label:'مالی و گزارش‌ها', icon:Activity, items:[
    { id:'cashbox', label:'صندوق نقدی دواخانه', icon:Wallet },
    { id:'saraf-accounts', label:'حساب صراف', icon:ArrowLeftRight },
    { id:'expenses', label:'مصارف دواخانه', icon:FilePlus2 },
    { id:'profit-loss', label:'گزارش سود و زیان', icon:Activity },
    { id:'daily-summary', label:'گزارش جامع روزانه و ماهانه', icon:CalendarDays },
    { id:'hawala-report', label:'گزارش حواله‌های خرید و فروش', icon:ArrowLeftRight },
  ]},
]
const nav = [
  { id:'dashboard', label:'داشبورد', icon:LayoutDashboard },
  { id:'smart', label:'دستیار هوشمند', icon:BrainCircuit },

  { id:'offline', label:'آفلاین و همگام‌سازی', icon:Wifi },
  { id:'settings', label:'تنظیمات سایت', icon:Settings },
  { id:'backup', label:'بک‌آپ و پشتیبان‌گیری', icon:Database },
  ...navGroups.flatMap(group=>group.items),
]
function Field({label, children}) {
  return <label className="field"><span>{label}</span>{children}</label>
}
function Modal({title, onClose, children, wide=false}) {
  return <div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
    <section className={'modal '+(wide?'wide':'')}>
      <header className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose}><X size={19}/></button></header>
      {children}
    </section>
  </div>
}
function Empty({text='هنوز معلومات ثبت نشده است.'}) {
  return <div className="empty"><Package size={28}/><span>{text}</span></div>
}

export default function App() {
  const [session,setSession]=useState(null)
  const authUserIdRef=useRef(null)
  const workspaceLoadRef=useRef(0)
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [busy,setBusy]=useState(false)
  const [mfaReady,setMfaReady]=useState(false)
  const [mfaMode,setMfaMode]=useState('idle')
  const [mfaFactorId,setMfaFactorId]=useState('')
  const [mfaQr,setMfaQr]=useState('')
  const [mfaSecret,setMfaSecret]=useState('')
  const [mfaCode,setMfaCode]=useState('')
  const [mfaBusy,setMfaBusy]=useState(false)
  const [mfaError,setMfaError]=useState('')
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [page,setPage]=useState('dashboard')
  const [dashboardMonth,setDashboardMonth]=useState(()=>today().slice(0,7))
  const [selectedPartyReportId,setSelectedPartyReportId]=useState('')
  const [openNavGroup,setOpenNavGroup]=useState('operations')
  const [mobileNav,setMobileNav]=useState(false)
  const [profile,setProfile]=useState(null)
  const [org,setOrg]=useState(null)
  const [branches,setBranches]=useState([])
  const [branchId,setBranchId]=useState('')
  const [warehouses,setWarehouses]=useState([])
  const [warehouseId,setWarehouseId]=useState('')
  const [products,setProducts]=useState([])
  const [parties,setParties]=useState([])
  const [stock,setStock]=useState([])
  const [purchases,setPurchases]=useState([])
  const [sales,setSales]=useState([])
  const [supplierBills,setSupplierBills]=useState([])
  const [supplierPayments,setSupplierPayments]=useState([])
  const [customerBills,setCustomerBills]=useState([])
  const [customerLedgerRows,setCustomerLedgerRows]=useState([])
  const [customerPayments,setCustomerPayments]=useState([])
  const [previousBalance,setPreviousBalance]=useState(0)
  const [previousBalanceLoading,setPreviousBalanceLoading]=useState(false)
  const previousBalanceRequestRef=useRef(0)
  const [expenses,setExpenses]=useState([])
  const [selectedExpense,setSelectedExpense]=useState(null)
  const [expenseForm,setExpenseForm]=useState({expense_date:today(),category:'کرایه دکان',description:'',amount:'',currency:'AFN',exchange_rate:'1',payment_method:'cash'})
  const [customerReceiptForm,setCustomerReceiptForm]=useState({customer_id:'',currency:'AFN',amount:'',payment_date:today(),payment_method:'cash',transfer_number:'',notes:''})
  const [paymentForm,setPaymentForm]=useState({purchase_id:'',amount:'',payment_date:today(),payment_method:'cash',receipt_no:'',transfer_number:'',notes:''})
  const [stats,setStats]=useState({products:0,stock:0,purchases:0,sales:0,purchaseTotal:0,saleTotal:0})
  const [search,setSearch]=useState('')
  const [modal,setModal]=useState('')
  const [saving,setSaving]=useState(false)
  const [productForm,setProductForm]=useState({name:'',generic_name:'',manufacturer:'',country_of_origin:'',dosage_form:'قرص',strength:'',main_unit:'بسته',middle_unit:'پاکت',middle_per_main:'10',purchase_price:'0',sale_price:'0',min_stock:'0',expiry_tracking:true,description:''})
  const [partyForm,setPartyForm]=useState({name:'',party_type:'customer',phone:'',address:'',pharmacy_name:'',contact_person:'',opening_balance:'0'})
  const [editingPartyId,setEditingPartyId]=useState(null)
  const [purchaseForm,setPurchaseForm]=useState({supplier_id:'',invoice_no:'',purchase_date:today(),currency:'AFN',exchange_rate:'1',payment_type:'cash',payment_method:'cash',transfer_number:'',paid_amount:''})
  const [saleForm,setSaleForm]=useState({customer_id:'',invoice_no:'',sale_date:today(),currency:'AFN',exchange_rate:'1',payment_type:'cash',payment_method:'cash',transfer_number:'',paid_amount:''})
  const blankLine=()=>({product_id:'',quantity:'1',unit_price:'0',discount:'0',batch_number:'',expiry_date:''})
  const [lines,setLines]=useState([blankLine()])
  const [savedTransactionDraft,setSavedTransactionDraft]=useState(null)
  const [transactionDraftNotice,setTransactionDraftNotice]=useState('')
  const [quickProduct,setQuickProduct]=useState(false)
  const [productPickerSearch,setProductPickerSearch]=useState('')

  useEffect(()=>{
    if(!configReady)return
    let active=true
    const applySession=(nextSession)=>{
      const nextUserId=nextSession?.user?.id||null
      if(authUserIdRef.current!==nextUserId){
        authUserIdRef.current=nextUserId
        workspaceLoadRef.current+=1
        clearWorkspaceState()
      }
      setSession(nextSession)
    }
    supabase.auth.getSession().then(({data,error})=>{
      if(!active)return
      if(error)setError(errText(error))
      else applySession(data.session)
    }).catch(e=>{if(active)setError(errText(e))})
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,nextSession)=>{
      applySession(nextSession)
    })
    return ()=>{
      active=false
      subscription.unsubscribe()
    }
  },[])
  useEffect(()=>{
    let active=true
    if(!session?.user){setMfaMode('idle');setMfaReady(true);setMfaFactorId('');setMfaQr('');setMfaSecret('');setMfaCode('');return ()=>{active=false}}
    setMfaReady(false);setMfaError('');setMfaCode('')
    ;(async()=>{
      try{
        const checks = Promise.all([
          supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
          supabase.auth.mfa.listFactors()
        ])
        const timeout = new Promise((_,reject)=>setTimeout(()=>reject(new Error('ارتباط با سرور امنیتی بیش از ۱۵ ثانیه طول کشید. اتصال اینترنت را بررسی و دوباره تلاش کنید.')),15000))
        const [aalResult,factorResult]=await Promise.race([checks,timeout])
        if(aalResult.error)throw aalResult.error
        if(factorResult.error)throw factorResult.error
        if(!active)return
        if(aalResult.data.currentLevel==='aal2'){
          setMfaMode('verified')
        }else{
          const verifiedTotp=(factorResult.data.totp||[]).find(f=>f.status==='verified')
          if(verifiedTotp){setMfaFactorId(verifiedTotp.id);setMfaMode('challenge')}
          else setMfaMode('enroll')
        }
      }catch(e){if(active){setMfaError(errText(e));setMfaMode('error')}}
      finally{if(active)setMfaReady(true)}
    })()
    return ()=>{active=false}
  },[session?.user?.id])
  useEffect(()=>{ if(session?.user && mfaReady && mfaMode==='verified') loadWorkspace() },[session?.user?.id,mfaReady,mfaMode,branchId,warehouseId])
  useEffect(()=>{ if(notice){const t=setTimeout(()=>setNotice(''),4000);return()=>clearTimeout(t)} },[notice])

  useEffect(()=>{
    let active=true
    if(!org?.id||!session?.user?.id){setSavedTransactionDraft(null);return}
    ;(async()=>{
      let localDraft=null
      try{localDraft=await loadTransactionFormDraft(org.id,session.user.id)}catch(e){}
      let cloudDraft=null
      if(navigator.onLine){
        try{
          const {data,error}=await supabase.rpc('get_offline_form_backup',{p_org_id:org.id})
          if(error)throw error
          cloudDraft=data?.payload?{...data.payload,updated_at:data.updated_at}:null
        }catch(e){if(active&&localDraft)setTransactionDraftNotice('پیش‌نویس محلی موجود است؛ پشتیبان ابری فعلاً در دسترس نیست.')}
      }
      if(!active)return
      const localTime=localDraft?.updated_at?new Date(localDraft.updated_at).getTime():0
      const cloudTime=cloudDraft?.updated_at?new Date(cloudDraft.updated_at).getTime():0
      const chosen=cloudTime>localTime?cloudDraft:localDraft||cloudDraft
      if(chosen){
        await saveTransactionFormDraft(chosen)
        if(active)setSavedTransactionDraft(chosen)
        if(navigator.onLine&&localTime>cloudTime){
          const {error}=await supabase.rpc('save_offline_form_backup',{p_payload:chosen})
          if(error)throw error
        }
      }else if(active)setSavedTransactionDraft(null)
    })().catch(()=>{})
    return()=>{active=false}
  },[org?.id,session?.user?.id])
  useEffect(()=>{
    if(!['purchase','sale'].includes(modal)||!org?.id||!session?.user?.id||savedTransactionDraft)return
    const form=modal==='purchase'?purchaseForm:saleForm
    const meaningful=Boolean(form.supplier_id||form.customer_id||form.invoice_no||lines.some(l=>l.product_id||Number(l.quantity)!==1||Number(l.unit_price)!==0||Number(l.discount)!==0||l.batch_number||l.expiry_date))
    if(!meaningful)return
    const timer=setTimeout(()=>{
      const draft={org_id:org.id,user_id:session.user.id,kind:modal,form,lines,branch_id:branchId,warehouse_id:warehouseId}
      saveTransactionFormDraft(draft).then(async()=>{
        if(navigator.onLine){
          const {error}=await supabase.rpc('save_offline_form_backup',{p_payload:draft})
          if(error)throw error
          setTransactionDraftNotice('پیش‌نویس فورم در این دستگاه و فضای ابری ذخیره شد.')
        }else setTransactionDraftNotice('پیش‌نویس فورم در همین دستگاه ذخیره شد؛ برای پشتیبان ابری اینترنت لازم است.')
      }).catch(()=>setTransactionDraftNotice('پیش‌نویس در دستگاه ذخیره شد؛ همگام‌سازی ابری انجام نشد.'))
    },700)
    return()=>clearTimeout(timer)
  },[modal,purchaseForm,saleForm,lines,org?.id,session?.user?.id,branchId,warehouseId,savedTransactionDraft])

  useEffect(()=>{
    if(modal==='purchase'&&purchaseForm.supplier_id) refreshPreviousBalance('purchase',purchaseForm.supplier_id,purchaseForm.currency)
    else if(modal==='sale'&&saleForm.customer_id) refreshPreviousBalance('sale',saleForm.customer_id,saleForm.currency)
    else {previousBalanceRequestRef.current+=1;setPreviousBalance(0);setPreviousBalanceLoading(false)}
  },[modal,purchaseForm.supplier_id,purchaseForm.currency,saleForm.customer_id,saleForm.currency,org?.id])

  function clearWorkspaceState() {
    setProfile(null);setOrg(null);setBranches([]);setBranchId('')
    setWarehouses([]);setWarehouseId('')
    setProducts([]);setParties([]);setStock([])
    setPurchases([]);setSales([]);setSupplierBills([]);setSupplierPayments([])
    setCustomerBills([]);setCustomerLedgerRows([]);setCustomerPayments([]);setExpenses([]);setPreviousBalance(0)
    setSelectedExpense(null)
    setStats({products:0,stock:0,purchases:0,sales:0,purchaseTotal:0,saleTotal:0})
    setPage('dashboard');setMobileNav(false);setSearch('');setModal('')
    setEmail('');setPassword('');setError('');setNotice('')
    setProductPickerSearch('');setQuickProduct(false);setLines([blankLine()])
    setProductForm({name:'',generic_name:'',manufacturer:'',country_of_origin:'',dosage_form:'قرص',strength:'',main_unit:'بسته',middle_unit:'پاکت',middle_per_main:'10',purchase_price:'0',sale_price:'0',min_stock:'0',expiry_tracking:true,description:''})
    setPartyForm({name:'',party_type:'customer',phone:'',address:'',pharmacy_name:'',contact_person:'',opening_balance:'0'})
    setPurchaseForm({supplier_id:'',invoice_no:'',purchase_date:today(),currency:'AFN',exchange_rate:'1',payment_type:'cash',payment_method:'cash',paid_amount:''})
    setSaleForm({customer_id:'',invoice_no:'',sale_date:today(),currency:'AFN',exchange_rate:'1',payment_type:'cash',payment_method:'cash',transfer_number:'',paid_amount:''})
    setExpenseForm({expense_date:today(),category:'کرایه دکان',description:'',amount:'',currency:'AFN',exchange_rate:'1',payment_method:'cash'})
    setPaymentForm({purchase_id:'',amount:'',payment_date:today(),payment_method:'cash',receipt_no:'',transfer_number:'',notes:''})
    setCustomerReceiptForm({customer_id:'',currency:'AFN',amount:'',payment_date:today(),payment_method:'cash',transfer_number:'',notes:''})
  }

  async function signIn(e) {
    e.preventDefault()
    if(busy)return
    setBusy(true);setError('')
    try {
      const {data,error}=await supabase.auth.signInWithPassword({email:email.trim(),password})
      if(error)setError(errText(error))
      else {setSession(data.session);setPassword('')}
    } catch(e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  async function beginMfaEnrollment(){
    if(mfaBusy)return
    setMfaBusy(true);setMfaError('')
    try{
      const {data:factorData,error:factorError}=await supabase.auth.mfa.listFactors()
      if(factorError)throw factorError
      const pending=(factorData.totp||[]).filter(f=>f.friendly_name?.startsWith('DawaHisab Pro - Google Authenticator')&&f.status!=='verified')
      for(const factor of pending){
        const {error:removeError}=await supabase.auth.mfa.unenroll({factorId:factor.id})
        if(removeError)throw removeError
      }
      const enrollmentName='DawaHisab Pro - Google Authenticator '+new Date().toISOString().replace(/[^0-9]/g,'').slice(0,14)
      const {data,error}=await supabase.auth.mfa.enroll({factorType:'totp',friendlyName:enrollmentName,issuer:'DawaHisab Pro'})
      if(error)throw error
      const qrDataUrl=await QRCode.toDataURL(data.totp.uri,{errorCorrectionLevel:'H',margin:3,width:320});setMfaFactorId(data.id);setMfaQr(qrDataUrl);setMfaSecret(data.totp.secret);setMfaMode('enroll-verify')
    }catch(e){setMfaError(errText(e))}
    finally{setMfaBusy(false)}
  }
  async function resetMfaEnrollment(){
    if(mfaBusy)return
    setMfaBusy(true);setMfaError('')
    try{
      const {data:factorData,error:factorError}=await supabase.auth.mfa.listFactors()
      if(factorError)throw factorError
      const pending=(factorData.totp||[]).filter(f=>f.status!=='verified'&&(
        f.friendly_name?.startsWith('DawaHisab Pro - Google Authenticator')||f.id===mfaFactorId
      ))
      for(const factor of pending){
        const {error}=await supabase.auth.mfa.unenroll({factorId:factor.id})
        if(error)throw error
      }
      const uniqueName='DawaHisab Pro - Google Authenticator '+crypto.randomUUID()
      const {data,error}=await supabase.auth.mfa.enroll({factorType:'totp',friendlyName:uniqueName,issuer:'DawaHisab Pro'})
      if(error)throw error
      const qrDataUrl=await QRCode.toDataURL(data.totp.uri,{errorCorrectionLevel:'H',margin:3,width:320});setMfaFactorId(data.id);setMfaQr(qrDataUrl);setMfaSecret(data.totp.secret);setMfaCode('');setMfaMode('enroll-verify')
    }catch(e){setMfaError(errText(e))}
    finally{setMfaBusy(false)}
  }
  async function verifyMfaEnrollment(){
    if(mfaBusy||!/^\d{6}$/.test(mfaCode.trim())){setMfaError('کُد شش‌رقمی برنامه را وارد کنید.');return}
    setMfaBusy(true);setMfaError('')
    try{
      const {data:challenge,error:challengeError}=await supabase.auth.mfa.challenge({factorId:mfaFactorId})
      if(challengeError)throw challengeError
      const {error}=await supabase.auth.mfa.verify({factorId:mfaFactorId,challengeId:challenge.id,code:mfaCode.trim()})
      if(error)throw error
      setMfaCode('');setMfaQr('');setMfaSecret('');setMfaMode('verified');setMfaReady(true)
    }catch(e){setMfaError(errText(e))}
    finally{setMfaBusy(false)}
  }
  async function verifyMfaLogin(){
    if(mfaBusy||!/^\d{6}$/.test(mfaCode.trim())){setMfaError('کُد شش‌رقمی برنامه را وارد کنید.');return}
    setMfaBusy(true);setMfaError('')
    try{
      const {data:challenge,error:challengeError}=await supabase.auth.mfa.challenge({factorId:mfaFactorId})
      if(challengeError)throw challengeError
      const {error}=await supabase.auth.mfa.verify({factorId:mfaFactorId,challengeId:challenge.id,code:mfaCode.trim()})
      if(error)throw error
      setMfaCode('');setMfaMode('verified');setMfaReady(true)
    }catch(e){setMfaError(errText(e))}
    finally{setMfaBusy(false)}
  }
  async function signOut() {
    if(busy)return
    setBusy(true);setError('')
    try {
      const {error}=await supabase.auth.signOut({scope:'local'})
      if(error)throw error
      workspaceLoadRef.current+=1
      authUserIdRef.current=null
      clearWorkspaceState()
      setSession(null)
      setMfaMode('idle');setMfaReady(true);setMfaFactorId('');setMfaQr('');setMfaSecret('');setMfaCode('');setMfaError('')
      setNotice('با موفقیت از حساب خارج شدید. برای ورود به حساب دیگر، ایمیل و رمز آن حساب را وارد کنید.')
    } catch(e) {
      setError('خروج از حساب انجام نشد: '+errText(e))
    } finally {
      setBusy(false)
    }
  }
  async function loadWorkspace() {
    const requestId=++workspaceLoadRef.current
    const userId=session?.user?.id
    const isCurrent=()=>workspaceLoadRef.current===requestId&&authUserIdRef.current===userId
    if(!userId)return
    setBusy(true); setError('')
    try {
      const {data:orgMember,error:mErr}=await supabase.from('org_members').select('org_id,role').eq('user_id',userId).limit(1).maybeSingle()
      if(!isCurrent())return
      if(mErr)throw mErr

      let orgId=orgMember?.org_id
      let branchMemberships=[]
      if(!orgMember){
        const {data:memberships,error:branchMemberError}=await supabase.from('branch_members').select('branch_id,role').eq('user_id',userId)
        if(!isCurrent())return
        if(branchMemberError)throw branchMemberError
        if(!memberships?.length)throw new Error('برای این حساب، عضویت سازمانی یا دسترسی به شعبه پیدا نشد.')
        const {data:assignedBranches,error:assignedBranchesError}=await supabase.from('branches').select('id,org_id').in('id',memberships.map(m=>m.branch_id)).eq('is_active',true).order('name')
        if(!isCurrent())return
        if(assignedBranchesError)throw assignedBranchesError
        if(!assignedBranches?.length)throw new Error('هیچ شعبهٔ فعال برای این حساب پیدا نشد.')
        orgId=assignedBranches[0].org_id
        branchMemberships=memberships.filter(m=>assignedBranches.some(b=>b.id===m.branch_id&&b.org_id===orgId))
        if(!branchMemberships.length)throw new Error('دسترسی فعال به شعبه پیدا نشد.')
      }

      const {data:organization,error:oErr}=await supabase.from('organizations').select('id,name,base_currency').eq('id',orgId).single()
      if(!isCurrent())return
      if(oErr)throw oErr

      const branchQuery=supabase.from('branches').select('id,name,code').eq('org_id',orgId).eq('is_active',true).order('name')
      const {data:allBranches,error:bErr}=orgMember
        ? await branchQuery
        : await branchQuery.in('id',branchMemberships.map(m=>m.branch_id))
      if(!isCurrent())return
      if(bErr)throw bErr
      const bs=allBranches||[]
      setOrg({...organization,role:orgMember?.role||'عضو شعبه',isBranchScoped:!orgMember})
      setBranches(bs)
      const chosen=branchId && bs.some(b=>b.id===branchId) ? branchId : bs?.[0]?.id || ''
      if(chosen!==branchId){setBranchId(chosen);return}
      if(!chosen)return
      const {data:ws,error:wErr}=await supabase.from('warehouses').select('id,name,branch_id').eq('org_id',orgId).eq('branch_id',chosen).eq('is_active',true).order('name')
      if(!isCurrent())return
      if(wErr)throw wErr
      setWarehouses(ws||[])
      const chosenWarehouse = warehouseId && (ws||[]).some(w=>w.id===warehouseId) ? warehouseId : ws?.[0]?.id || ''
      if(chosenWarehouse!==warehouseId) setWarehouseId(chosenWarehouse)
      await loadData(orgId,chosen,chosenWarehouse,requestId,userId)
    } catch(e){if(isCurrent())setError(errText(e))}
    finally {if(isCurrent())setBusy(false)}
  }
  async function loadData(orgId=org?.id, br=branchId, wh=warehouseId, requestId=workspaceLoadRef.current, userId=authUserIdRef.current, selectedMonth=dashboardMonth) {
    if(!orgId||!br)return
    const [monthYear,monthNumber]=String(selectedMonth||today().slice(0,7)).split('-').map(Number)
    const monthFrom=`${monthYear}-${String(monthNumber).padStart(2,'0')}-01`
    const monthTo=localDate(new Date(monthYear,monthNumber,1))
    const settled=await Promise.allSettled([
      supabase.from('products').select('id,name,generic_name,manufacturer,dosage_form,strength,main_unit,middle_unit,middle_per_main,purchase_price,sale_price,min_stock,is_active,expiry_tracking').eq('org_id',orgId).eq('is_active',true).order('name'),
      supabase.from('parties').select('id,name,party_type,phone,address,contact_person,pharmacy_name,opening_balance').eq('org_id',orgId).order('name'),
      wh ? supabase.from('current_stock').select('org_id,branch_id,warehouse_id,product_id,quantity').eq('org_id',orgId).eq('branch_id',br).eq('warehouse_id',wh) : Promise.resolve({data:[],error:null}),
      supabase.from('current_stock').select('warehouse_id,product_id,quantity').eq('org_id',orgId).eq('branch_id',br),
      supabase.from('purchases').select('id,invoice_no,purchase_date,total,paid,previous_balance,currency,status,supplier_id').eq('org_id',orgId).eq('branch_id',br).order('purchase_date',{ascending:false}).limit(8),
      supabase.from('sales').select('id,invoice_no,sale_date,total,paid,previous_balance,currency,status,customer_id').eq('org_id',orgId).eq('branch_id',br).order('sale_date',{ascending:false}).limit(8),
      supabase.from('party_invoice_balances').select('invoice_id,invoice_no,invoice_date,party_id,currency,invoice_total,paid_amount,returned_amount,remaining_amount').eq('org_id',orgId).eq('branch_id',br).eq('party_role','supplier').gt('remaining_amount',0).order('invoice_date',{ascending:true}),
      supabase.from('supplier_payments').select('id,supplier_id,purchase_id,amount,currency,payment_date,payment_method,receipt_no,notes').eq('org_id',orgId).eq('branch_id',br).order('payment_date',{ascending:false}).limit(100),
      supabase.from('party_invoice_balances').select('invoice_id,invoice_no,invoice_date,party_id,currency,invoice_total,paid_amount,returned_amount,remaining_amount').eq('org_id',orgId).eq('branch_id',br).eq('party_role','customer').gt('remaining_amount',0).order('invoice_date',{ascending:true}),
      supabase.from('customer_payments').select('id,customer_id,sale_id,amount,currency,payment_date,payment_method,receipt_no,notes').eq('org_id',orgId).eq('branch_id',br).order('payment_date',{ascending:false}).limit(100),
      supabase.from('party_ledger').select('party_id,party_type,currency,debit,credit').eq('org_id',orgId).eq('branch_id',br).eq('party_type','customer'),
      supabase.from('purchases').select('id,total,currency').eq('org_id',orgId).eq('branch_id',br).eq('status','posted').gte('purchase_date',monthFrom).lt('purchase_date',monthTo),
      supabase.from('sales').select('id,total,currency').eq('org_id',orgId).eq('branch_id',br).eq('status','posted').gte('sale_date',monthFrom).lt('sale_date',monthTo),
      supabase.from('expenses').select('id,expense_date,category,description,amount,currency,exchange_rate,payment_method,created_at').eq('org_id',orgId).eq('branch_id',br).order('expense_date',{ascending:false}).limit(200)
    ])
    if(workspaceLoadRef.current!==requestId||authUserIdRef.current!==userId)return
    const requestNames=['اجناس','مشتریان و فروشندگان','موجودی گدام انتخاب‌شده','موجودی تمام گدام‌ها','بیل‌های خرید','بیل‌های فروش','بدهی فروشندگان','پرداخت‌های فروشندگان','بدهی مشتریان','رسیدهای مشتریان','گردش حساب مشتریان','خریدهای ماه جاری','فروش‌های ماه جاری','مصارف دواخانه']
    const failures=[]
    const results=settled.map((item,index)=>{
      if(item.status==='rejected'){
        failures.push(requestNames[index]+': '+errText(item.reason))
        return {data:[]}
      }
      if(item.value.error){
        failures.push(requestNames[index]+': '+errText(item.value.error))
        return {data:[]}
      }
      return item.value
    })
    setError(failures.length ? 'بارگذاری بعضی معلومات با مشکل روبه‌رو شد: '+failures.join(' | ') : '')
    const [p,pa,st,allStock,pu,sa,sb,sp,cb,cp,cl,pm,sm,ex]=results.map(r=>r.data||[])
    setProducts(p);setParties(pa);setStock(st);setPurchases(pu);setSales(sa);setSupplierBills(sb);setSupplierPayments(sp);setCustomerBills(cb);setCustomerLedgerRows(cl);setCustomerPayments(cp);setExpenses(ex)
    setStats({
      products:new Set(allStock.filter(x=>Number(x.quantity||0)>0).map(x=>x.product_id)).size,
      stock:allStock.reduce((a,x)=>a+Number(x.quantity||0),0),
      stockByWarehouse:warehouses.map(w=>({id:w.id,name:w.name,quantity:allStock.filter(x=>x.warehouse_id===w.id).reduce((sum,x)=>sum+Number(x.quantity||0),0),products:new Set(allStock.filter(x=>x.warehouse_id===w.id&&Number(x.quantity||0)>0).map(x=>x.product_id)).size})),
      purchases:pm.length,sales:sm.length,
      purchaseTotal:pm.reduce((a,x)=>a+Number(x.total||0),0),
      saleTotal:sm.reduce((a,x)=>a+Number(x.total||0),0),
      purchaseByCurrency:pm.reduce((a,x)=>({...a,[x.currency||'AFN']:(a[x.currency||'AFN']||0)+Number(x.total||0)}),{}),
      saleByCurrency:sm.reduce((a,x)=>({...a,[x.currency||'AFN']:(a[x.currency||'AFN']||0)+Number(x.total||0)}),{})
    })
  }


  const filteredProducts=useMemo(()=>products.filter(p=>(p.name+' '+(p.generic_name||'')+' '+(p.manufacturer||'')).toLowerCase().includes(search.toLowerCase())),[products,search])
  const pickerProducts=useMemo(()=>products.filter(p=>(p.name+' '+(p.generic_name||'')+' '+(p.manufacturer||'')).toLowerCase().includes(productPickerSearch.trim().toLowerCase())),[products,productPickerSearch])
  const filteredParties=useMemo(()=>parties.filter(p=>(p.name+' '+(p.phone||'')).toLowerCase().includes(search.toLowerCase())),[parties,search])
  const productById=id=>products.find(p=>p.id===id)
  const partyById=id=>parties.find(p=>p.id===id)
  function partyBalanceDisplay(p){
    if(p.party_type==='supplier')return money(p.opening_balance||0,'AFN')
    const totals=customerLedgerRows.filter(row=>row.party_id===p.id).reduce((acc,row)=>{
      const currency=row.currency||'AFN'
      acc[currency]=(acc[currency]||0)+Number(row.debit||0)-Number(row.credit||0)
      return acc
    },{})
    const entries=Object.entries(totals)
    return entries.length?entries.map(([currency,amount])=>money(amount,currency)).join(' / '):money(0,'AFN')
  }
  const lineTotal=lines.reduce((a,l)=>a+Math.max(0,Number(l.quantity||0)*Number(l.unit_price||0)-Number(l.discount||0)),0)
  const currentTitle=nav.find(n=>n.id===page)?.label||'داشبورد'
  const selectedSupplierBill=supplierBills.find(b=>b.invoice_id===paymentForm.purchase_id)
  const supplierPaymentRemaining=Math.max(0,Number(selectedSupplierBill?.remaining_amount||0)-Number(paymentForm.amount||0))
  const supplierPaymentCurrency=selectedSupplierBill?.currency||'AFN'
  const customerAccountBalances=Object.values(customerLedgerRows.reduce((acc,row)=>{
    const key=row.party_id+'|'+(row.currency||'AFN')
    if(!acc[key])acc[key]={party_id:row.party_id,currency:row.currency||'AFN',remaining_amount:0,bill_count:0}
    acc[key].remaining_amount+=Number(row.debit||0)-Number(row.credit||0)
    return acc
  },{})).map(account=>({
    ...account,
    bill_count:customerBills.filter(b=>b.party_id===account.party_id&&b.currency===account.currency).length
  })).filter(account=>account.remaining_amount>0.0001)
    .sort((a,b)=>(partyById(a.party_id)?.name||'').localeCompare(partyById(b.party_id)?.name||'')||a.currency.localeCompare(b.currency))
  const customerReceiptCustomers=[...new Set(customerAccountBalances.map(x=>x.party_id))]
  const selectedCustomerAccount=customerAccountBalances.find(x=>x.party_id===customerReceiptForm.customer_id&&x.currency===customerReceiptForm.currency)
  const customerReceiptRemaining=Math.max(0,Number(selectedCustomerAccount?.remaining_amount||0)-Number(customerReceiptForm.amount||0))
  const customerReceiptCurrency=customerReceiptForm.currency||'AFN'

  function printProducts() {
    const escPrint = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
    const rows = filteredProducts.map((p,i)=>'<tr><td>'+(i+1)+'</td><td>'+escPrint(p.name)+'</td><td>'+escPrint([p.strength,p.dosage_form].filter(Boolean).join(' · ')||'—')+'</td><td>'+escPrint(p.main_unit||'بسته')+'</td><td>'+escPrint(money(p.purchase_price))+'</td><td>'+escPrint(money(p.sale_price))+'</td><td>فعال</td></tr>').join('')
    const w=window.open('','_blank')
    if(!w){setError('اجازه بازشدن پنجره چاپ را بدهید و دوباره کوشش کنید.');return}
    const html='<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>فهرست اجناس</title><style>@page{size:A4 portrait;margin:12mm}body{font-family:Arial,sans-serif;color:#172033}h2{text-align:center;margin:0 0 8px}.meta{text-align:center;color:#555;margin-bottom:16px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #aab2bf;padding:7px;text-align:right;font-size:11px}th{background:#eef2f7}tfoot td{font-weight:bold}</style></head><body><h2>فهرست اجناس دواخانه</h2><div class="meta">تاریخ چاپ: '+escPrint(new Date().toLocaleDateString('en-GB'))+' · تعداد اجناس: '+filteredProducts.length+'</div><table><thead><tr><th>شماره</th><th>نام جنس</th><th>دوز و شکل</th><th>واحد اصلی</th><th>قیمت خرید</th><th>قیمت فروش</th><th>وضعیت</th></tr></thead><tbody>'+rows+'</tbody></table><script>window.onload=function(){window.print()}<\\/script></body></html>'
    w.document.write(html);w.document.close()
  }

  async function saveProduct(e) {    e.preventDefault(); if(saving||!productForm.name.trim())return
    setSaving(true);setError('')
    const payload={...productForm,org_id:org.id,name:productForm.name.trim(),middle_per_main:Number(productForm.middle_per_main||1),purchase_price:Number(productForm.purchase_price||0),sale_price:Number(productForm.sale_price||0),min_stock:Number(productForm.min_stock||0)}
    delete payload.id
    const {data,error}=await supabase.from('products').insert(payload).select('id').single()
    if(error)setError(errText(error))
    else {setNotice('جنس جدید ثبت شد.');setModal('');setProductForm({name:'',generic_name:'',manufacturer:'',country_of_origin:'',dosage_form:'قرص',strength:'',main_unit:'بسته',middle_unit:'پاکت',middle_per_main:'10',purchase_price:'0',sale_price:'0',min_stock:'0',expiry_tracking:true,description:''});await loadData()}
    setSaving(false)
  }
  async function saveParty(e) {
    e.preventDefault();if(saving||!partyForm.name.trim())return
    setSaving(true);setError('')
    const openingBalance=Number(partyForm.opening_balance||0)
    if(!Number.isFinite(openingBalance)||openingBalance<0){setError('بلانس افتتاحیه باید صفر یا بیشتر باشد.');setSaving(false);return}
    const payload={name:partyForm.name.trim(),party_type:partyForm.party_type,phone:partyForm.phone.trim()||null,address:partyForm.address.trim()||null,pharmacy_name:partyForm.pharmacy_name.trim()||null,contact_person:partyForm.contact_person.trim()||null,opening_balance:openingBalance}
    const result=editingPartyId
      ? await supabase.from('parties').update(payload).eq('id',editingPartyId).eq('org_id',org.id).select('id').single()
      : await supabase.from('parties').insert({...payload,org_id:org.id,branch_id:branchId}).select('id').single()
    if(result.error){setError(errText(result.error));setSaving(false);return}
    const savedPartyId=result.data.id
    const openingRole=partyForm.party_type==='supplier'?'supplier':'customer'
    const openingBranch=(editingPartyId?parties.find(p=>p.id===editingPartyId)?.branch_id:null)||branchId
    const {error:openingDeleteError}=await supabase.from('party_opening_balances').delete().eq('org_id',org.id).eq('party_id',savedPartyId).eq('currency','AFN')
    if(openingDeleteError){setError('معلومات طرف حساب ذخیره شد، اما بلانس افتتاحیه در دفتر حساب ثبت نشد: '+errText(openingDeleteError));setSaving(false);return}
    if(openingBalance>0){
      const openingRow={org_id:org.id,branch_id:openingBranch,party_id:savedPartyId,party_role:openingRole,currency:'AFN',debit:openingRole==='customer'?openingBalance:0,credit:openingRole==='supplier'?openingBalance:0,opening_date:'1900-01-01',notes:'بلانس افتتاحیه از فورم طرف حساب'}
      const {error:openingError}=await supabase.from('party_opening_balances').upsert(openingRow,{onConflict:'party_id,party_role,currency'})
      if(openingError){setError('معلومات طرف حساب ذخیره شد، اما بلانس افتتاحیه در دفتر حساب ثبت نشد: '+errText(openingError));setSaving(false);return}
    }
    setNotice(editingPartyId?'معلومات و بلانس طرف حساب اصلاح شد.':'طرف حساب و بلانس افتتاحیه ثبت شد.')
    setModal('');setEditingPartyId(null);setPartyForm({name:'',party_type:'customer',phone:'',address:'',pharmacy_name:'',contact_person:'',opening_balance:'0'});await loadData()
    setSaving(false)
  }
  function editParty(p){
    setEditingPartyId(p.id)
    setPartyForm({name:p.name||'',party_type:p.party_type||'customer',phone:p.phone||'',address:p.address||'',pharmacy_name:p.pharmacy_name||'',contact_person:p.contact_person||'',opening_balance:String(p.opening_balance??0)})
    setError('');setModal('party')
  }
  async function deleteParty(p){
    if(!window.confirm('طرف حساب «'+p.name+'» حذف شود؟ اگر این مشتری یا فروشنده در بیل‌ها یا رسیدها سابقه داشته باشد، حذف انجام نمی‌شود تا سوابق مالی محفوظ بماند.'))return
    setBusy(true);setError('')
    const {error}=await supabase.from('parties').delete().eq('id',p.id).eq('org_id',org.id).select('id').single()
    if(error){
      const message=String(error.message||'')
      setError(/foreign key|violates/i.test(message)?'این طرف حساب سابقهٔ بیل، پرداخت یا سفارش دارد و برای حفظ سوابق مالی حذف نمی‌شود.': 'حذف طرف حساب انجام نشد: '+message)
    }else{setNotice('طرف حساب حذف شد.');await loadData()}
    setBusy(false)
  }
  async function saveExpense(e) {
    e.preventDefault()
    if(saving)return
    const amount=Number(expenseForm.amount), rate=Number(expenseForm.exchange_rate)
    if(!expenseForm.category.trim()||!Number.isFinite(amount)||amount<=0||!Number.isFinite(rate)||rate<=0||(expenseForm.currency==='AFN'&&rate!==1)||(expenseForm.currency==='USD'&&(!expenseForm.exchange_rate||rate===1))){setError('نوع مصرف و مبلغ درست را وارد کنید.');return}
    setSaving(true);setError('')
    const {error}=await supabase.from('expenses').insert({org_id:org.id,branch_id:branchId,expense_date:expenseForm.expense_date||today(),category:expenseForm.category.trim(),description:expenseForm.description.trim()||null,amount,currency:expenseForm.currency||'AFN',exchange_rate:Number(expenseForm.exchange_rate||1),payment_method:expenseForm.payment_method||'cash'})
    if(error)setError('مصرف ثبت نشد: '+errText(error))
    else{setNotice('مصرف دواخانه ثبت شد.');setModal('');setExpenseForm({expense_date:today(),category:'کرایه دکان',description:'',amount:'',currency:'AFN',exchange_rate:'1',payment_method:'cash'});await loadData()}
    setSaving(false)
  }
  async function deleteExpense(id){
    if(!window.confirm('این مصرف حذف شود؟'))return
    setBusy(true);setError('')
    const {error}=await supabase.from('expenses').delete().eq('id',id)
    if(error)setError('مصرف حذف نشد: '+errText(error));else{setNotice('مصرف حذف شد.');await loadData()}
    setBusy(false)
  }
  function printExpense(expense){
    const w=window.open('','_blank')
    if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
    const safe=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
    const index=expenses.findIndex(x=>x.id===expense.id)+1
    const details=[expense.expense_date,expense.description].filter(Boolean).join(' - ')||'—'
    w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>رسید مصرف</title><style>@page{size:A4 portrait;margin:18mm}*{box-sizing:border-box}body{font-family:Tahoma,Arial,sans-serif;color:#172033;margin:0;font-size:13px}.sheet{min-height:255mm;border:1px solid #d8dee9;padding:18mm 15mm;position:relative}.top{border-bottom:3px solid #243b63;padding-bottom:18px;margin-bottom:30px}.brand{font-size:13px;color:#64748b;letter-spacing:.3px}.title{font-size:25px;font-weight:800;margin:12px 0 5px;color:#172b4d}.subtitle{color:#64748b;font-size:12px}.meta{display:flex;justify-content:space-between;margin:22px 0;padding:13px 16px;background:#f3f6fb;border:1px solid #e2e8f0;border-radius:8px}.meta b{color:#334155}.meta span{color:#0f172a}table{width:100%;border-collapse:collapse;margin-top:26px}th{background:#243b63;color:white;font-weight:700;padding:14px 10px;text-align:right}td{border:1px solid #d8dee9;padding:16px 10px;text-align:right;vertical-align:top}tbody tr:nth-child(even){background:#f8fafc}.total{direction:ltr;text-align:left;margin:30px auto 0 0;width:30%;padding:10px 12px;border:2px solid #243b63;border-radius:8px;font-size:14px;font-weight:800;color:#172b4d;display:flex;justify-content:space-between;gap:12px}.foot{position:absolute;bottom:14mm;right:15mm;left:15mm;border-top:1px solid #e2e8f0;padding-top:10px;display:flex;justify-content:space-between;color:#64748b;font-size:10px}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}.sheet{border:0;min-height:255mm}}</style></head><body><main class="sheet"><header class="top"><div class="brand">DAWA HISAB PRO · حسابداری دواخانه</div><div class="title">رسید مصرف دواخانه</div><div class="subtitle">سند ثبت مصارف</div></header><div class="meta"><div><b>شماره:</b> <span>'+index+'</span></div><div><b>تاریخ:</b> <span>'+safe(expense.expense_date)+'</span></div></div><table><thead><tr><th>شماره</th><th>نوع مصرف</th><th>تاریخ</th><th>توضیحات</th><th>نوع پرداخت</th><th>مبلغ</th></tr></thead><tbody><tr><td>'+index+'</td><td>'+safe(expense.category)+'</td><td>'+safe(expense.expense_date)+'</td><td>'+safe(expense.description||'—')+'</td><td>'+safe(expense.payment_method==='bank'?'بانکی':expense.payment_method==='hawala'?'حواله':'نقدی')+'</td><td>'+safe(money(expense.amount,expense.currency||'AFN'))+'</td></tr></tbody></table><div class="total">جمع مبلغ: '+safe(money(expense.amount,expense.currency||'AFN'))+'</div><footer class="foot"><span>رسید مصارف دواخانه</span><span>DAWA HISAB PRO</span></footer></main><script>window.onload=function(){window.print()}<\\/script></body></html>')
    w.document.close()
  }
  function printExpenseList(){
    const w=window.open('','_blank')
    if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
    const safe=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
    const totalsByCurrency=expenses.reduce((acc,x)=>({...acc,[x.currency||'AFN']:(acc[x.currency||'AFN']||0)+Number(x.amount||0)}),{})
    const totalLabel=Object.entries(totalsByCurrency).map(([currency,amount])=>money(amount,currency)).join(' / ')
    const rows=expenses.map((x,i)=>'<tr><td>'+(i+1)+'</td><td>'+safe(x.category)+'</td><td>'+safe(x.expense_date||'—')+'</td><td>'+safe(x.description||'—')+'</td><td>'+safe(x.payment_method==='bank'?'بانکی':x.payment_method==='hawala'?'حواله':'نقدی')+'</td><td>'+safe(money(x.amount,x.currency||'AFN'))+'</td></tr>').join('')
    w.document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>فهرست مصارف دواخانه</title><style>@page{size:A4 portrait;margin:16mm}*{box-sizing:border-box}body{font-family:Tahoma,Arial,sans-serif;color:#172033;margin:0;font-size:12px}.sheet{width:100%}.top{border-bottom:3px solid #243b63;padding-bottom:16px;margin-bottom:24px}.brand{font-size:12px;color:#64748b}.title{font-size:23px;font-weight:800;margin:10px 0 5px;color:#172b4d}.subtitle{color:#64748b}.summary{display:flex;justify-content:space-between;background:#f3f6fb;border:1px solid #e2e8f0;padding:12px 15px;margin:18px 0}table{width:100%;border-collapse:collapse}th{background:#243b63;color:white;padding:11px 9px;text-align:right}td{border:1px solid #d8dee9;padding:10px 9px;text-align:right}tbody tr:nth-child(even){background:#f8fafc}.total{direction:ltr;text-align:left;margin:24px auto 0 0;width:30%;padding:10px 12px;border:2px solid #243b63;border-radius:7px;font-size:14px;font-weight:800;color:#172b4d;display:flex;justify-content:space-between;gap:12px}.foot{border-top:1px solid #e2e8f0;margin-top:35px;padding-top:10px;display:flex;justify-content:space-between;color:#64748b;font-size:10px}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body><main class="sheet"><header class="top"><div class="brand">DAWA HISAB PRO · حسابداری دواخانه</div><div class="title">فهرست مصارف دواخانه</div><div class="subtitle">گزارش مصارف ثبت‌شده</div></header><div class="summary"><span>تعداد مصارف: '+expenses.length+'</span><span>تاریخ چاپ: '+safe(today())+'</span></div><table><thead><tr><th>شماره</th><th>نوع مصرف</th><th>تاریخ</th><th>توضیحات</th><th>نوع پرداخت</th><th>مبلغ</th></tr></thead><tbody>'+rows+'</tbody></table><div class="total">جمع مبلغ: '+safe(totalLabel)+'</div><footer class="foot"><span>گزارش مصارف دواخانه</span><span>DAWA HISAB PRO</span></footer></main><script>window.onload=function(){window.print()}<\\/script></body></html>')
    w.document.close()
  }

  async function saveCustomerReceipt(e) {
    e.preventDefault()
    if(saving)return
    const amount=Number(customerReceiptForm.amount)
    const account=customerAccountBalances.find(x=>x.party_id===customerReceiptForm.customer_id&&x.currency===customerReceiptForm.currency)
    if(!account){setError('مشتری دارای باقی‌داری را انتخاب کنید.');return}
    if(!Number.isFinite(amount)||amount<=0){setError('مبلغ دریافت باید بیشتر از صفر باشد.');return}
    if(amount>Number(account.remaining_amount)){setError('مبلغ دریافت از مجموع باقی‌داری مشتری بیشتر است.');return}
    setSaving(true);setError('')
    try {
      const {data,error}=await supabase.rpc('record_customer_account_payment',{
        p_branch_id:branchId,p_customer_id:customerReceiptForm.customer_id,
        p_currency:customerReceiptForm.currency,p_amount:amount,
        p_payment_date:customerReceiptForm.payment_date||today(),p_receipt_no:null,
        p_notes:[customerReceiptForm.payment_method==='hawala'&&customerReceiptForm.transfer_number?'شماره حواله: '+customerReceiptForm.transfer_number.trim():'',customerReceiptForm.notes||''].filter(Boolean).join(' | ')||null,p_payment_method:customerReceiptForm.payment_method||'cash'
      })
      if(error)throw error
      setNotice('رسید از مجموع حساب مشتری ثبت شد. شماره رسید: '+(data?.receipt_no||'—'))
      setModal('');setCustomerReceiptForm({customer_id:'',currency:'AFN',amount:'',payment_date:today(),payment_method:'cash',notes:''})
      await loadData()
    } catch(err){setError('رسید مشتری ثبت نشد: '+errText(err))}
    setSaving(false)
  }

  async function saveSupplierPayment(e) {
    e.preventDefault()
    if(saving)return
    const amount=Number(paymentForm.amount)
    if(!paymentForm.purchase_id) {setError('بل خرید را انتخاب کنید.');return}
    if(!Number.isFinite(amount)||amount<=0) {setError('مبلغ پرداخت باید بیشتر از صفر باشد.');return}
    const bill=supplierBills.find(x=>x.invoice_id===paymentForm.purchase_id)
    if(!bill||amount>Number(bill.remaining_amount)) {setError('مبلغ از بدهی باقی‌مانده این بل بیشتر است.');return}
    setSaving(true);setError('')
    try {
      const {data,error}=await supabase.rpc('record_supplier_payment',{
        p_purchase_id:paymentForm.purchase_id,
        p_amount:amount,
        p_payment_date:paymentForm.payment_date||today(),
        p_receipt_no:null,
        p_notes:[paymentForm.payment_method==='hawala'&&paymentForm.transfer_number?'شماره حواله: '+paymentForm.transfer_number.trim():'',paymentForm.notes||''].filter(Boolean).join(' | ')||null,
        p_payment_method:paymentForm.payment_method||'cash'
      })
      if(error)throw error
      setNotice('پرداخت فروشنده ثبت شد. شماره رسید: '+(data?.receipt_no||'—'))
      setModal('')
      setPaymentForm({purchase_id:'',amount:'',payment_date:today(),payment_method:'cash',receipt_no:'',notes:''})
      await loadData()
    } catch(err){setError('پرداخت ثبت نشد: '+errText(err))}
    setSaving(false)
  }
  async function refreshPreviousBalance(kind,partyId,currency){
    const requestId=++previousBalanceRequestRef.current
    if(!org?.id||!partyId){setPreviousBalance(0);setPreviousBalanceLoading(false);return}
    setPreviousBalanceLoading(true)
    const {data,error}=await supabase.from('party_invoice_balances').select('remaining_amount').eq('org_id',org.id).eq('party_id',partyId).eq('party_role',kind==='purchase'?'supplier':'customer').eq('currency',currency||'AFN').gt('remaining_amount',0)
    if(requestId!==previousBalanceRequestRef.current)return
    if(error){setPreviousBalance(0);setError('باقی‌داری قبلی بارگذاری نشد: '+error.message)}
    else setPreviousBalance((data||[]).reduce((sum,row)=>sum+Number(row.remaining_amount||0),0))
    setPreviousBalanceLoading(false)
  }
  function updateLine(i,key,value){setLines(old=>old.map((l,n)=>n===i?{...l,[key]:value}:l))}
  function resetTransaction(kind){
    if(savedTransactionDraft){setError('یک فورم نیمه‌کاره موجود است؛ ابتدا آن را بازیابی یا حذف کنید.');return}
    setLines([blankLine()]);setProductPickerSearch('')
    if(kind==='purchase')setPurchaseForm({supplier_id:'',invoice_no:'',purchase_date:today(),currency:'AFN',exchange_rate:'1',payment_type:'cash',payment_method:'cash',paid_amount:''})
    else setSaleForm({customer_id:'',invoice_no:'',sale_date:today(),currency:'AFN',exchange_rate:'1',payment_type:'cash',payment_method:'cash',paid_amount:''})
    setModal(kind)
  }
  async function addQuickProduct(e) {
    e.preventDefault();if(saving)return;setSaving(true)
    const payload={...productForm,org_id:org.id,name:productForm.name.trim(),middle_per_main:Number(productForm.middle_per_main||1),purchase_price:Number(productForm.purchase_price||0),sale_price:Number(productForm.sale_price||0),min_stock:Number(productForm.min_stock||0)}
    const {data,error}=await supabase.from('products').insert(payload).select('id').single()
    if(error)setError(errText(error))
    else {await loadData();setLines(old=>old.map((l,i)=>i===0&&!l.product_id?{...l,product_id:data.id,unit_price:String(modal==='purchase'?productForm.purchase_price:productForm.sale_price)}:l));setQuickProduct(false);setNotice('جنس ثبت شد و به سند اضافه گردید.')}
    setSaving(false)
  }
  function kindPrice(id){const p=products.find(x=>x.id===id);return p?.purchase_price||0}

  async function restoreSavedTransactionDraft(){
    if(!savedTransactionDraft||savedTransactionDraft.org_id!==org?.id||savedTransactionDraft.user_id!==session?.user?.id)return
    if(savedTransactionDraft.kind==='purchase')setPurchaseForm(savedTransactionDraft.form)
    else setSaleForm(savedTransactionDraft.form)
    setLines(Array.isArray(savedTransactionDraft.lines)&&savedTransactionDraft.lines.length?savedTransactionDraft.lines:[blankLine()])
    setModal(savedTransactionDraft.kind)
    setSavedTransactionDraft(null)
    setTransactionDraftNotice('پیش‌نویس نیمه‌کاره بازیابی شد؛ هنوز هیچ سندی ثبت نشده است.')
  }
  async function discardSavedTransactionDraft(){
    if(!org?.id||!session?.user?.id)return
    if(!window.confirm('پیش‌نویس نیمه‌کاره از فضای ابری و همه دستگاه‌ها حذف شود؟'))return
    if(!navigator.onLine){setError('برای حذف پیش‌نویس از همه دستگاه‌ها، ابتدا اینترنت را وصل کنید.');return}
    try{
      const {error}=await supabase.rpc('delete_offline_form_backup',{p_org_id:org.id})
      if(error)throw error
      await deleteTransactionFormDraft(org.id,session.user.id)
      setSavedTransactionDraft(null);setTransactionDraftNotice('پیش‌نویس از فضای ابری و این دستگاه حذف شد.')
    }catch(e){setError(errText(e))}
  }

  async function saveTransaction(kind,e) {
    e.preventDefault()
    if(saving)return
    if(!warehouseId){setError('لطفاً گدام را انتخاب کنید.');return}
    const valid=lines.filter(l=>l.product_id&&Number(l.quantity)>0&&Number(l.unit_price)>=0)
    if(!valid.length){setError('حداقل یک جنس با مقدار درست اضافه کنید.');return}
    if(valid.some(l=>!Number.isFinite(Number(l.quantity))||!Number.isFinite(Number(l.unit_price))||!Number.isFinite(Number(l.discount||0))||Number(l.discount||0)>Number(l.quantity)*Number(l.unit_price))){setError('مقدار، قیمت یا تخفیف یکی از اجناس درست نیست.');return}
    if(kind==='purchase'&&valid.some(l=>productById(l.product_id)?.expiry_tracking!==false&&!l.expiry_date)){setError('تاریخ انقضای اجناسی را که پیگیری تاریخ انقضا دارند وارد کنید. شماره بچ اختیاری است.');return}
    setSaving(true);setError('')
    let createdDocumentId=null
    try {
      const isPurchase=kind==='purchase', form=isPurchase?purchaseForm:saleForm
      const requiredPartyId=form[isPurchase?'supplier_id':'customer_id']
      if(!requiredPartyId)throw new Error(isPurchase?'برای ثبت خرید، حتماً نام فروشنده را انتخاب کنید.':'برای ثبت فروش، حتماً نام مشتری را انتخاب کنید.')
      const rate=Number(form.exchange_rate)
      if(!Number.isFinite(rate)||rate<=0||(form.currency==='AFN'&&rate!==1)||(form.currency==='USD'&&(!form.exchange_rate||rate===1)))throw new Error('نرخ تبدیل درست نیست؛ نرخ یک دالر را به افغانی وارد کنید.')
      const total=valid.reduce((a,l)=>a+Math.max(0,Number(l.quantity)*Number(l.unit_price)-Number(l.discount||0)),0)
      const paid=['cash','hawala'].includes(form.payment_type)?total:form.payment_type==='credit'?0:Number(form.paid_amount||0)
      if(form.payment_type!=='cash'&&!(isPurchase?form.supplier_id:form.customer_id))throw new Error(isPurchase?'برای خرید نسیه یا قسمی، فروشنده را انتخاب کنید تا بدهی او ثبت شود.':'برای فروش نسیه یا قسمی، مشتری را انتخاب کنید تا بدهی او ثبت شود.')
      if(!Number.isFinite(paid)||paid<0||paid>total)throw new Error('مبلغ پرداخت‌شده درست نیست.')
      if(form.payment_type==='partial'&&(paid<=0||paid>=total))throw new Error('در پرداخت قسمی، مبلغ پرداخت باید بیشتر از صفر و کمتر از مجموع بل باشد.')
       if(((isPurchase&&form.payment_type==='hawala')||(isPurchase&&form.payment_type==='partial'&&form.payment_method==='hawala')||(!isPurchase&&form.payment_type!=='credit'&&form.payment_method==='hawala'))&&!String(form.transfer_number||'').trim())throw new Error('شماره حواله را وارد کنید.')
      const selectedPartyId=form[isPurchase?'supplier_id':'customer_id']
      if(!navigator.onLine){
        if(!session?.user?.id||!org?.id||!branchId||!warehouseId)throw new Error('برای ذخیرهٔ پیش‌نویس آفلاین، حساب، سازمان، شعبه و گدام باید قبلاً بارگذاری شده باشند.')
        const draft={
          kind:isPurchase?'purchase':'sale',
          org_id:org.id,user_id:session.user.id,branch_id:branchId,warehouse_id:warehouseId,
          party_id:selectedPartyId||null,
          currency:form.currency,exchange_rate:Number(form.exchange_rate||1),
          document_date:form[isPurchase?'purchase_date':'sale_date'],
          payment_type:form.payment_type,payment_method:(isPurchase&&form.payment_type==='hawala')?'hawala':(form.payment_method||'cash'),transfer_number:form.transfer_number||null,
          total,paid,
          items:valid.map(line=>({
            product_id:line.product_id,product_name:productById(line.product_id)?.name||'جنس',
            quantity:Number(line.quantity),unit_price:Number(line.unit_price),discount:Number(line.discount||0),
            batch_number:isPurchase?(line.batch_number.trim()||''):null,
            expiry_date:isPurchase?(line.expiry_date||null):null
          }))
        }
        await saveOfflineDraft(draft)
        setNotice('پیش‌نویس آفلاین در دستگاه ذخیره شد؛ پس از اتصال اینترنت میان دستگاه‌های همین حساب پشتیبان می‌شود. هنوز بیل، صندوق و موجودی تغییر نکرده است.')
        setModal('');setLines([blankLine()])
        setSaving(false)
        return
      }
      if(!isPurchase){
        const requiredByProduct={}
        for(const line of valid) requiredByProduct[line.product_id]=(requiredByProduct[line.product_id]||0)+Number(line.quantity)
        const productIds=Object.keys(requiredByProduct)
        const {data:batchRows,error:stockError}=await supabase.from('batch_stock')
          .select('product_id,current_quantity,expiry_date')
          .eq('org_id',org.id).eq('branch_id',branchId).eq('warehouse_id',warehouseId)
          .gt('current_quantity',0).in('product_id',productIds)
        if(stockError)throw new Error('موجودی گدام بررسی نشد؛ فروش ثبت نگردید: '+stockError.message)
        const availableByProduct={}
        const currentDay=today()
        for(const row of batchRows||[]){
          const product=productById(row.product_id)
          const usable=product?.expiry_tracking===false||Boolean(row.expiry_date&&row.expiry_date>=currentDay)
          if(usable)availableByProduct[row.product_id]=(availableByProduct[row.product_id]||0)+Number(row.current_quantity||0)
        }
        const shortages=productIds.filter(id=>(availableByProduct[id]||0)+1e-9<requiredByProduct[id])
        if(shortages.length){
          const details=shortages.map(id=>{
            const name=productById(id)?.name||'جنس انتخاب‌شده'
            return name+' (درخواست: '+requiredByProduct[id]+'، موجود: '+(availableByProduct[id]||0)+')'
          }).join('؛ ')
          throw new Error('موجودی کافی نیست. این جنس‌ها در گدام انتخاب‌شده موجودی کافی ندارند: '+details+'. بیل فروش ثبت نشد.')
        }
      }
      let previousBalanceAmount=0
      if(selectedPartyId){
        const {data:priorRows,error:priorError}=await supabase.from('party_invoice_balances').select('remaining_amount').eq('org_id',org.id).eq('party_id',selectedPartyId).eq('party_role',isPurchase?'supplier':'customer').eq('currency',form.currency).gt('remaining_amount',0)
        if(priorError)throw new Error('باقی‌داری قبلی بارگذاری نشد: '+priorError.message)
        previousBalanceAmount=(priorRows||[]).reduce((sum,row)=>sum+Number(row.remaining_amount||0),0)
      }
      const table=isPurchase?'purchases':'sales'
      const {data:nextInvoiceNo,error:numberError}=await supabase.rpc('next_document_number',{
        p_branch_id:branchId,
        p_document_type:isPurchase?'purchase':'sale'
      })
      if(numberError)throw numberError
      const head={
        org_id:org.id,branch_id:branchId,warehouse_id:warehouseId,
        [isPurchase?'supplier_id':'customer_id']:form[isPurchase?'supplier_id':'customer_id']||null,
        invoice_no:nextInvoiceNo,
        currency:form.currency,exchange_rate:Number(form.exchange_rate||1),total,paid,previous_balance:previousBalanceAmount,payment_method:(isPurchase&&form.payment_type==='hawala')?'hawala':(form.payment_method||'cash'),
        ...(isPurchase?{transfer_number:['hawala','partial'].includes(form.payment_type)&&form.payment_method==='hawala'?String(form.transfer_number).trim():null}:{transfer_number:form.payment_type!=='credit'&&form.payment_method==='hawala'?String(form.transfer_number).trim():null}),
        [isPurchase?'purchase_date':'sale_date']:form[isPurchase?'purchase_date':'sale_date'],
        status:'draft'
      }
      const {data:doc,error:headError}=await supabase.from(table).insert(head).select('id').single()
      if(headError)throw headError
      createdDocumentId=doc.id
      const items=valid.map((l,index)=>({
        [isPurchase?'purchase_id':'sale_id']:doc.id,
        product_id:l.product_id,quantity:Number(l.quantity),unit_price:Number(l.unit_price),
        discount:Number(l.discount||0),line_total:Math.max(0,Number(l.quantity)*Number(l.unit_price)-Number(l.discount||0)),
        ...(isPurchase?{batch_number:l.batch_number.trim()||`بدون-شماره-${doc.id.slice(0,8)}-${index+1}`,expiry_date:productById(l.product_id)?.expiry_tracking===false?null:(l.expiry_date||null)}:{})
      }))
      const {error:itemError}=await supabase.from(isPurchase?'purchase_items':'sale_items').insert(items)
      if(itemError)throw itemError
      const {data:posted,error:postError}=await supabase.from(table).update({status:'posted'}).eq('id',doc.id).eq('status','draft').select('id,status').single()
      if(postError)throw postError
      if(!posted || posted.status!=='posted') throw new Error('سند به حالت ثبت‌شده تغییر نکرد. موجودی تغییر نکرده است.')
      try{await deleteTransactionFormDraft(org.id,session.user.id)}catch(draftCleanupError){console.warn('Local form draft cleanup failed:',draftCleanupError)}
      if(navigator.onLine){try{await supabase.rpc('delete_offline_form_backup',{p_org_id:org.id})}catch(cloudDraftCleanupError){console.warn('Cloud form draft cleanup failed:',cloudDraftCleanupError)}}
      setSavedTransactionDraft(null);setTransactionDraftNotice('')
      setNotice(isPurchase?'خریداری ثبت و به موجودی اضافه شد.':'فروش ثبت و از موجودی کسر شد.')
      setModal('');setLines([blankLine()]);await loadData()
    } catch(e) {
      if(createdDocumentId){
        try{
          await supabase.from(kind==='purchase'?'purchase_items':'sale_items').delete().eq(kind==='purchase'?'purchase_id':'sale_id',createdDocumentId)
          await supabase.from(kind==='purchase'?'purchases':'sales').delete().eq('id',createdDocumentId).eq('status','draft')
        }catch(cleanupError){console.error('Draft cleanup failed:',cleanupError)}
      }
      setError('سند ذخیره نشد: '+errText(e)+(createdDocumentId?' پیش‌نویس ناموفق پاک‌سازی شد.':''))
    }
    setSaving(false)
  }

  if(!configReady)return <div className="setup-screen"><div className="setup-card"><div className="brand-mark">DH</div><h1>DawaHisab Pro</h1><h2>تنظیم اتصال دیتابیس</h2><p>آدرس پروژه و کلید عمومی Supabase در تنظیمات محیطی سایت وارد نشده است.</p><code>VITE_SUPABASE_URL</code><code>VITE_SUPABASE_ANON_KEY</code><p className="muted">کلید service_role را هرگز در این بخش یا کد مرورگر وارد نکنید.</p></div></div>
  if(session && !mfaReady)return <div className="login-screen"><div className="login-card"><div className="brand-mark">DH</div><h1>بررسی ورود دومرحله‌ای</h1><p>لطفاً چند لحظه صبر کنید.</p></div></div>
  if(session && mfaReady && mfaMode!=='verified')return <div className="login-screen"><div className="login-card"><div className="brand-mark">DH</div><span className="eyebrow">DAWAHISAB PRO · امنیت حساب</span>{mfaMode==='challenge'?<><h1>تأیید ورود دومرحله‌ای</h1><p>کُد شش‌رقمی Google Authenticator را وارد کنید.</p><form onSubmit={e=>{e.preventDefault();verifyMfaLogin()}}><Field label="کُد شش‌رقمی"><input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={e=>setMfaCode(e.target.value.replace(/\D/g,'').slice(0,6))} required /></Field>{mfaError&&<div className="error">{mfaError}</div>}<button className="primary full" disabled={mfaBusy}>{mfaBusy?'در حال بررسی...':'تأیید و ورود'}</button></form><button type="button" className="outline full" onClick={signOut} disabled={busy||mfaBusy}>خروج و تغییر حساب</button></>:mfaMode==='enroll'?<><h1>فعال‌سازی ورود دومرحله‌ای</h1><p>برای محافظت از حساب مدیر، Google Authenticator را وصل کنید.</p>{mfaError&&<div className="error">{mfaError}</div>}<button className="primary full" onClick={beginMfaEnrollment} disabled={mfaBusy}>{mfaBusy?'لطفاً صبر کنید':'ساخت کُد QR'}</button><button type="button" className="outline full" onClick={signOut} disabled={busy||mfaBusy}>خروج و تغییر حساب</button></>:mfaMode==='enroll-verify'?<><h1>اسکن کُد QR</h1><p>در Google Authenticator روی + بزنید و QR را اسکن کنید. سپس کُد شش‌رقمی را وارد نمایید.</p>{mfaQr&&<div style={{width:'100%',display:'flex',justifyContent:'center',padding:'12px 0'}}><div style={{background:'#fff',padding:16,borderRadius:12,border:'1px solid #d1d5db',display:'inline-flex',alignItems:'center',justifyContent:'center',width:300,height:300,maxWidth:'100%',boxSizing:'border-box'}}><img alt="کُد QR ورود دومرحله‌ای" src={mfaQr} style={{width:'100%',height:'100%',maxWidth:268,maxHeight:268,objectFit:'contain',imageRendering:'pixelated',display:'block'}}/></div></div>}<p className="muted">اگر اسکن ممکن نیست، این کلید را دستی در برنامه وارد کنید:</p><code>{mfaSecret}</code><Field label="کُد شش‌رقمی Google Authenticator"><input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={e=>setMfaCode(e.target.value.replace(/\D/g,'').slice(0,6))} /></Field>{mfaError&&<div className="error">{mfaError}</div>}<button className="primary full" onClick={verifyMfaEnrollment} disabled={mfaBusy}>{mfaBusy?'در حال تأیید...':'فعال‌سازی و ادامه'}</button><button type="button" className="outline full" onClick={resetMfaEnrollment} disabled={mfaBusy}>باطل‌کردن کلید فعلی و ساخت کلید تازه</button><button type="button" className="outline full" onClick={signOut} disabled={busy||mfaBusy}>خروج و تغییر حساب</button></>:<><h1>بررسی امنیتی ناموفق</h1><p>{mfaError||'وضعیت ورود دومرحله‌ای بررسی نشد.'}</p><button className="outline full" onClick={()=>window.location.reload()}>تلاش دوباره</button><button className="outline full" onClick={signOut}>خروج از حساب</button></>}</div></div>
  if(!session)return <div className="login-screen"><div className="login-card"><div className="brand-mark">DH</div><span className="eyebrow">DAWAHISAB PRO</span><h1>ورود به سیستم</h1><p>مدیریت حسابداری و موجودی دواخانه</p><form onSubmit={signIn}><Field label="ایمیل"><input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="name@example.com" /></Field><Field label="رمز عبور"><input type="password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="رمز عبور" /></Field>{error&&<div className="error"><AlertCircle size={16}/>{error}</div>}<button className="primary full" disabled={busy}>{busy?'لطفاً صبر کنید':'ورود به حساب'}</button></form><small>حساب کاربری از طریق Supabase مدیریت می‌شود.</small></div></div>

  return <div className="app-shell">
    <aside className={'sidebar '+(mobileNav?'show':'')}>
      <div className="brand"><div className="brand-mark">DH</div><div><strong>DawaHisab</strong><small>PRO · مدیریت دواخانه</small></div><button className="close-nav icon-btn" onClick={()=>setMobileNav(false)}><X/></button></div>
      <div className="side-caption">منوی اصلی</div>
      <nav>
        <button className={'nav-link '+(page==='dashboard'?'active':'')} onClick={()=>{setPage('dashboard');setMobileNav(false);setSearch('')}}><LayoutDashboard size={19}/><span>داشبورد</span></button>
        <button className={'nav-link '+(page==='smart'?'active':'')} onClick={()=>{setPage('smart');setMobileNav(false);setSearch('')}}><BrainCircuit size={19}/><span>دستیار هوشمند</span></button>
        {navGroups.map(group=>{
          const expanded=openNavGroup===group.id || group.items.some(item=>item.id===page)
          return <section key={group.id} className="nav-group" style={{marginTop:7}}>
            <button type="button" className={'nav-group-toggle '+(expanded?'expanded':'')} onClick={()=>setOpenNavGroup(expanded?'':group.id)} aria-expanded={expanded} style={{width:'100%',display:'flex',alignItems:'center',gap:10,padding:'11px 13px',border:0,borderRadius:10,background:expanded?'rgba(255,255,255,.08)':'transparent',color:'inherit',font:'inherit',fontWeight:700,cursor:'pointer',textAlign:'right'}}>
              <group.icon size={18}/><span style={{flex:1}}>{group.label}</span><ChevronDown size={16} style={{transform:expanded?'rotate(180deg)':'none',transition:'transform .2s'}}/>
            </button>
            {expanded&&<div className="nav-group-items" style={{paddingRight:12,marginTop:4}}>
              {group.items.map(n=><button key={n.id} className={'nav-link '+(page===n.id?'active':'')} onClick={()=>{setPage(n.id);setOpenNavGroup(group.id);setMobileNav(false);setSearch('')}}><n.icon size={18}/><span>{n.label}</span></button>)}
            </div>}
          </section>
        })}
        <div style={{marginTop:14,paddingTop:10,borderTop:'1px solid rgba(255,255,255,.12)'}}>
          <button className={'nav-link '+(page==='offline'?'active':'')} onClick={()=>{setPage('offline');setMobileNav(false);setSearch('')}}><Wifi size={19}/><span>آفلاین و همگام‌سازی</span></button>
          <button className={'nav-link '+(page==='settings'?'active':'')} onClick={()=>{setPage('settings');setMobileNav(false);setSearch('')}}><Settings size={19}/><span>تنظیمات سایت</span></button>
          <button className={'nav-link '+(page==='backup'?'active':'')} onClick={()=>{setPage('backup');setMobileNav(false);setSearch('')}}><Database size={19}/><span>بک‌آپ و پشتیبان‌گیری</span></button>
        </div>
      </nav>
      <div className="side-bottom"><div className="profile-mini"><div className="avatar">{(session.user.email||'U')[0].toUpperCase()}</div><div><b>{org?.name||'سازمان'}</b><small>{org?.role||'کاربر'}</small></div></div><button className="nav-link logout" onClick={signOut} disabled={busy}><LogOut size={18}/> خروج از حساب</button></div>
    </aside>
    {mobileNav&&<div className="scrim" onClick={()=>setMobileNav(false)} />}
    <main className="main">
      <header className="topbar"><div className="top-left"><button className="menu-btn icon-btn" onClick={()=>setMobileNav(true)}><Menu/></button><div><span className="eyebrow">مدیریت دواخانه</span><h2>{currentTitle}</h2></div></div><div className="top-actions"><label className="branch-select"><Building2 size={16}/><select value={branchId} onChange={e=>setBranchId(e.target.value)}>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label className="branch-select warehouse-select"><Warehouse size={16}/><select value={warehouseId} onChange={e=>setWarehouseId(e.target.value)}>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label><div className="avatar">{(session.user.email||'U')[0].toUpperCase()}</div></div></header>
      {error&&<div className="alert error global-alert"><AlertCircle size={17}/>{error}<button onClick={()=>setError('')}><X size={15}/></button></div>}
      {notice&&<div className="alert success global-alert"><Check size={17}/>{notice}</div>}
      {savedTransactionDraft&&<div className="alert global-alert" style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}><AlertCircle size={17}/><span style={{flex:1}}>یک فورم نیمه‌کارهٔ {savedTransactionDraft.kind==='purchase'?'خرید':'فروش'} از قبل ذخیره شده است. هنوز سند مالی ثبت نشده.</span><button className="primary small" onClick={restoreSavedTransactionDraft}>بازیابی فورم</button><button className="outline small" onClick={discardSavedTransactionDraft}>حذف پیش‌نویس</button></div>}
      {transactionDraftNotice&&<div className="muted" style={{fontSize:12,margin:'4px 0 8px'}}>{transactionDraftNotice}</div>}
      <div className="page-content">        {page==='offline'&&<OfflineCenter orgId={org?.id} userId={session?.user?.id} branchId={branchId} warehouseId={warehouseId} onSynced={loadData}/>}
        {page==='backup'&&<BackupCenter orgId={org?.id} branchId={branchId} orgName={org?.name}/>}
        {page==='dashboard'&&<Dashboard stats={stats} purchases={purchases} sales={sales} products={products} stock={stock} orgId={org?.id} branchId={branchId} warehouseId={warehouseId} selectedMonth={dashboardMonth} onMonthChange={value=>{if(!value)return;setDashboardMonth(value);loadData(org?.id,branchId,warehouseId,workspaceLoadRef.current,authUserIdRef.current,value)}} onPage={setPage} onAddPurchase={()=>resetTransaction('purchase')} onAddSale={()=>resetTransaction('sale')} onRefresh={()=>loadData()} />}
        {page==='smart'&&<SmartAssistant orgId={org?.id} branchId={branchId} warehouseId={warehouseId} products={products} onPage={setPage} />}
        {page==='settings'&&(
          <div className="stack">
            <div className="panel">
              <div className="panel-head"><div><h3>تنظیمات عمومی سایت</h3><p>معلومات سازمان، شعبه و گدام فعال</p></div><button className="outline" onClick={()=>loadWorkspace()} disabled={busy}><RefreshCw size={15}/> تازه‌سازی معلومات</button></div>
              <div className="form-grid three">
                <Field label="نام سازمان"><input value={org?.name||'—'} readOnly /></Field>
                <Field label="نقش دسترسی شما"><input value={org?.role||'—'} readOnly /></Field>
                <Field label="واحد پول اصلی"><input value={org?.base_currency||'AFN'} readOnly /></Field>
                <Field label="شعبه فعال"><select value={branchId} onChange={e=>setBranchId(e.target.value)}>{branches.map(b=><option key={b.id} value={b.id}>{b.name}{b.code?' · '+b.code:''}</option>)}</select></Field>
                <Field label="گدام فعال"><select value={warehouseId} onChange={e=>setWarehouseId(e.target.value)}>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></Field>
                <Field label="حساب واردشده"><input value={session?.user?.email||'—'} readOnly /></Field>
              </div>
            </div>
            <div className="panel">
              <div className="panel-head"><div><h3>نیازمندی‌ها و امکانات سایت</h3><p>وضعیت بخش‌های اصلی سیستم</p></div></div>
              <div className="table-wrap"><table>
                <thead><tr><th>بخش</th><th>وضعیت</th><th>توضیحات</th></tr></thead>
                <tbody>
                  <tr><td><b>اتصال دیتابیس</b></td><td><span className="status active-status">متصل</span></td><td>اتصال Supabase برای ذخیره و دریافت معلومات.</td></tr>
                  <tr><td><b>امنیت حساب</b></td><td><span className={'status '+(mfaMode==='verified'?'active-status':'low-status')}>{mfaMode==='verified'?'فعال':'نیازمند بررسی'}</span></td><td>ورود دومرحله‌ای با کُد برنامه Authenticator.</td></tr>
                  <tr><td><b>مدیریت شعبه و گدام</b></td><td><span className={'status '+(branches.length&&warehouses.length?'active-status':'low-status')}>{branches.length&&warehouses.length?'آماده':'نیازمند تنظیم'}</span></td><td>انتخاب شعبه و گدام از همین صفحه یا نوار بالای سایت.</td></tr>
                  <tr><td><b>واحد پول</b></td><td><span className="status active-status">فعال</span></td><td>ثبت معاملات به افغانی و دالر با نرخ تبدیل.</td></tr>
                  <tr><td><b>چاپ و اسناد</b></td><td><span className="status active-status">فعال</span></td><td>چاپ بیل و گزارش‌ها و دریافت فایل PDF.</td></tr>
                  <tr><td><b>ارسال بیل</b></td><td><span className="status active-status">فعال</span></td><td>اشتراک‌گذاری بیل از طریق واتساپ در دستگاه‌های پشتیبانی‌شده.</td></tr>
                  <tr><td><b>موجودی و تاریخ انقضا</b></td><td><span className="status active-status">فعال</span></td><td>کنترول موجودی گدام، بچ و تاریخ انقضای اجناس.</td></tr>
                  <tr><td><b>گزارش‌ها</b></td><td><span className="status active-status">فعال</span></td><td>گزارش سود و زیان، صندوق، گردش حساب و خلاصه روزانه و ماهانه.</td></tr>
                </tbody>
              </table></div>
            </div>
            <div className="panel">
              <div className="panel-head"><div><h3>مدیریت حساب و دسترسی</h3><p>عملیات امنیتی حساب کاربری</p></div></div>
              <div className="head-actions"><button className="outline" onClick={signOut} disabled={busy}><LogOut size={16}/> خروج از حساب</button></div>
              <p className="muted">برای تغییر ایمیل، رمز عبور یا روش تأیید دومرحله‌ای، از بخش مدیریت حساب کاربری استفاده کنید. این صفحه تنظیمات عملیاتی سایت را نمایش می‌دهد و معلومات مالی یا سوابق ثبت‌شده را تغییر نمی‌دهد.</p>
            </div>
          </div>
        )}
        {page === 'products' && (
          <>
            <div className="page-toolbar">
              <div className="searchbox">
                <Search size={18} />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="جستجوی نام جنس، جنریک یا شرکت..."
                />
              </div>
              <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                <button type="button" className="outline" onClick={printProducts}>
                  <Printer size={18} /> چاپ فهرست
                </button>
                <button className="primary" onClick={() => setModal('product')}>
                  <Plus size={18} /> افزودن جنس
                </button>
              </div>
            </div>
            <div className="panel">
              <div className="panel-head">
                <div>
                  <h3>فهرست اجناس</h3>
                  <p>{filteredProducts.length} جنس ثبت‌شده</p>
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>نام جنس</th>
                      <th>دوز و شکل</th>
                      <th>واحد اصلی</th>
                      <th>قیمت خرید</th>
                      <th>قیمت فروش</th>
                      <th>وضعیت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProducts.map(p => (
                      <tr key={p.id}>
                        <td><b>{p.name}</b><small>{p.generic_name || p.manufacturer || '—'}</small></td>
                        <td>{[p.strength, p.dosage_form].filter(Boolean).join(' · ') || '—'}</td>
                        <td>{p.main_unit || 'بسته'}</td>
                        <td>{money(p.purchase_price)}</td>
                        <td>{money(p.sale_price)}</td>
                        <td><span className="status active-status">فعال</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!filteredProducts.length && <Empty text="جنس پیدا نشد." />}
              </div>
            </div>
          </>
        )}
        {page === 'parties' && (
          <>
            <div className="page-toolbar">
              <div className="searchbox">
                <Search size={18} />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="جستجوی نام یا شماره تماس..."
                />
              </div>
              <button className="primary" onClick={() => setModal('party')}>
                <Plus size={18} /> افزودن طرف حساب
              </button>
            </div>
            <div className="panel">
              <div className="panel-head">
                <div>
                  <h3>مشتریان و فروشندگان</h3>
                  <p>فهرست طرف حساب‌های سازمان</p>
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>نام</th>
                      <th>نوع</th>
                      <th>نام دواخانه / شرکت</th>
                      <th>شماره تماس</th>
                      <th>مجموع حساب</th>
                      <th>عملیات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredParties.map(p => (
                      <tr key={p.id}>
                        <td><b>{p.name}</b></td>
                        <td>{p.party_type === 'supplier' ? 'فروشنده' : 'مشتری'}</td>
                        <td>{p.pharmacy_name || '—'}</td>
                        <td>{p.phone || '—'}</td>
                        <td><b>{partyBalanceDisplay(p)}</b></td>
                        <td><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><button type="button" className="outline small" onClick={()=>{setSelectedPartyReportId(p.id);setPage('party-accounts')}}><Eye size={14}/> نمایش حساب</button><button type="button" className="outline small" onClick={()=>editParty(p)}><Pencil size={14}/> اصلاح</button><button type="button" className="outline small" style={{color:'#b91c1c',borderColor:'#fecaca'}} onClick={()=>deleteParty(p)} disabled={busy}><Trash2 size={14}/> حذف</button></div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!filteredParties.length && <Empty text="طرف حسابی ثبت نشده است." />}
              </div>
            </div>
          </>
        )}
        {page==='purchases'&&<Transactions kind="purchase" rows={purchases} parties={parties} products={products} onAdd={()=>resetTransaction('purchase')} onRefresh={()=>loadData()} />}
        {page==='sales'&&<Transactions kind="sale" rows={sales} parties={parties} products={products} onAdd={()=>resetTransaction('sale')} onRefresh={()=>loadData()} />}
        {page==='returns'&&<Returns orgId={org?.id} branchId={branchId} warehouseId={warehouseId} products={products} parties={parties} onRefresh={()=>loadData()} />}
        {page==='profit-loss'&&<ProfitLoss orgId={org?.id} branchId={branchId} />}
        {page==='party-accounts'&&<PartyAccountReport orgId={org?.id} branchId={branchId} branches={branches} parties={parties} initialPartyId={selectedPartyReportId} />}
        {page==='daily-summary'&&<DailySummaryReport orgId={org?.id} branchId={branchId} />}
        {page==='hawala-report'&&<HawalaReport orgId={org?.id} branchId={branchId} />}
        {page==='cashbox'&&<Cashbox orgId={org?.id} branchId={branchId} />}
        {page==='saraf-accounts'&&<SarafAccounts orgId={org?.id} branchId={branchId} />}
        {page==='purchase-forecast'&&<PurchaseForecast orgId={org?.id} branchId={branchId} warehouseId={warehouseId} products={products} stock={stock} parties={parties} onCreatePurchase={(supplierId,items)=>{if(savedTransactionDraft){setError('یک فورم نیمه‌کاره موجود است؛ ابتدا آن را بازیابی یا حذف کنید.');return}setLines(items);setPurchaseForm({supplier_id:supplierId,invoice_no:'',purchase_date:today(),currency:'AFN',exchange_rate:'1',payment_type:'cash',payment_method:'cash',paid_amount:''});setModal('purchase');setError('');}}/>}
        {page==='customer-receipts'&&(
          <div className="stack">
            <div className="panel">
              <div className="panel-head"><div><h3>مجموع حساب‌های باقی‌دار مشتریان</h3><p>رسید از مجموع حساب مشتری، شامل باقی‌داری افتتاحیه و بل‌های فروش، کسر می‌گردد؛ پرداخت‌ها به‌ترتیب از بل‌ها تخصیص می‌یابد.</p></div><div className="head-actions"><button className="outline" onClick={()=>loadData()}><RefreshCw size={16}/> تازه‌سازی</button><button className="primary" onClick={()=>{setCustomerReceiptForm({customer_id:'',currency:'AFN',amount:'',payment_date:today(),payment_method:'cash',notes:''});setModal('customer-receipt')}}><Plus size={17}/> رسید جدید</button></div></div>
              <div className="table-wrap"><table>
                <thead><tr><th>نام مشتری</th><th>واحد پول</th><th>تعداد بل‌های باقی‌دار</th><th>مجموع باقی‌داری</th><th>عملیات</th></tr></thead>
                <tbody>{customerAccountBalances.map(b=><tr key={b.party_id+'-'+b.currency}>
                  <td><b>{partyById(b.party_id)?.name||'مشتری'}</b></td><td>{b.currency}</td><td>{b.bill_count}</td><td><b>{money(b.remaining_amount,b.currency)}</b></td>
                  <td><button className="primary small" onClick={()=>{setCustomerReceiptForm({customer_id:b.party_id,currency:b.currency,amount:String(b.remaining_amount),payment_date:today(),payment_method:'cash',notes:''});setModal('customer-receipt')}}>ثبت رسید</button></td>
                </tr>)}</tbody>
              </table>{!customerAccountBalances.length&&<Empty text="هیچ مشتری دارای باقی‌داری پیدا نشد."/>}</div>
            </div>
            <div className="panel">
              <div className="panel-head"><div><h3>تاریخچه رسید مشتریان</h3><p>آخرین ۱۰۰ دریافت ثبت‌شده در این شعبه</p></div></div>
              <div className="table-wrap"><table>
                <thead><tr><th>تاریخ</th><th>مشتری</th><th>شماره بل</th><th>شماره رسید</th><th>نوعیت دریافت</th><th>مبلغ</th><th>یادداشت</th></tr></thead>
                <tbody>{customerPayments.map(p=><tr key={p.id}><td>{p.payment_date}</td><td>{partyById(p.customer_id)?.name||'—'}</td><td>{p.sale_id?(sales.find(x=>x.id===p.sale_id)?.invoice_no||'بل فروش'):'حساب مجموع'}</td><td>{p.receipt_no||'—'}</td><td>{p.payment_method==='bank'?'بانکی':p.payment_method==='hawala'?'حواله':'نقدی'}</td><td><b>{money(p.amount,p.currency)}</b></td><td>{p.notes||'—'}</td></tr>)}</tbody>
              </table>{!customerPayments.length&&<Empty text="هنوز رسیدی ثبت نشده است."/>}</div>
            </div>
          </div>
        )}
        {page==='supplier-payments'&&(
          <div className="stack">
            <div className="panel">
              <div className="panel-head">
                <div><h3>بل‌های دارای بدهی فروشنده</h3><p>پرداخت به هر بل وصل می‌شود و مانده آن خودکار کاهش می‌یابد.</p></div>
                <button className="outline" onClick={()=>loadData()}><RefreshCw size={16}/> تازه‌سازی</button>
              </div>
              <div className="table-wrap"><table>
                <thead><tr><th>شماره بل</th><th>فروشنده</th><th>تاریخ</th><th>مجموع</th><th>پرداخت‌شده</th><th>باقی‌مانده</th><th>عملیات</th></tr></thead>
                <tbody>{supplierBills.map(b=>(
                  <tr key={b.invoice_id}>
                    <td><b>{b.invoice_no||'—'}</b></td><td>{partyById(b.party_id)?.name||'فروشنده'}</td>
                    <td>{b.invoice_date||'—'}</td><td>{money(b.invoice_total,b.currency)}</td>
                    <td>{money(b.paid_amount,b.currency)}</td><td><b>{money(b.remaining_amount,b.currency)}</b></td>
                    <td><button className="primary small" onClick={()=>{setPaymentForm({purchase_id:b.invoice_id,amount:String(b.remaining_amount),payment_date:today(),payment_method:'cash',receipt_no:'',notes:''});setModal('supplier-payment')}}>ثبت پرداخت</button></td>
                  </tr>
                ))}</tbody>
              </table>{!supplierBills.length&&<Empty text="بل خرید دارای بدهی پیدا نشد."/>}</div>
            </div>
            <div className="panel">
              <div className="panel-head"><div><h3>تاریخچه پرداخت فروشندگان</h3><p>آخرین ۱۰۰ پرداخت ثبت‌شده در این شعبه</p></div></div>
              <div className="table-wrap"><table>
                <thead><tr><th>تاریخ</th><th>فروشنده</th><th>شماره بل</th><th>شماره رسید</th><th>نوعیت پرداخت</th><th>مبلغ</th><th>یادداشت</th></tr></thead>
                <tbody>{supplierPayments.map(p=><tr key={p.id}><td>{p.payment_date}</td><td>{partyById(p.supplier_id)?.name||'—'}</td><td>{p.purchase_id?(supplierBills.find(b=>b.invoice_id===p.purchase_id)?.invoice_no||'بل ثبت‌شده'):'پرداخت آزاد'}</td><td>{p.receipt_no||'—'}</td><td>{p.payment_method==='bank'?'بانکی':p.payment_method==='hawala'?'حواله':'نقدی'}</td><td><b>{money(p.amount,p.currency)}</b></td><td>{p.notes||'—'}</td></tr>)}</tbody>
              </table>{!supplierPayments.length&&<Empty text="هنوز پرداختی ثبت نشده است."/>}</div>
            </div>
          </div>
        )}
        {page==='expenses'&&(
          <div className="stack">
            <div className="panel">
              <div className="panel-head"><div><h3>ثبت مصارف دواخانه</h3><p>مصارف در حساب همان شعبه ثبت می‌شود.</p></div><div className="head-actions"><button className="outline" onClick={printExpenseList} disabled={!expenses.length}><Printer size={15}/> چاپ فهرست</button><button className="primary" onClick={()=>setModal('expense')}><Plus size={17}/> ثبت مصرف جدید</button></div></div>
              <div className="table-wrap"><table><thead><tr><th>شماره</th><th>اسم جنس</th><th>تفصیلات قیمت</th><th>نوع پرداخت</th><th>مبلغ</th><th>عملیات</th></tr></thead><tbody>
                {expenses.map((x,i)=><tr key={x.id}><td>{i+1}</td><td><b>{x.category}</b></td><td>{[x.expense_date,x.description].filter(Boolean).join(' - ')||'—'}</td><td>{x.payment_method==='bank'?'بانکی':x.payment_method==='hawala'?'حواله':'نقدی'}</td><td>{money(x.amount,'AFN')}</td><td><div className="head-actions"><button className="outline small" onClick={()=>setSelectedExpense(x)}>نمایش</button><button className="outline small" onClick={()=>printExpense(x)}><Printer size={14}/> چاپ</button><button className="danger small" onClick={()=>deleteExpense(x.id)} disabled={busy}><Trash2 size={14}/> حذف</button></div></td></tr>)}
              </tbody></table>{!expenses.length&&<Empty text="هنوز مصرفی در این شعبه ثبت نشده است."/>}</div>
              {selectedExpense&&<Modal title="نمایش مصرف دواخانه" onClose={()=>setSelectedExpense(null)}><div className="table-wrap"><table><thead><tr><th>شماره</th><th>اسم جنس</th><th>تفصیلات قیمت</th><th>مبلغ</th></tr></thead><tbody><tr><td>{expenses.findIndex(x=>x.id===selectedExpense.id)+1}</td><td>{selectedExpense.category}</td><td>{[selectedExpense.expense_date,selectedExpense.description].filter(Boolean).join(' - ')||'—'}</td><td>{money(selectedExpense.amount,selectedExpense.currency||'AFN')}</td></tr></tbody></table></div><div className="form-actions"><button className="outline" onClick={()=>setSelectedExpense(null)}>بستن</button><button className="primary" onClick={()=>printExpense(selectedExpense)}><Printer size={15}/> چاپ</button></div></Modal>}
              <div className="transaction-total"><span>مجموع مصارف نمایش‌داده‌شده</span><strong>{Object.entries(expenses.reduce((acc,x)=>({...acc,[x.currency||'AFN']:(acc[x.currency||'AFN']||0)+Number(x.amount||0)}),{})).map(([currency,amount])=>money(amount,currency)).join(' / ')||money(0,'AFN')}</strong></div>
            </div>
          </div>
        )}
        {page === 'stock' && <StockReports orgId={org?.id} branchId={branchId} warehouses={warehouses} products={products} onRefresh={()=>loadData()}/>}
        {page === 'stock-transfers' && <StockTransfers orgId={org?.id} branchId={branchId} warehouses={warehouses} products={products} onRefresh={()=>loadData()}/>}
      </div>
    </main>

    {modal==='expense'&&<Modal title="ثبت مصرف دواخانه" onClose={()=>setModal('')}><form className="form-grid" onSubmit={saveExpense}>
      <Field label="نوع مصرف"><select value={expenseForm.category} onChange={e=>setExpenseForm({...expenseForm,category:e.target.value})}>{['کرایه دکان','معاش کارمندان','برق و آب','انترنت و تیلفون','انتقال و ترانسپورت','ترمیمات','لوازم دفتری','مالیات و محصول','سایر'].map(x=><option key={x}>{x}</option>)}</select></Field>
      <Field label="ارز مصرف"><select value={expenseForm.currency} onChange={e=>setExpenseForm({...expenseForm,currency:e.target.value,exchange_rate:e.target.value==='AFN'?'1':''})}><option value="AFN">افغانی (AFN)</option><option value="USD">دالر (USD)</option></select></Field><Field label="مبلغ مصرف"><input type="number" required min="0.01" step="0.01" value={expenseForm.amount} onChange={e=>setExpenseForm({...expenseForm,amount:e.target.value})} placeholder="مبلغ مصرف"/></Field><Field label="نرخ تبدیل (یک واحد به افغانی)"><input type="number" required min="0.0001" step="0.0001" disabled={expenseForm.currency==='AFN'} value={expenseForm.exchange_rate} onChange={e=>setExpenseForm({...expenseForm,exchange_rate:e.target.value})}/></Field>      <Field label="تاریخ مصرف"><input type="date" required value={expenseForm.expense_date} onChange={e=>setExpenseForm({...expenseForm,expense_date:e.target.value})}/></Field>
      <Field label="نوع پرداخت"><select value={expenseForm.payment_method} onChange={e=>setExpenseForm({...expenseForm,payment_method:e.target.value})}><option value="cash">نقدی</option><option value="bank">بانک</option><option value="hawala">حواله</option></select></Field>
      <Field label="شرح / توضیحات (اختیاری)"><input value={expenseForm.description} onChange={e=>setExpenseForm({...expenseForm,description:e.target.value})} placeholder="توضیحات مصرف"/></Field>
      <div className="form-actions"><button type="button" className="outline" onClick={()=>setModal('')}>انصراف</button><button className="primary" disabled={saving}>{saving?'در حال ثبت...':'ثبت مصرف'}</button></div>
    </form></Modal>}
    {modal==='product'&&<Modal title="افزودن جنس جدید" onClose={()=>setModal('')}><form className="form-grid" onSubmit={saveProduct}>
      <Field label="نام جنس *"><input required value={productForm.name} onChange={e=>setProductForm({...productForm,name:e.target.value})} placeholder="نام کامل جنس"/></Field>
      <Field label="نام جنریک"><input value={productForm.generic_name} onChange={e=>setProductForm({...productForm,generic_name:e.target.value})}/></Field>
      <Field label="دوز"><input value={productForm.strength} onChange={e=>setProductForm({...productForm,strength:e.target.value})} placeholder="مثلاً 500mg"/></Field>
      <Field label="شکل دوا"><select value={productForm.dosage_form} onChange={e=>setProductForm({...productForm,dosage_form:e.target.value})}>{['قرص','کپسول','شربت','سسپنشن','قطره','کریم','پماد','ویال','امپول','سیروم','سپری','سایر'].map(x=><option>{x}</option>)}</select></Field>
      <Field label="شرکت سازنده"><input value={productForm.manufacturer} onChange={e=>setProductForm({...productForm,manufacturer:e.target.value})}/></Field>
      <Field label="کشور سازنده"><input value={productForm.country_of_origin} onChange={e=>setProductForm({...productForm,country_of_origin:e.target.value})}/></Field>
      <Field label="واحد اصلی"><select value={productForm.main_unit} onChange={e=>setProductForm({...productForm,main_unit:e.target.value})}>{['بسته','پاکت','کارتن','بوتل','تیوب','ویال','امپول','سیروم'].map(x=><option>{x}</option>)}</select></Field>
      <Field label="واحد فرعی"><select value={productForm.middle_unit} onChange={e=>setProductForm({...productForm,middle_unit:e.target.value})}>{['پاکت','بسته','کارتن','بوتل','تیوب','ویال','امپول','سیروم'].map(x=><option>{x}</option>)}</select></Field>
      <Field label="تعداد واحد فرعی در اصلی"><input type="number" min="1" value={productForm.middle_per_main} onChange={e=>setProductForm({...productForm,middle_per_main:e.target.value})}/></Field>
      <Field label="قیمت خرید (AFN)"><input type="number" min="0" step="0.01" value={productForm.purchase_price} onChange={e=>setProductForm({...productForm,purchase_price:e.target.value})}/></Field>
      <Field label="قیمت فروش (AFN)"><input type="number" min="0" step="0.01" value={productForm.sale_price} onChange={e=>setProductForm({...productForm,sale_price:e.target.value})}/></Field>
      <Field label="حداقل موجودی"><input type="number" min="0" value={productForm.min_stock} onChange={e=>setProductForm({...productForm,min_stock:e.target.value})}/></Field>
      <label className="check-field"><input type="checkbox" checked={productForm.expiry_tracking} onChange={e=>setProductForm({...productForm,expiry_tracking:e.target.checked})}/> کنترل تاریخ انقضا</label>
      <div className="form-actions"><button type="button" className="outline" onClick={()=>setModal('')}>انصراف</button><button className="primary" disabled={saving}>{saving?'در حال ثبت...':'ثبت جنس'}</button></div>
    </form></Modal>}
    {modal==='customer-receipt'&&<Modal title="ثبت رسید دریافت از مشتری" onClose={()=>setModal('')}>
      <form className="form-grid" onSubmit={saveCustomerReceipt}>
        <Field label="نام مشتری خریدار"><select required value={customerReceiptForm.customer_id} onChange={e=>{const next=customerAccountBalances.find(x=>x.party_id===e.target.value);setCustomerReceiptForm({...customerReceiptForm,customer_id:e.target.value,currency:next?.currency||'AFN',amount:String(next?.remaining_amount||'')})}}><option value="">انتخاب مشتری</option>{customerReceiptCustomers.map(id=><option key={id} value={id}>{partyById(id)?.name||'مشتری'}</option>)}</select></Field>
        <Field label="واحد پول"><select required value={customerReceiptForm.currency} onChange={e=>{const next=customerAccountBalances.find(x=>x.party_id===customerReceiptForm.customer_id&&x.currency===e.target.value);setCustomerReceiptForm({...customerReceiptForm,currency:e.target.value,amount:String(next?.remaining_amount||'')})}}><option value="">انتخاب واحد پول</option>{customerAccountBalances.filter(x=>x.party_id===customerReceiptForm.customer_id).map(x=><option key={x.currency} value={x.currency}>{x.currency} · باقی‌داری {money(x.remaining_amount,x.currency)}</option>)}</select></Field>
        <Field label="نوعیت دریافت"><select value={customerReceiptForm.payment_method} onChange={e=>setCustomerReceiptForm({...customerReceiptForm,payment_method:e.target.value})}><option value="cash">نقدی</option><option value="bank">بانک</option><option value="hawala">حواله</option></select></Field>
        <Field label="مبلغ دریافت"><input type="number" required min="0.01" step="0.01" value={customerReceiptForm.amount} onChange={e=>setCustomerReceiptForm({...customerReceiptForm,amount:e.target.value})}/></Field>
        {customerReceiptForm.payment_method==='hawala'&&<Field label="شماره حواله"><input required value={customerReceiptForm.transfer_number} onChange={e=>setCustomerReceiptForm({...customerReceiptForm,transfer_number:e.target.value})} placeholder="شماره حواله را درج کنید"/></Field>}
        <Field label="باقی‌مانده حساب مشتری"><input readOnly value={money(customerReceiptRemaining,customerReceiptCurrency)}/></Field>
        <Field label="تاریخ دریافت"><input type="date" required value={customerReceiptForm.payment_date} onChange={e=>setCustomerReceiptForm({...customerReceiptForm,payment_date:e.target.value})}/></Field>
        <Field label="شماره رسید"><div className="readonly-field" style={{padding:'10px 12px',border:'1px solid var(--border,#ddd)',borderRadius:8,background:'var(--surface-2,#f7f7f7)'}}>به‌صورت خودکار: Rec .01، Rec .02، Rec .03 ...</div></Field>
        <Field label="یادداشت (اختیاری)"><input value={customerReceiptForm.notes} onChange={e=>setCustomerReceiptForm({...customerReceiptForm,notes:e.target.value})}/></Field>
        <div className="form-actions"><button type="button" className="outline" onClick={()=>setModal('')}>انصراف</button><button className="primary" disabled={saving}>{saving?'در حال ثبت...':'ثبت رسید'}</button></div>
      </form>
    </Modal>}
    {modal==='supplier-payment'&&<Modal title="ثبت پرداخت به فروشنده" onClose={()=>setModal('')}>
      <form className="form-grid" onSubmit={saveSupplierPayment}>
        <Field label="بل خرید"><select required value={paymentForm.purchase_id} onChange={e=>setPaymentForm({...paymentForm,purchase_id:e.target.value,amount:String(supplierBills.find(b=>b.invoice_id===e.target.value)?.remaining_amount||'')})}><option value="">انتخاب بل</option>{supplierBills.map(b=><option key={b.invoice_id} value={b.invoice_id}>{b.invoice_no||'—'} · {partyById(b.party_id)?.name||'فروشنده'} · مانده {money(b.remaining_amount,b.currency)}</option>)}</select></Field>
        <Field label="نوعیت پرداخت"><select value={paymentForm.payment_method} onChange={e=>setPaymentForm({...paymentForm,payment_method:e.target.value})}><option value="cash">نقدی</option><option value="hawala">حواله</option></select></Field>
        <Field label="مبلغ پرداخت"><input type="number" required min="0.01" step="0.01" value={paymentForm.amount} onChange={e=>setPaymentForm({...paymentForm,amount:e.target.value})}/></Field>
        {paymentForm.payment_method==='hawala'&&<Field label="شماره حواله"><input required value={paymentForm.transfer_number} onChange={e=>setPaymentForm({...paymentForm,transfer_number:e.target.value})} placeholder="شماره حواله را درج کنید"/></Field>}
        <Field label="باقی‌مانده بدهی"><input readOnly value={money(supplierPaymentRemaining,supplierPaymentCurrency)}/></Field>
        <Field label="تاریخ پرداخت"><input type="date" required value={paymentForm.payment_date} onChange={e=>setPaymentForm({...paymentForm,payment_date:e.target.value})}/></Field>
        <Field label="شماره رسید"><div className="readonly-field" style={{padding:'10px 12px',border:'1px solid var(--border,#ddd)',borderRadius:8,background:'var(--surface-2,#f7f7f7)'}}>به‌صورت خودکار: Rec .01، Rec .02، Rec .03 ...</div></Field>
        <Field label="یادداشت (اختیاری)"><input value={paymentForm.notes} onChange={e=>setPaymentForm({...paymentForm,notes:e.target.value})}/></Field>
        <div className="form-actions"><button type="button" className="outline" onClick={()=>setModal('')}>انصراف</button><button className="primary" disabled={saving}>{saving?'در حال ثبت...':'ثبت پرداخت'}</button></div>
      </form>
    </Modal>}
    {modal==='party'&&<Modal title={editingPartyId?'اصلاح معلومات طرف حساب':'افزودن طرف حساب'} onClose={()=>{setModal('');setEditingPartyId(null)}}><form className="form-grid" onSubmit={saveParty}>
      <Field label="نوع طرف حساب"><select value={partyForm.party_type} onChange={e=>setPartyForm({...partyForm,party_type:e.target.value})}><option value="customer">مشتری</option><option value="supplier">فروشنده</option><option value="both">هر دو</option></select></Field>
      <Field label="نام شخص / شرکت *"><input required value={partyForm.name} onChange={e=>setPartyForm({...partyForm,name:e.target.value})}/></Field>
      <Field label="نام دواخانه / شرکت"><input value={partyForm.pharmacy_name} onChange={e=>setPartyForm({...partyForm,pharmacy_name:e.target.value})}/></Field>
      <Field label="شماره تماس"><input value={partyForm.phone} onChange={e=>setPartyForm({...partyForm,phone:e.target.value})}/></Field>
      <Field label="شخص رابط"><input value={partyForm.contact_person} onChange={e=>setPartyForm({...partyForm,contact_person:e.target.value})}/></Field>
      <Field label="آدرس"><input value={partyForm.address} onChange={e=>setPartyForm({...partyForm,address:e.target.value})}/></Field>
      <Field label="بلانس افتتاحیه (افغانی)"><input type="number" min="0" step="0.01" inputMode="decimal" value={partyForm.opening_balance} onChange={e=>setPartyForm({...partyForm,opening_balance:e.target.value})} placeholder="0"/></Field>
      <div className="form-actions"><button type="button" className="outline" onClick={()=>{setModal('');setEditingPartyId(null)}}>انصراف</button><button className="primary" disabled={saving}>{saving?'در حال ذخیره...':editingPartyId?'ذخیره اصلاحات':'ثبت طرف حساب'}</button></div>
    </form></Modal>}
    {(modal==='purchase'||modal==='sale')&&<Modal title={modal==='purchase'?'ثبت خریداری جدید':'ثبت فروش جدید'} onClose={()=>setModal('')} wide><form onSubmit={e=>saveTransaction(modal,e)}>
      <div className="form-grid three">
        <Field label="گدام *"><select required value={warehouseId} onChange={e=>setWarehouseId(e.target.value)}><option value="">انتخاب گدام</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></Field>
        <Field label={modal==='purchase'?'فروشنده *':'مشتری *' }><select required value={modal==='purchase'?purchaseForm.supplier_id:saleForm.customer_id} onChange={e=>modal==='purchase'?setPurchaseForm({...purchaseForm,supplier_id:e.target.value}):setSaleForm({...saleForm,customer_id:e.target.value})}><option value="">انتخاب {modal==='purchase'?'فروشنده':'مشتری'}</option>{parties.filter(p=>modal==='purchase'?['supplier','both'].includes(p.party_type):['customer','both'].includes(p.party_type)).map(p=><option value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="شماره بل (خودکار)"><input value="" readOnly placeholder="۰۱، ۰۲، ۰۳ ..."/></Field>
        <Field label="تاریخ"><input type="date" value={modal==='purchase'?purchaseForm.purchase_date:saleForm.sale_date} onChange={e=>modal==='purchase'?setPurchaseForm({...purchaseForm,purchase_date:e.target.value}):setSaleForm({...saleForm,sale_date:e.target.value})}/></Field><Field label="ارز سند"><select value={modal==='purchase'?purchaseForm.currency:saleForm.currency} onChange={e=>{const v=e.target.value;modal==='purchase'?setPurchaseForm({...purchaseForm,currency:v,exchange_rate:v==='AFN'?'1':''}):setSaleForm({...saleForm,currency:v,exchange_rate:v==='AFN'?'1':''})}}><option value="AFN">افغانی (AFN)</option><option value="USD">دالر (USD)</option></select></Field><Field label="نرخ تبدیل (یک واحد ارز به افغانی)"><input type="number" min="0.0001" step="0.0001" required disabled={(modal==='purchase'?purchaseForm.currency:saleForm.currency)==='AFN'} value={modal==='purchase'?purchaseForm.exchange_rate:saleForm.exchange_rate} onChange={e=>modal==='purchase'?setPurchaseForm({...purchaseForm,exchange_rate:e.target.value}):setSaleForm({...saleForm,exchange_rate:e.target.value})} placeholder="مثلاً نرخ یک دالر"/></Field>
        {modal==='purchase'?<><Field label="نوع پرداخت خرید"><select value={purchaseForm.payment_type} onChange={e=>setPurchaseForm({...purchaseForm,payment_type:e.target.value,payment_method:e.target.value==='hawala'?'hawala':'cash',paid_amount:e.target.value==='partial'?purchaseForm.paid_amount:''})}><option value="cash">نقدی</option><option value="credit">نسیه</option><option value="hawala">حواله</option><option value="partial">پرداخت قسمی</option></select></Field>{purchaseForm.payment_type==='hawala'&&<Field label="شماره حواله"><input required value={purchaseForm.transfer_number} onChange={e=>setPurchaseForm({...purchaseForm,transfer_number:e.target.value})} placeholder="شماره حواله را درج کنید"/></Field>}{purchaseForm.payment_type==='partial'&&<><Field label="مبلغ پرداخت‌شده"><input type="number" min="0.01" step="0.01" value={purchaseForm.paid_amount} onChange={e=>setPurchaseForm({...purchaseForm,paid_amount:e.target.value})} placeholder="مبلغ پرداخت‌شده"/></Field><Field label="روش پرداخت"><select value={purchaseForm.payment_method} onChange={e=>setPurchaseForm({...purchaseForm,payment_method:e.target.value})}><option value="cash">نقدی</option><option value="hawala">حواله</option></select></Field>{purchaseForm.payment_method==='hawala'&&<Field label="شماره حواله"><input required value={purchaseForm.transfer_number||''} onChange={e=>setPurchaseForm({...purchaseForm,transfer_number:e.target.value})} placeholder="شماره حواله را درج کنید"/></Field>}</>}</>:<><Field label="نوع پرداخت"><select value={saleForm.payment_type} onChange={e=>setSaleForm({...saleForm,payment_type:e.target.value,paid_amount:e.target.value==='partial'?saleForm.paid_amount:''})}><option value="cash">نقدی</option><option value="credit">نسیه</option><option value="partial">پرداخت قسمی</option></select></Field>{saleForm.payment_type==='partial'&&<Field label="مبلغ پرداخت‌شده"><input type="number" min="0.01" step="0.01" value={saleForm.paid_amount} onChange={e=>setSaleForm({...saleForm,paid_amount:e.target.value})} placeholder="مبلغ پرداخت‌شده"/></Field>}{saleForm.payment_type!=='credit'&&<Field label="روش پرداخت"><select value={saleForm.payment_method} onChange={e=>setSaleForm({...saleForm,payment_method:e.target.value})}><option value="cash">نقدی</option><option value="hawala">حواله</option></select></Field>}{saleForm.payment_type!=='credit'&&saleForm.payment_method==='hawala'&&<Field label="شماره حواله"><input required value={saleForm.transfer_number||''} onChange={e=>setSaleForm({...saleForm,transfer_number:e.target.value})} placeholder="شماره حواله را درج کنید"/></Field>}</>}
      </div>
      <div className="lines-head"><h4>اجناس سند</h4><button type="button" className="outline small" onClick={()=>setLines(current=>[...current,blankLine()])}><Plus size={15}/> افزودن جنس</button></div>
      <div className="product-picker-search"><Search size={16}/><input value={productPickerSearch} onChange={e=>setProductPickerSearch(e.target.value)} placeholder="نام جنس، جنریک یا شرکت را جستجو کنید..."/><span>{pickerProducts.length} جنس</span></div>
      <div className="line-list">{lines.map((l,i)=><div className="line-row" key={i}>
        <Field label="جنس"><select required value={l.product_id} onChange={e=>{const p=productById(e.target.value);updateLine(i,'product_id',e.target.value);updateLine(i,'unit_price',String(modal==='purchase'?p?.purchase_price||0:p?.sale_price||0))}}><option value="">انتخاب جنس</option>{products.filter(p=>pickerProducts.some(x=>x.id===p.id)||p.id===l.product_id).map(p=>{const available=stock.filter(s=>s.product_id===p.id&&s.warehouse_id===warehouseId).reduce((sum,s)=>sum+Number(s.quantity||0),0);return <option key={p.id} value={p.id}>{p.name} · {p.dosage_form||'بدون شکل'} · {p.main_unit||'واحد'} · موجودی: {money(available,'')}</option>})}</select></Field>
        <Field label="تعداد"><input required type="number" min="0.001" step="0.001" value={l.quantity} onChange={e=>updateLine(i,'quantity',e.target.value)}/></Field>
        <Field label="قیمت واحد"><input required type="number" min="0" step="0.01" value={l.unit_price} onChange={e=>updateLine(i,'unit_price',e.target.value)}/></Field>
        <Field label="تخفیف"><input type="number" min="0" step="0.01" value={l.discount} onChange={e=>updateLine(i,'discount',e.target.value)}/></Field>
        {modal==='purchase'&&<><Field label="شماره بچ (اختیاری)"><input value={l.batch_number} onChange={e=>updateLine(i,'batch_number',e.target.value)}/></Field><Field label="تاریخ انقضا *"><input required type="date" value={l.expiry_date} onChange={e=>updateLine(i,'expiry_date',e.target.value)}/></Field></>}
        <button type="button" className="remove-line icon-btn" onClick={()=>setLines(lines.length>1?lines.filter((_,n)=>n!==i):[blankLine()])}><X size={17}/></button>
      </div>)}</div>
      <div className="quick-add"><button type="button" className="text-btn" onClick={()=>{setProductForm({...productForm,name:'',purchase_price:'0',sale_price:'0'});setQuickProduct(true)}}><Plus size={15}/> جنس در فهرست نیست؟ افزودن سریع جنس جدید</button></div>
      <div className="transaction-total"><span>مجموع بل جدید</span><strong>{money(lineTotal,modal==='purchase'?purchaseForm.currency:saleForm.currency)}</strong><span>باقی‌داری قبلی</span><strong>{previousBalanceLoading?'در حال بررسی...':money(previousBalance,modal==='purchase'?purchaseForm.currency:saleForm.currency)}</strong><span>مجموع قابل پرداخت</span><strong>{money(lineTotal+previousBalance,modal==='purchase'?purchaseForm.currency:saleForm.currency)}</strong></div>{<div className="transaction-total"><span>پرداخت این بل</span><strong>{money(['cash','hawala'].includes(modal==='purchase'?purchaseForm.payment_type:saleForm.payment_type)?lineTotal:(modal==='purchase'?purchaseForm.payment_type:saleForm.payment_type)==='credit'?0:Number((modal==='purchase'?purchaseForm.paid_amount:saleForm.paid_amount)||0),modal==='purchase'?purchaseForm.currency:saleForm.currency)}</strong><span>باقی‌داری مجموع حساب</span><strong>{money(Math.max(0,lineTotal+previousBalance-(['cash','hawala'].includes(modal==='purchase'?purchaseForm.payment_type:saleForm.payment_type)?lineTotal:(modal==='purchase'?purchaseForm.payment_type:saleForm.payment_type)==='credit'?0:Number((modal==='purchase'?purchaseForm.paid_amount:saleForm.paid_amount)||0))),modal==='purchase'?purchaseForm.currency:saleForm.currency)}</strong></div>}
      <div className="form-actions"><button type="button" className="outline" onClick={()=>setModal('')}>انصراف</button><button className="primary" disabled={saving}>{saving?'در حال ثبت سند...':modal==='purchase'?'ثبت خرید و افزایش موجودی':'ثبت فروش و کاهش موجودی'}</button></div>
    </form></Modal>}
    {quickProduct&&<Modal title="افزودن سریع جنس جدید" onClose={()=>setQuickProduct(false)}><form className="form-grid" onSubmit={addQuickProduct}><Field label="نام جنس *"><input required value={productForm.name} onChange={e=>setProductForm({...productForm,name:e.target.value})}/></Field><Field label="نام جنریک"><input value={productForm.generic_name} onChange={e=>setProductForm({...productForm,generic_name:e.target.value})}/></Field><Field label="دوز"><input value={productForm.strength} onChange={e=>setProductForm({...productForm,strength:e.target.value})}/></Field><Field label="شکل دوا"><select value={productForm.dosage_form} onChange={e=>setProductForm({...productForm,dosage_form:e.target.value})}>{['قرص','کپسول','شربت','سسپنشن','قطره','کریم','پماد','ویال','امپول','سیروم','سایر'].map(x=><option>{x}</option>)}</select></Field><Field label="قیمت خرید"><input type="number" min="0" value={productForm.purchase_price} onChange={e=>setProductForm({...productForm,purchase_price:e.target.value})}/></Field><Field label="قیمت فروش"><input type="number" min="0" value={productForm.sale_price} onChange={e=>setProductForm({...productForm,sale_price:e.target.value})}/></Field><div className="form-actions"><button type="button" className="outline" onClick={()=>setQuickProduct(false)}>انصراف</button><button className="primary" disabled={saving}>ثبت و برگشت به سند</button></div></form></Modal>}
  </div>
}

function moneyBreakdown(values={}) {
  return Object.entries(values).filter(([,amount])=>Number(amount)!==0).map(([currency,amount])=>money(amount,currency)).join(' / ') || money(0,'AFN')
}

function Dashboard({stats,purchases,sales,products,stock,selectedMonth,onMonthChange,onPage,onAddPurchase,onAddSale,onRefresh,orgId,branchId,warehouseId}) {
  const [warehouseOpen,setWarehouseOpen]=useState(false)
  const [smartAlertCount,setSmartAlertCount]=useState(null)
  const [alertCheckError,setAlertCheckError]=useState('')
  const checkSmartAlerts=async()=>{
    if(!orgId||!branchId||!warehouseId){setSmartAlertCount(null);return}
    setAlertCheckError('')
    try{
      const now=new Date()
      const from=new Date(now);from.setDate(from.getDate()-29)
      const fromDate=localDate(from)
      const toDate=localDate(now)
      const [stockResult,batchResult,salesResult]=await Promise.all([
        supabase.from('current_stock').select('product_id,quantity').eq('org_id',orgId).eq('branch_id',branchId).eq('warehouse_id',warehouseId),
        supabase.from('batch_stock').select('expiry_date').eq('org_id',orgId).eq('branch_id',branchId).eq('warehouse_id',warehouseId).gt('current_quantity',0),
        supabase.from('sales').select('id').eq('org_id',orgId).eq('branch_id',branchId).eq('warehouse_id',warehouseId).eq('status','posted').gte('sale_date',fromDate).lte('sale_date',toDate)
      ])
      if(stockResult.error)throw stockResult.error
      if(batchResult.error)throw batchResult.error
      if(salesResult.error)throw salesResult.error
      const saleIds=(salesResult.data||[]).map(row=>row.id)
      let soldRows=[]
      if(saleIds.length){
        const {data,error}=await supabase.from('sale_items').select('product_id,quantity').in('sale_id',saleIds)
        if(error)throw error
        soldRows=data||[]
      }
      const quantities=new Map()
      for(const row of stockResult.data||[])quantities.set(row.product_id,(quantities.get(row.product_id)||0)+Number(row.quantity||0))
      const soldByProduct=new Map()
      for(const row of soldRows)soldByProduct.set(row.product_id,(soldByProduct.get(row.product_id)||0)+Number(row.quantity||0))
      const low=products.filter(p=>{
        const quantity=quantities.get(p.id)||0
        const sold=soldByProduct.get(p.id)||0
        const target=Math.max(Number(p.min_stock||0),sold)
        return quantity<=Number(p.min_stock||0)||quantity===0||Math.max(0,Math.ceil(target-quantity))>0
      }).length
      const noSales=products.filter(p=>(quantities.get(p.id)||0)>0&&(soldByProduct.get(p.id)||0)===0).length
      const todayDate=new Date();todayDate.setHours(0,0,0,0)
      const limitDate=new Date(todayDate);limitDate.setDate(limitDate.getDate()+90)
      const expiry=(batchResult.data||[]).filter(row=>{
        if(!row.expiry_date)return false
        const d=new Date(row.expiry_date+'T00:00:00')
        return d<todayDate||d<=limitDate
      }).length
      setSmartAlertCount(low+expiry+noSales)
    }catch(e){setAlertCheckError(e?.message||'بررسی هشدارها انجام نشد.');setSmartAlertCount(null)}
  }
  useEffect(()=>{checkSmartAlerts()},[orgId,branchId,warehouseId,products])
  const lowStock=stock.filter(item=>{
    const product=products.find(x=>x.id===item.product_id)
    return product&&Number(item.quantity)<=Number(product.min_stock)
  })
  const cards=[
    {label:'تعداد اجناس',value:stats.products,unit:'جنس',icon:Package,tone:'mint'},
    {label:'موجودی کل',value:money(stats.stock,''),unit:'واحد',icon:Boxes,tone:'blue'},
    {label:'خریدهای ماه',value:moneyBreakdown(stats.purchaseByCurrency),unit:stats.purchases+' سند',icon:ArrowDownLeft,tone:'amber'},
    {label:'فروشات ماه',value:moneyBreakdown(stats.saleByCurrency),unit:stats.sales+' سند',icon:ArrowUpRight,tone:'violet'}
  ]
  return <div className="dashboard">
    <div className="welcome-row"><div><span className="eyebrow">خلاصه وضعیت</span><h1>خوش آمدید 👋</h1><p>وضعیت عمومی دواخانه را از این‌جا مدیریت کنید.</p></div><button className="outline" onClick={onRefresh}><RefreshCw size={16}/> تازه‌سازی</button></div>
    <div className="stats-grid">{cards.map(c=><div className="stat-card" key={c.label}><div className={'stat-icon '+c.tone}><c.icon size={20}/></div><span>{c.label}</span><strong>{c.value}</strong><small>{c.unit}</small></div>)}</div>
    <button type="button" className="panel" onClick={()=>onPage('smart')} style={{width:'100%',textAlign:'right',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,borderColor:smartAlertCount>0?'#efc76c':undefined,background:smartAlertCount>0?'#fffaf0':undefined}}>
      <span style={{display:'flex',alignItems:'center',gap:10}}><span className="stat-icon amber"><AlertCircle size={20}/></span><span><b>هشدارهای هوشمند</b><small style={{display:'block',marginTop:4,color:'var(--muted)'}}>{alertCheckError?'بررسی هشدارها ناموفق بود':smartAlertCount===null?'در حال بررسی وضعیت گدام...':smartAlertCount>0?'هشدار موجودی یا تاریخ انقضا نیازمند بررسی است':'هشدار مهمی شناسایی نشد'}</small></span></span>
      <strong style={{fontSize:22}}>{smartAlertCount===null?'—':smartAlertCount}</strong>
    </button>
    <div className="panel warehouse-overview">
      <div className="panel-head">
        <div><h3>خلاصه گدام</h3><p>{(stats.stockByWarehouse||[]).length} گدام · {lowStock.length} جنس با موجودی کم</p></div>
        <button type="button" className="outline small" onClick={()=>setWarehouseOpen(value=>!value)} aria-expanded={warehouseOpen}><Warehouse size={15}/>{warehouseOpen?'بستن جزئیات':'نمایش جزئیات'}<ChevronDown size={15} style={{transform:warehouseOpen?'rotate(180deg)':'none',transition:'transform .2s'}}/></button>
      </div>
      {warehouseOpen&&<div className="warehouse-details">
        <div className="financial-grid">{(stats.stockByWarehouse||[]).map(w=><div key={w.id}><span>{w.name}</span><strong>{w.quantity} واحد</strong><small>{w.products} جنس دارای موجودی</small></div>)}</div>
        <div className="warehouse-low-stock"><div className="lines-head"><h4>هشدار موجودی کم</h4><button className="text-btn" onClick={()=>onPage('stock')}>مشاهده گدام</button></div>
          {lowStock.length?lowStock.slice(0,5).map(item=><div className="low-row" key={item.product_id}><span>{products.find(p=>p.id===item.product_id)?.name}</span><b>{item.quantity}</b></div>):<div className="ok-stock"><Check size={17}/> در حال حاضر جنس کم‌موجودی شناسایی نشد.</div>}
        </div>
      </div>}
    </div>
    <div className="quick-actions"><button className="quick-card" onClick={onAddSale}><span className="quick-icon sale"><ShoppingBag/></span><span><b>فروش جدید</b><small>ثبت فروش و صدور بل</small></span><Plus size={18}/></button><button className="quick-card" onClick={onAddPurchase}><span className="quick-icon purchase"><ShoppingCart/></span><span><b>ثبت خریداری</b><small>افزودن جنس به موجودی</small></span><Plus size={18}/></button><button className="quick-card" onClick={()=>onPage('products')}><span className="quick-icon items"><Package/></span><span><b>فهرست اجناس</b><small>جستجو و افزودن جنس</small></span><Plus size={18}/></button><button className="quick-card" onClick={()=>onPage('parties')}><span className="quick-icon people"><Users/></span><span><b>طرف حساب‌ها</b><small>مشتری و فروشنده</small></span><Plus size={18}/></button></div>
    <div className="dashboard-columns">
      <div className="panel"><div className="panel-head"><div><h3>فروشات جدید</h3><p>آخرین اسناد فروش</p></div><button className="text-btn" onClick={()=>onPage('sales')}>مشاهده همه</button></div>{sales.length?<div className="recent-list horizontal-recent">{sales.slice(0,5).map(s=><div className="recent-row" key={s.id}><span className="recent-icon sale"><ArrowUpRight size={17}/></span><div><b>{s.invoice_no||'بل فروش'}</b><small>{s.sale_date}</small></div><strong>{money(s.total,s.currency)}</strong></div>)}</div>:<Empty text="فروش جدیدی ثبت نشده است."/>}</div>
      <div className="panel"><div className="panel-head"><div><h3>خریداری جدید</h3><p>آخرین اسناد خرید</p></div><button className="text-btn" onClick={()=>onPage('purchases')}>مشاهده همه</button></div>{purchases.length?<div className="recent-list horizontal-recent">{purchases.slice(0,5).map(p=><div className="recent-row" key={p.id}><span className="recent-icon purchase"><ArrowDownLeft size={17}/></span><div><b>{p.invoice_no||'بل خرید'}</b><small>{p.purchase_date}</small></div><strong>{money(p.total,p.currency)}</strong></div>)}</div>:<Empty text="خریداری جدیدی ثبت نشده است."/>}</div>
    </div>
    <div className="panel financial-summary"><div className="panel-head"><div><h3>خلاصه مالی ماه انتخاب‌شده</h3><p>مجموع اسناد ثبت‌شده در این ماه</p></div><label className="field" style={{maxWidth:190,margin:0}}><span>انتخاب ماه</span><input type="month" value={selectedMonth} onChange={e=>onMonthChange(e.target.value)} /></label></div><div className="financial-grid"><div><span>مجموع خریداری</span><strong>{moneyBreakdown(stats.purchaseByCurrency)}</strong><small>{stats.purchases} سند</small></div><div><span>مجموع فروشات</span><strong>{moneyBreakdown(stats.saleByCurrency)}</strong><small>{stats.sales} سند</small></div></div></div>
  </div>
}
function Transactions({kind,rows,parties,products=[],onAdd,onRefresh}) {
  const purchase=kind==='purchase'
  const [selected,setSelected]=useState(null)
  const [items,setItems]=useState([])
  const [editing,setEditing]=useState(false)
  const [invoiceNo,setInvoiceNo]=useState('')
  const [docDate,setDocDate]=useState('')
  const [partyId,setPartyId]=useState('')
  const [paid,setPaid]=useState('0')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const productsName=id=>products.find(p=>p.id===id)?.name||'جنس'
  const total=items.reduce((sum,item)=>sum+Math.max(0,Number(item.quantity||0)*Number(item.unit_price||0)-Number(item.discount||0)),0)
  const totalDiscount=items.reduce((sum,item)=>sum+Number(item.discount||0),0)
  const blankEditLine=()=>({product_id:'',quantity:'1',unit_price:'0',discount:'0',batch_number:'',expiry_date:''})
  async function openBill(r,edit=false) {
    setSelected(r);setInvoiceNo(r.invoice_no||'');setDocDate(purchase?r.purchase_date:r.sale_date)
    setPartyId((purchase?r.supplier_id:r.customer_id)||'');setPaid(String(r.paid||0))
    setEditing(edit);setError('');setBusy(true)
    const columns=purchase?'product_id,quantity,unit_price,discount,line_total,batch_number,expiry_date':'id,batch_id,product_id,quantity,unit_price,discount,line_total'
    const {data,error:loadError}=await supabase.from(purchase?'purchase_items':'sale_items').select(columns).eq(purchase?'purchase_id':'sale_id',r.id)
    if(loadError){setError('اقلام بیل بارگذاری نشد: '+loadError.message);setItems([])}
    else {
      let expiryByItem={}
      if(!purchase && (data||[]).length){
        const ids=data.map(x=>x.id)
        const {data:allocations,error:allocationError}=await supabase.from('stock_allocations').select('sale_item_id,batch_id').in('sale_item_id',ids)
        if(allocationError)setError('تاریخ انقضای اجناس بارگذاری نشد: '+allocationError.message)
        else {
          const batchIds=[...new Set([...(allocations||[]).map(x=>x.batch_id),...(data||[]).map(x=>x.batch_id)].filter(Boolean))]
          if(batchIds.length){
            const {data:batches,error:batchError}=await supabase.from('product_batches').select('id,expiry_date').in('id',batchIds)
            if(batchError)setError('تاریخ انقضای اجناس بارگذاری نشد: '+batchError.message)
            else {
              const byBatch=Object.fromEntries((batches||[]).map(x=>[x.id,x.expiry_date]))
              for(const item of data){
                const batchIdsForItem=[...(allocations||[]).filter(x=>x.sale_item_id===item.id).map(x=>x.batch_id),item.batch_id].filter(Boolean)
                expiryByItem[item.id]=[...new Set(batchIdsForItem.map(id=>byBatch[id]).filter(Boolean))].sort().join('، ')
              }
            }
          }
        }
      }
      setItems((data||[]).map(item=>({...item,quantity:String(item.quantity),unit_price:String(item.unit_price),discount:String(item.discount||0),batch_number:item.batch_number||'',expiry_date:item.expiry_date||expiryByItem[item.id]||''})))
    }
    setBusy(false)
  }
  function updateItem(index,key,value){setItems(current=>current.map((item,i)=>i===index?{...item,[key]:value}:item))}
  async function saveBill() {
    if(!selected||busy)return
    if(!invoiceNo.trim()){setError('شماره بیل را وارد کنید.');return}
    if(!docDate){setError('تاریخ بیل را انتخاب کنید.');return}
    const valid=items.filter(item=>item.product_id&&Number(item.quantity)>0&&Number(item.unit_price)>=0)
    if(!valid.length){setError('حداقل یک جنس معتبر در بیل اضافه کنید.');return}
    if(valid.some(item=>!Number.isFinite(Number(item.quantity))||!Number.isFinite(Number(item.unit_price))||!Number.isFinite(Number(item.discount||0))||Number(item.discount||0)<0||Number(item.discount||0)>Number(item.quantity)*Number(item.unit_price))){setError('مقدار، قیمت یا تخفیف یکی از اجناس درست نیست.');return}
    if(purchase&&valid.some(item=>!item.expiry_date)){setError('تاریخ انقضای هر جنس خرید را وارد کنید. شماره بچ اختیاری است.');return}
    const paidAmount=Number(paid||0)
    if(!Number.isFinite(paidAmount)||paidAmount<0||paidAmount>total){setError('مبلغ پرداخت‌شده درست نیست.');return}
    setBusy(true);setError('')
    const payload=valid.map((item,index)=>({product_id:item.product_id,quantity:Number(item.quantity),unit_price:Number(item.unit_price),discount:Number(item.discount||0),...(purchase?{batch_number:item.batch_number.trim()||`بدون-شماره-${selected.id.slice(0,8)}-${index+1}`,expiry_date:item.expiry_date}:{})}))
    const args=purchase
      ? {p_purchase_id:selected.id,p_supplier_id:partyId||null,p_invoice_no:invoiceNo.trim(),p_purchase_date:docDate,p_paid:paidAmount,p_items:payload}
      : {p_sale_id:selected.id,p_customer_id:partyId||null,p_invoice_no:invoiceNo.trim(),p_sale_date:docDate,p_paid:paidAmount,p_items:payload}
    const {error:saveError}=await supabase.rpc(purchase?'edit_posted_purchase':'edit_posted_sale',args)
    setBusy(false)
    if(saveError){setError('اصلاح بیل انجام نشد: '+saveError.message);return}
    setSelected(null);setEditing(false);setError('');onRefresh()
  }
  async function deleteBill(r) {
    const label=purchase?'خرید':'فروش'
    const ok=window.confirm('آیا مطمئن هستید بیل '+(r.invoice_no||'بدون شماره')+' حذف شود؟\\n\\nموجودی گدام و حساب‌های مربوطه مطابق سوابق قابل برگشت اصلاح می‌شوند. این کار برگشت‌پذیر نیست.')
    if(!ok)return
    setBusy(true);setError('')
    const {error:deleteError}=await supabase.rpc(purchase?'delete_posted_purchase':'delete_posted_sale',purchase?{p_purchase_id:r.id}:{p_sale_id:r.id})
    setBusy(false)
    if(deleteError){alert('حذف بیل انجام نشد: '+deleteError.message);return}
    if(selected?.id===r.id)setSelected(null)
    alert('بیل '+label+' با موفقیت حذف شد.')
    onRefresh()
  }
  async function printRowBill(r) {
    const w=window.open('','_blank')
    if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}
    const {data,error:loadError}=await supabase.from(purchase?'purchase_items':'sale_items').select(purchase?'product_id,quantity,unit_price,discount,line_total,expiry_date':'id,batch_id,product_id,quantity,unit_price,discount,line_total').eq(purchase?'purchase_id':'sale_id',r.id)
    if(loadError){w.close();alert('اقلام بیل برای چاپ بارگذاری نشد: '+loadError.message);return}
    let expiryByItem={}
    if(!purchase && (data||[]).length){
      const ids=data.map(x=>x.id)
      const {data:allocations,error:allocationError}=await supabase.from('stock_allocations').select('sale_item_id,batch_id').in('sale_item_id',ids)
      if(allocationError){w.close();alert('تاریخ انقضا بارگذاری نشد: '+allocationError.message);return}
      const batchIds=[...new Set([...(allocations||[]).map(x=>x.batch_id),...(data||[]).map(x=>x.batch_id)].filter(Boolean))]
      if(batchIds.length){
        const {data:batches,error:batchError}=await supabase.from('product_batches').select('id,expiry_date').in('id',batchIds)
        if(batchError){w.close();alert('تاریخ انقضا بارگذاری نشد: '+batchError.message);return}
        const byBatch=Object.fromEntries((batches||[]).map(x=>[x.id,x.expiry_date]))
        for(const item of data){const batchList=[...(allocations||[]).filter(x=>x.sale_item_id===item.id).map(x=>x.batch_id),item.batch_id].filter(Boolean);expiryByItem[item.id]=[...new Set(batchList.map(id=>byBatch[id]).filter(Boolean))].sort().join('، ')}
      }
    }
    const party=parties.find(x=>x.id===(purchase?r.supplier_id:r.customer_id))
    const totalAmount=(data||[]).reduce((sum,item)=>sum+Number(item.line_total||0),0), totalDiscount=(data||[]).reduce((sum,item)=>sum+Number(item.discount||0),0)
    const html='<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>بیل '+(r.invoice_no||'')+'</title><style>body{font-family:Arial,sans-serif;padding:28px;color:#111}h2{text-align:center}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #777;padding:9px;text-align:right}.totals{direction:ltr;text-align:left;margin:6px auto 0 0;width:230px;max-width:100%;font-size:11px;font-weight:600}.totals div{display:grid;grid-template-columns:1fr auto;align-items:center;gap:10px;padding:4px 0;border-bottom:1px solid #ddd}.totals strong{white-space:nowrap;font-size:11px}.meta{display:flex;justify-content:space-between}.seller-signature{text-align:center;margin:14px auto 0;min-height:58px;font-size:13px;font-weight:600}.seller-signature span{display:block;margin-top:12px;letter-spacing:2px}</style></head><body><h2>'+(purchase?'بیل خریداری':'بیل فروش')+'</h2><div class="meta"><span>شماره بیل: '+(r.invoice_no||'—')+'</span><span>تاریخ: '+(purchase?r.purchase_date:r.sale_date)+'</span></div><p>'+(purchase?'فروشنده':'مشتری')+': '+(party?.name||'نقدی / نامشخص')+'</p>'+(r.transfer_number?'<p>شماره حواله: '+escapeBillHtml(r.transfer_number)+'</p>':'')+'<table><thead><tr><th>اقلام</th><th>اسم جنس</th><th>کمپنی</th><th>تاریخ انقضا</th><th>مقدار</th><th>قیمت</th><th>تخفیف</th><th>مجموعه</th></tr></thead><tbody>'+(data||[]).map((i,index)=>{const product=products.find(p=>p.id===i.product_id);return '<tr><td>'+(index+1)+'</td><td>'+productsName(i.product_id)+'</td><td>'+(product?.manufacturer||'—')+'</td><td>'+(i.expiry_date||'—')+'</td><td>'+i.quantity+'</td><td>'+i.unit_price+'</td><td>'+Number(i.discount||0)+'</td><td>'+i.line_total+'</td></tr>'}).join('')+'</tbody></table><div class="totals"><div><span>مجموع بل جدید</span><strong>'+money(totalAmount,r.currency)+'</strong></div><div><span>باقی‌داری قبلی</span><strong>'+money(r.previous_balance||0,r.currency)+'</strong></div><div><span>مجموع قابل پرداخت</span><strong>'+money(totalAmount+Number(r.previous_balance||0),r.currency)+'</strong></div><div><span>مجموع تخفیف</span><strong>'+money(totalDiscount,r.currency)+'</strong></div><div><span>رسید</span><strong>'+money(r.paid,r.currency)+'</strong></div><div><span>مبلغ باقی‌مانده</span><strong>'+money(Math.max(0,totalAmount+Number(r.previous_balance||0)-Number(r.paid||0)),r.currency)+'</strong></div></div><div class="seller-signature">مهر و امضای فروشنده<span>............................</span></div><script>window.onload=function(){window.print()}<\\/script></body></html>'
    w.document.write(html);w.document.close()
  }
  function escapeBillHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
  }
  function buildBillPdfElement(r, billItems) {
    const party=parties.find(x=>x.id===(purchase?r.supplier_id:r.customer_id))
    const totalAmount=billItems.reduce((sum,item)=>sum+Number(item.quantity||0)*Number(item.unit_price||0)-Number(item.discount||0),0)
    const totalDiscount=billItems.reduce((sum,item)=>sum+Number(item.discount||0),0)
    const element=document.createElement('div')
    element.dir='rtl'
    element.style.cssText='font-family:Arial,sans-serif;color:#111;background:#fff;padding:24px;width:100%;box-sizing:border-box'
    element.innerHTML=`
      <h2 style="text-align:center;margin:0 0 18px">${purchase?'بیل خریداری':'بیل فروش'}</h2>
      <div style="display:flex;justify-content:space-between;margin-bottom:12px">
        <span>شماره بیل: ${escapeBillHtml(r.invoice_no||'—')}</span>
        <span>تاریخ: ${escapeBillHtml(purchase?r.purchase_date:r.sale_date)}</span>
      </div>
      <div style="margin:8px 0 12px;line-height:1.9;font-size:12px"><p style="margin:2px 0">${purchase?'فروشنده':'مشتری'}: <b>${escapeBillHtml(party?.name||'نقدی / نامشخص')}</b></p>${r.transfer_number?`<p style="margin:2px 0">شماره حواله: <b>${escapeBillHtml(r.transfer_number)}</b></p>`:''}${party?.pharmacy_name?`<p style="margin:2px 0">نام دواخانه: ${escapeBillHtml(party.pharmacy_name)}</p>`:''}${party?.contact_person?`<p style="margin:2px 0">شخص رابط: ${escapeBillHtml(party.contact_person)}</p>`:''}${party?.phone?`<p style="margin:2px 0">شماره تماس: ${escapeBillHtml(party.phone)}</p>`:''}${party?.address?`<p style="margin:2px 0">آدرس: ${escapeBillHtml(party.address)}</p>`:''}</div>
      <table style="width:100%;border-collapse:collapse;margin-top:16px;font-size:12px">
        <thead><tr>${['اقلام','اسم جنس','کمپنی','تاریخ انقضا','مقدار','قیمت','تخفیف','مجموعه'].map(x=>`<th style="border:1px solid #777;padding:8px;text-align:right;background:#f2f2f2">${x}</th>`).join('')}</tr></thead>
        <tbody>${billItems.map((item,index)=>{const product=products.find(p=>p.id===item.product_id);const lineTotal=Number(item.quantity||0)*Number(item.unit_price||0)-Number(item.discount||0);return `<tr><td style="border:1px solid #777;padding:8px">${index+1}</td><td style="border:1px solid #777;padding:8px">${escapeBillHtml(product?.name||'جنس')}</td><td style="border:1px solid #777;padding:8px">${escapeBillHtml(product?.manufacturer||'—')}</td><td style="border:1px solid #777;padding:8px">${escapeBillHtml(item.expiry_date||'—')}</td><td style="border:1px solid #777;padding:8px">${escapeBillHtml(item.quantity)}</td><td style="border:1px solid #777;padding:8px">${escapeBillHtml(item.unit_price)}</td><td style="border:1px solid #777;padding:8px">${escapeBillHtml(item.discount||0)}</td><td style="border:1px solid #777;padding:8px">${escapeBillHtml(lineTotal)}</td></tr>`}).join('')}</tbody>
      </table>
      <div style="width:250px;margin:14px auto 0 0;font-size:12px;text-align:left">
        <p>مجموع بل جدید: <b>${escapeBillHtml(money(totalAmount,r.currency))}</b></p>
        <p>باقی‌داری قبلی: <b>${escapeBillHtml(money(r.previous_balance||0,r.currency))}</b></p>
        <p>مجموع قابل پرداخت: <b>${escapeBillHtml(money(totalAmount+Number(r.previous_balance||0),r.currency))}</b></p>
        <p>مجموع تخفیف: <b>${escapeBillHtml(money(totalDiscount,r.currency))}</b></p>
        <p>پرداخت‌شده: <b>${escapeBillHtml(money(r.paid,r.currency))}</b></p>
        <p>باقی‌مانده: <b>${escapeBillHtml(money(Math.max(0,totalAmount+Number(r.previous_balance||0)-Number(r.paid||0)),r.currency))}</b></p>
      </div>
      <div style="text-align:center;margin-top:28px">مهر و امضای فروشنده<br/><br/>............................</div>`
    return element
  }
  async function downloadBillPdf() {
    if(!selected||!items.length)return
    try{
      setBusy(true);setError('')
      const element=buildBillPdfElement(selected,items)
      const filename=(purchase?'خرید':'فروش')+'-'+(selected.invoice_no||selected.id.slice(0,8))+'.pdf'
      await html2pdf().set({margin:8,filename,image:{type:'jpeg',quality:0.98},html2canvas:{scale:2,useCORS:true,backgroundColor:'#ffffff'},jsPDF:{unit:'mm',format:'a4',orientation:'landscape'}}).from(element).save()
    }catch(e){setError('ساخت فایل PDF انجام نشد: '+errText(e))}
    finally{setBusy(false)}
  }
  async function sendBillWhatsApp() {
    if(!selected||!items.length)return
    try{
      setBusy(true);setError('')
      const element=buildBillPdfElement(selected,items)
      const blob=await html2pdf().set({margin:8,image:{type:'jpeg',quality:0.98},html2canvas:{scale:2,useCORS:true,backgroundColor:'#ffffff'},jsPDF:{unit:'mm',format:'a4',orientation:'landscape'}}).from(element).outputPdf('blob')
      const filename=(purchase?'خرید':'فروش')+'-'+(selected.invoice_no||selected.id.slice(0,8))+'.pdf'
      const file=new File([blob],filename,{type:'application/pdf'})
      const party=parties.find(x=>x.id===(purchase?selected.supplier_id:selected.customer_id))
      const totalAmount=items.reduce((sum,item)=>sum+Number(item.quantity||0)*Number(item.unit_price||0)-Number(item.discount||0),0)
      const message=(purchase?'بیل خریداری':'بیل فروش')+' شماره '+(selected.invoice_no||'—')+'\n'+(purchase?'فروشنده: ':'مشتری: ')+(party?.name||'نقدی')+(party?.phone?'\nشماره تماس: '+party.phone:'')+(party?.address?'\nآدرس: '+party.address:'')+'\nمجموع بل جدید: '+money(totalAmount,selected.currency)+'\nباقی‌داری قبلی: '+money(selected.previous_balance||0,selected.currency)+'\nمجموع قابل پرداخت: '+money(totalAmount+Number(selected.previous_balance||0),selected.currency)+'\nپرداخت این بل: '+money(selected.paid,selected.currency)+'\nباقی‌داری مجموع حساب: '+money(Math.max(0,totalAmount+Number(selected.previous_balance||0)-Number(selected.paid||0)),selected.currency)
      if(navigator.share&&navigator.canShare?.({files:[file]})){
        await navigator.share({files:[file],title:'بیل '+(selected.invoice_no||''),text:message})
      }else{
        const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=filename;link.click();URL.revokeObjectURL(link.href)
        window.open('https://wa.me/?text='+encodeURIComponent(message+'\nفایل PDF را نیز پس از دانلود به این گفتگو ضمیمه کنید.'),'_blank','noopener,noreferrer')
        setError('فایل PDF دانلود شد. در واتساپ، فایل دانلودشده را به پیام ضمیمه کنید.')
      }
    }catch(e){if(e?.name!=='AbortError')setError('ارسال بیل از طریق واتساپ انجام نشد: '+errText(e))}
    finally{setBusy(false)}
  }
  function printBill() {
    if(!selected)return
    const party=parties.find(x=>x.id===(purchase?selected.supplier_id:selected.customer_id))
    const html=`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>بیل ${selected.invoice_no||''}</title><style>body{font-family:Arial,sans-serif;padding:28px;color:#111}h2{text-align:center}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #777;padding:9px;text-align:right}.totals{direction:ltr;text-align:left;margin:6px auto 0 0;width:230px;max-width:100%;font-size:11px;font-weight:600}.totals div{display:grid;grid-template-columns:1fr auto;align-items:center;gap:10px;padding:4px 0;border-bottom:1px solid #ddd}.totals strong{white-space:nowrap;font-size:11px}.meta{display:flex;justify-content:space-between}.seller-signature{text-align:center;margin:14px auto 0;min-height:58px;font-size:13px;font-weight:600}.seller-signature span{display:block;margin-top:12px;letter-spacing:2px}</style></head><body><h2>${purchase?'بیل خریداری':'بیل فروش'}</h2><div class="meta"><span>شماره بیل: ${invoiceNo||'—'}</span><span>تاریخ: ${docDate}</span></div><div style="line-height:1.9;margin:8px 0 12px"><p style="margin:2px 0">${purchase?'فروشنده':'مشتری'}: <b>${escapeBillHtml(party?.name||'نقدی / نامشخص')}</b></p>${selected.transfer_number?`<p style="margin:2px 0">شماره حواله: <b>${escapeBillHtml(selected.transfer_number)}</b></p>`:''}${party?.pharmacy_name?`<p style="margin:2px 0">نام دواخانه: ${escapeBillHtml(party.pharmacy_name)}</p>`:''}${party?.contact_person?`<p style="margin:2px 0">شخص رابط: ${escapeBillHtml(party.contact_person)}</p>`:''}${party?.phone?`<p style="margin:2px 0">شماره تماس: ${escapeBillHtml(party.phone)}</p>`:''}${party?.address?`<p style="margin:2px 0">آدرس: ${escapeBillHtml(party.address)}</p>`:''}</div><table><thead><tr><th>اقلام</th><th>اسم جنس</th><th>کمپنی</th><th>تاریخ انقضا</th><th>مقدار</th><th>قیمت</th><th>تخفیف</th><th>مجموعه</th></tr></thead><tbody>${items.map((i,index)=>{const product=products.find(p=>p.id===i.product_id);return `<tr><td>${index+1}</td><td>${productsName(i.product_id)}</td><td>${product?.manufacturer||'—'}</td><td>${i.expiry_date||'—'}</td><td>${i.quantity}</td><td>${i.unit_price}</td><td>${Number(i.discount||0)}</td><td>${Number(i.quantity)*Number(i.unit_price)-Number(i.discount||0)}</td></tr>`}).join('')}</tbody></table><div class="totals"><div><span>مجموع بل جدید</span><strong>${money(total,selected.currency)}</strong></div><div><span>باقی‌داری قبلی</span><strong>${money(selected.previous_balance||0,selected.currency)}</strong></div><div><span>مجموع قابل پرداخت</span><strong>${money(total+Number(selected.previous_balance||0),selected.currency)}</strong></div><div><span>مجموع تخفیف</span><strong>${money(totalDiscount,selected.currency)}</strong></div><div><span>رسید</span><strong>${money(paid,selected.currency)}</strong></div><div><span>مبلغ باقی‌مانده</span><strong>${money(Math.max(0,total+Number(selected.previous_balance||0)-Number(paid)),selected.currency)}</strong></div></div><div class="seller-signature">مهر و امضای فروشنده<span>............................</span></div><script>window.onload=()=>window.print()<\\/script></body></html>`
    const w=window.open('','_blank');if(!w){alert('اجازه بازشدن پنجره چاپ را بدهید.');return}w.document.write(html);w.document.close()
  }
  const availableParties=parties.filter(p=>purchase?['supplier','both'].includes(p.party_type):['customer','both'].includes(p.party_type))
  return <div className="panel"><div className="panel-head"><div><h3>{purchase?'بیل خرید':'بیل فروش'}</h3><p>فهرست بیل‌های ثبت‌شده</p></div><div className="head-actions"><button className="outline" onClick={onRefresh}><RefreshCw size={15}/> تازه‌سازی</button><button className="primary" onClick={onAdd}><Plus size={17}/>{purchase?'ثبت خرید':'فروش جدید'}</button></div></div><div className="table-wrap"><table><thead><tr><th>شماره بل</th><th>{purchase?'فروشنده':'مشتری'}</th><th>تاریخ</th><th>مجموع</th><th>پرداخت</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>{rows.map(r=>{const p=parties.find(x=>x.id===(purchase?r.supplier_id:r.customer_id));return <tr key={r.id}><td><b>{r.invoice_no||'—'}</b></td><td>{p?.name||'نقدی / نامشخص'}</td><td>{purchase?r.purchase_date:r.sale_date}</td><td>{money(r.total,r.currency)}</td><td>{money(r.paid,r.currency)}</td><td><span className={'status '+(r.status==='posted'?'active-status':'low-status')}>{r.status==='posted'?'ثبت‌شده':'پیش‌نویس'}</span></td><td><div className="head-actions"><button className="outline small" onClick={()=>openBill(r,false)}>نمایش</button><button className="outline small" onClick={()=>openBill(r,true)}>اصلاح</button><button className="outline small" onClick={()=>printRowBill(r)}><Printer size={14}/> چاپ</button>{r.status==='posted'&&<button className="danger small" onClick={()=>deleteBill(r)} disabled={busy}><Trash2 size={14}/> حذف</button>}</div></td></tr>})}</tbody></table>{!rows.length&&<Empty text={purchase?'خریداری ثبت نشده است.':'فروشی ثبت نشده است.'}/>}</div>{selected&&<Modal title={purchase?'جزئیات بیل خریداری':'جزئیات بیل فروش'} onClose={()=>setSelected(null)} wide><div className="form-grid three"><Field label="شماره بیل"><input value={invoiceNo} disabled={!editing} onChange={e=>setInvoiceNo(e.target.value)}/></Field><Field label="تاریخ"><input type="date" value={docDate} disabled={!editing} onChange={e=>setDocDate(e.target.value)}/></Field><Field label={purchase?'فروشنده':'مشتری'}><select value={partyId} disabled={!editing} onChange={e=>setPartyId(e.target.value)}><option value="">نقدی / بدون طرف حساب</option>{availableParties.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field><Field label="مبلغ پرداخت‌شده"><input type="number" min="0" step="0.01" value={paid} disabled={!editing} onChange={e=>setPaid(e.target.value)}/></Field>{!editing&&selected.transfer_number&&<Field label="شماره حواله"><input value={selected.transfer_number} readOnly/></Field>}</div><div className="lines-head"><h4>اقلام بیل</h4>{editing&&<button type="button" className="outline small" onClick={()=>setItems(current=>[...current,blankEditLine()])}><Plus size={15}/> افزودن جنس</button>}</div><div className="line-list">{!editing&&<div className="table-wrap"><table><thead><tr><th>اقلام</th><th>اسم جنس</th><th>کمپنی</th><th>تاریخ انقضا</th><th>مقدار</th><th>قیمت</th><th>تخفیف</th><th>مجموعه</th></tr></thead><tbody>{items.map((item,index)=>{const product=products.find(p=>p.id===item.product_id);return <tr key={index}><td>{index+1}</td><td>{productsName(item.product_id)}</td><td>{product?.manufacturer||'—'}</td><td>{item.expiry_date||'—'}</td><td>{item.quantity}</td><td>{money(item.unit_price,selected.currency)}</td><td>{money(item.discount||0,selected.currency)}</td><td>{money(Number(item.quantity)*Number(item.unit_price)-Number(item.discount||0),selected.currency)}</td></tr>})}</tbody></table></div>}{editing&&items.map((item,index)=><div className="line-row" key={index}><Field label="جنس"><select value={item.product_id} disabled={!editing} onChange={e=>updateItem(index,'product_id',e.target.value)}><option value="">انتخاب جنس</option>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field><Field label="تعداد"><input type="number" min="0.001" step="0.001" value={item.quantity} disabled={!editing} onChange={e=>updateItem(index,'quantity',e.target.value)}/></Field><Field label="قیمت واحد"><input type="number" min="0" step="0.01" value={item.unit_price} disabled={!editing} onChange={e=>updateItem(index,'unit_price',e.target.value)}/></Field><Field label="تخفیف"><input type="number" min="0" step="0.01" value={item.discount} disabled={!editing} onChange={e=>updateItem(index,'discount',e.target.value)}/></Field>{purchase&&<><Field label="شماره بچ"><input value={item.batch_number} disabled={!editing} onChange={e=>updateItem(index,'batch_number',e.target.value)}/></Field><Field label="تاریخ انقضا"><input type="date" value={item.expiry_date} disabled={!editing} onChange={e=>updateItem(index,'expiry_date',e.target.value)}/></Field></>}{editing&&<button type="button" className="remove-line icon-btn" onClick={()=>setItems(current=>current.length>1?current.filter((_,i)=>i!==index):[blankEditLine()])}><X size={17}/></button>}</div>)}</div><div className="transaction-total invoice-summary"><span>مجموع بل جدید</span><strong>{money(total,selected.currency)}</strong><span>باقی‌داری قبلی</span><strong>{money(selected.previous_balance||0,selected.currency)}</strong><span>مجموع قابل پرداخت</span><strong>{money(total+Number(selected.previous_balance||0),selected.currency)}</strong><span>مجموع تخفیف</span><strong>{money(totalDiscount,selected.currency)}</strong><span>رسید</span><strong>{money(paid,selected.currency)}</strong><span>مبلغ باقی‌مانده</span><strong>{money(Math.max(0,total+Number(selected.previous_balance||0)-Number(paid||0)),selected.currency)}</strong></div>{error&&<div className="alert error">{error}</div>}{busy&&<p>در حال بارگذاری / ذخیره...</p>}<div className="form-actions"><button className="outline" onClick={()=>setSelected(null)}>بستن</button><button className="outline" onClick={printBill}><Printer size={15}/> چاپ</button>{!editing&&<button className="outline" onClick={downloadBillPdf} disabled={busy||!items.length}><FileDown size={15}/> PDF</button>}{!editing&&<button className="outline" onClick={sendBillWhatsApp} disabled={busy||!items.length}><MessageCircle size={15}/> واتساپ</button>}{!editing&&selected.status==='posted'&&<button className="outline" onClick={()=>setEditing(true)}>اصلاح بیل</button>}{editing&&<><button className="outline" disabled={busy} onClick={()=>openBill(selected,false)}>لغو اصلاح</button><button className="primary" disabled={busy} onClick={saveBill}>ذخیره اصلاحات</button></>}</div></Modal>}</div>
}