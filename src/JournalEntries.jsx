import { useEffect, useMemo, useState } from 'react'
import { Plus, Trash2, RefreshCw, FileText, Save, Search } from 'lucide-react'
import { supabase } from './supabase'

const today = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` }
const blankLine = () => ({ account_id:'', description:'', debit:'', credit:'' })
const fmt = n => new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n||0))

export default function JournalEntries({orgId,branchId}) {
  const [accounts,setAccounts]=useState([])
  const [entries,setEntries]=useState([])
  const [date,setDate]=useState(today())
  const [description,setDescription]=useState('')
  const [currency,setCurrency]=useState('AFN')
  const [rate,setRate]=useState('1')
  const [lines,setLines]=useState([blankLine(),blankLine()])
  const [search,setSearch]=useState('')
  const [loading,setLoading]=useState(true)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')

  async function load(){
    if(!orgId)return
    setLoading(true);setError('')
    const [a,e]=await Promise.all([
      supabase.from('chart_of_accounts').select('id,code,name,account_type').eq('org_id',orgId).eq('is_active',true).order('code'),
      supabase.from('journal_entries').select('id,voucher_no,voucher_date,description,currency,status,created_at,journal_entry_lines(debit,credit)').eq('org_id',orgId).order('voucher_date',{ascending:false}).limit(100)
    ])
    if(a.error)setError(a.error.message)
    else setAccounts(a.data||[])
    if(e.error)setError(e.error.message)
    else setEntries(e.data||[])
    setLoading(false)
  }
  useEffect(()=>{load()},[orgId])
  const debit=useMemo(()=>lines.reduce((s,x)=>s+Number(x.debit||0),0),[lines])
  const credit=useMemo(()=>lines.reduce((s,x)=>s+Number(x.credit||0),0),[lines])
  const filtered=entries.filter(e=>(e.voucher_no+' '+e.description).toLowerCase().includes(search.toLowerCase()))
  function changeLine(i,key,value){setLines(old=>old.map((x,j)=>j===i?{...x,[key]:value,...(key==='debit'&&value?{credit:''}:{}),...(key==='credit'&&value?{debit:''}:{})}:x))}
  async function save(){
    setError('');setNotice('')
    if(!orgId){setError('سازمان انتخاب نشده است.');return}
    if(!description.trim()){setError('شرح سند را وارد کنید.');return}
    if(lines.some(x=>!x.account_id)){setError('برای تمام اقلام سند، حساب انتخاب کنید.');return}
    if(lines.some(x=>Number(x.debit||0)<0||Number(x.credit||0)<0||(!Number(x.debit||0)&&!Number(x.credit||0)))){setError('مبلغ قرضدار یا طلبکار هر قلم را درست وارد کنید.');return}
    if(debit<=0||Math.abs(debit-credit)>0.001){setError('جمع قرضدار و طلبکار باید مساوی باشد.');return}
    setSaving(true)
    const {data,error}=await supabase.rpc('create_draft_journal_entry',{
      p_org_id:orgId,p_branch_id:branchId||null,p_voucher_no:null,p_voucher_date:date,
      p_description:description.trim(),p_currency:currency,p_exchange_rate:Number(rate),
      p_lines:lines.map(x=>({account_id:x.account_id,description:x.description||null,debit:Number(x.debit||0),credit:Number(x.credit||0)}))
    })
    if(error){setSaving(false);setError(error.message);return}
    const saved=await supabase.from('journal_entries').select('voucher_no').eq('id',data).single()
    setSaving(false)
    setNotice(saved.data?.voucher_no ? `سند ${saved.data.voucher_no} به‌صورت پیش‌نویس ذخیره شد.` : 'سند به‌صورت پیش‌نویس ذخیره شد.')
    setDescription('');setLines([blankLine(),blankLine()]);await load()
  }
  return <div className="stack">
    <section className="panel">
      <div className="panel-head"><div><h3><FileText size={18} style={{verticalAlign:'middle',marginLeft:7}}/> اسناد حسابداری</h3><p>ثبت سند جدید با رعایت توازن قرضدار و طلبکار</p></div><button className="outline" onClick={load} disabled={loading}><RefreshCw size={15}/> تازه‌سازی</button></div>
      <div className="form-grid three">
        <label className="field"><span>شماره سند</span><input value="خودکار هنگام ذخیره" readOnly disabled/></label>
        <label className="field"><span>تاریخ سند</span><input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
        <label className="field"><span>واحد پول</span><select value={currency} onChange={e=>{setCurrency(e.target.value);setRate(e.target.value==='AFN'?'1':rate)}}><option value="AFN">افغانی</option><option value="USD">دالر</option></select></label>
        <label className="field"><span>نرخ تبادله</span><input type="number" min="0.000001" step="0.000001" value={rate} onChange={e=>setRate(e.target.value)}/></label>
        <label className="field" style={{gridColumn:'span 2'}}><span>شرح سند</span><input value={description} onChange={e=>setDescription(e.target.value)} placeholder="دلیل ثبت این سند را بنویسید"/></label>
      </div>
      <div className="lines-head"><h4>اقلام سند</h4><button className="outline small" type="button" onClick={()=>setLines(x=>[...x,blankLine()])}><Plus size={15}/> افزودن قلم</button></div>
      <div className="table-wrap"><table><thead><tr><th>شماره</th><th>حساب</th><th>شرح</th><th>قرضدار</th><th>طلبکار</th><th></th></tr></thead><tbody>
        {lines.map((x,i)=><tr key={i}><td>{i+1}</td><td style={{minWidth:190}}><select value={x.account_id} onChange={e=>changeLine(i,'account_id',e.target.value)}><option value="">انتخاب حساب</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}</select></td><td><input value={x.description} onChange={e=>changeLine(i,'description',e.target.value)} placeholder="شرح اختیاری"/></td><td><input type="number" min="0" step="0.01" value={x.debit} onChange={e=>changeLine(i,'debit',e.target.value)} placeholder="0.00"/></td><td><input type="number" min="0" step="0.01" value={x.credit} onChange={e=>changeLine(i,'credit',e.target.value)} placeholder="0.00"/></td><td><button className="icon-btn" type="button" title="حذف قلم" onClick={()=>setLines(old=>old.length>2?old.filter((_,j)=>j!==i):old.map((v,j)=>j===i?blankLine():v))}><Trash2 size={16}/></button></td></tr>)}
      </tbody></table></div>
      <div className="transaction-total invoice-summary"><span>جمع قرضدار</span><strong>{fmt(debit)} {currency}</strong><span>جمع طلبکار</span><strong>{fmt(credit)} {currency}</strong><span>تفاوت</span><strong>{fmt(Math.abs(debit-credit))} {currency}</strong></div>
      {error&&<div className="alert error">{error}</div>}{notice&&<div className="alert success">{notice}</div>}
      <div className="form-actions"><button className="primary" onClick={save} disabled={saving}>{saving?'در حال ذخیره...':<><Save size={16}/> ذخیره پیش‌نویس سند</>}</button></div>
      <p className="muted" style={{fontSize:12}}>شماره سند به‌صورت مسلسل و یکتا ساخته می‌شود. سند فعلاً پیش‌نویس است و در حساب‌های واقعی یا موجودی تغییر ایجاد نمی‌کند.</p>
    </section>
    <section className="panel">
      <div className="panel-head"><div><h3>فهرست اسناد حسابداری</h3><p>آخرین اسناد ثبت‌شده</p></div><div className="searchbox"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="جستجوی شماره یا شرح سند"/></div></div>
      <div className="table-wrap"><table><thead><tr><th>شماره سند</th><th>تاریخ</th><th>شرح</th><th>قرضدار</th><th>طلبکار</th><th>وضعیت</th></tr></thead><tbody>
      {filtered.map(e=>{const d=(e.journal_entry_lines||[]).reduce((s,x)=>s+Number(x.debit||0),0);const c=(e.journal_entry_lines||[]).reduce((s,x)=>s+Number(x.credit||0),0);return <tr key={e.id}><td><b>{e.voucher_no}</b></td><td>{e.voucher_date}</td><td>{e.description}</td><td>{fmt(d)} {e.currency}</td><td>{fmt(c)} {e.currency}</td><td><span className={'status '+(e.status==='posted'?'active-status':'low-status')}>{e.status==='posted'?'ثبت نهایی':'پیش‌نویس'}</span></td></tr>})}
      </tbody></table>{!loading&&!filtered.length&&<div className="empty">هنوز سند حسابداری ثبت نشده است.</div>}{loading&&<div className="empty">در حال بارگذاری...</div>}</div>
    </section>
  </div>
}
