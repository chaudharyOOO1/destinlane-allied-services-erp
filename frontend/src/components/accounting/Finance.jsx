import {useEffect,useState} from 'react';
import api from '../../api/axios';
import {money,accountingError} from './format';

const field='mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5';
const primary='rounded-lg bg-teal-700 px-4 py-2.5 font-semibold text-white disabled:opacity-40';
const panel='rounded-2xl border border-slate-200 bg-white p-5 text-sm space-y-4';
const base='/erp/md-accounting';
const paise=value=>Math.round(Number(value||0)*100);

export function Snapshot({report}){
 const balance=code=>{
  const row=report.trial_balance?.find(a=>a.code===code);
  return Number(row?.debit_balance||0)-Number(row?.credit_balance||0);
 };
 return <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
  {[
   ['Bank & cash',report.bank_cash_total,report.bank_balances?.map(a=>a.name+' '+money(a.amount)).join(' · ')],
   ['Booked receivables',balance('1100'),'Customer TDS credit '+money(balance('1300'))],
   ['Supplier dues',-balance('2000'),'Director reimbursements '+money(-balance('2510'))],
   ['Net profit',report.profit_and_loss?.net_profit,report.from_date+' – '+report.as_of]
  ].map(([label,value,detail],i)=><div key={label} className={'rounded-2xl border p-4 '+(i?'bg-white border-slate-200':'bg-teal-900 text-white border-teal-900')}>
   <p className="text-sm font-medium">{label}</p><p className="my-2 text-2xl font-bold tabular-nums">{money(value)}</p>
   <p className={'text-xs '+(i?'text-slate-500':'text-teal-100')}>{detail}</p>
  </div>)}
 </section>;
}

const balances={bank:'Axis Bank · 1010',cash:'Cash in hand',debtors:'Opening client dues',capital:'Paid-up share capital',
 personal:'Unreimbursed director expenses',creditors:'Supplier dues',retained:'Prior earnings (negative for losses)'};
export function Opening({setup,today,submit,busy}){
 const [form,set]=useState({incorporation:'',start:'',reason:'',...Object.fromEntries(Object.keys(balances).map(key=>[key,'']))});
 const [review,show]=useState(false);
 const difference=Object.keys(balances).reduce((sum,key)=>sum+(['bank','cash','debtors'].includes(key)?1:-1)*paise(form[key]),0);
 const bind=key=>({className:field,value:form[key],onChange:e=>set({...form,[key]:e.target.value})});
 return <form className={panel} onSubmit={e=>{
   e.preventDefault();
   if(!review)return show(true);
   submit('/opening/post',{...form,version:setup.version},'Opening balances confirmed.');
 }}>
  <h2 className="text-lg font-semibold">{review?'Review opening balances':'Set up your books'} · April to March</h2>
  <p>Use reconciled balances immediately before your first day. Enter 0 for genuine zero balances. Exclude invoices and expenses you will post individually. Use Advanced Accounting for other accounts or existing entries.</p>
  <fieldset disabled={review||busy} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
   <label>Incorporation date<input type="date" required max={today} {...bind('incorporation')}/></label>
   <label>First day of books<input type="date" required min={form.incorporation} max={today} {...bind('start')}/></label>
   {Object.entries(balances).map(([key,label])=><label key={key}>{label} (₹)<input type="number" required step=".01" min={key==='retained'?undefined:0} {...bind(key)}/></label>)}
   <label className="col-span-full">Source of balances or reason for zero opening<input required minLength={10} maxLength={900} {...bind('reason')}/></label>
  </fieldset>
  <p className={difference?'text-amber-800':'text-teal-800'}>Difference {money(difference/100)}. Check your source records if this is nonzero.</p>
  {review&&<button type="button" className="mr-4" onClick={()=>show(false)}>Edit balances</button>}
  <button disabled={busy||difference!==0} className={primary}>{review?'Confirm and post opening':'Review balances'}</button>
 </form>;
}

export function Invoices({banks,today,submit,busy,revision,ready}){
 const [rows,set]=useState(null),[error,fail]=useState(''),[branch,filter]=useState('');
 const [selected,choose]=useState(null);
 useEffect(()=>{
  let active=true;
  api.get(base+'/receivables').then(({data})=>{if(active)set(data);}).catch(e=>{if(active)fail(accountingError(e));});
  return ()=>{active=false;};
 },[revision]);
 if(error)return <p role="alert">{error}</p>;
 if(!rows)return <p>Loading issued invoices…</p>;
 const visible=rows.filter(r=>!branch||r.billing_branch===branch);
 return <section className={panel}>
  <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Issued invoices · {visible.length}</h2>
   <label>Acting branch<select className={field} value={branch} onChange={e=>{filter(e.target.value);choose(null);}}><option value="">All branches</option>
   {[...new Set(rows.map(r=>r.billing_branch).filter(Boolean))].map(b=><option key={b}>{b}</option>)}</select></label>
  </div>
  <p>Post each sale once. Skip invoices included in opening balances or already recorded manually. Use Bank Review to match an existing receipt.</p>
  {!visible.length&&<p>No issued invoices awaiting collection.</p>}
  {visible.map(row=><div className="border-t pt-4" key={row.id}>
   <div className="flex flex-wrap items-center justify-between gap-3">
    <div><strong>{row.company_name} · {row.billing_branch}</strong><p className="break-all text-xs text-slate-500">{row.invoice_number} · Due {row.due_date}</p></div>
    {!row.booked&&row.clearance_status==='PARTIAL'?<span>Review prior receipts in Advanced Accounting</span>:<>
     <strong>{money(row.balance)}</strong>
     <button className={primary} disabled={!ready||busy} onClick={()=>choose(row.id===selected?null:row.id)}>{row.id===selected?'Close':row.booked?'Record receipt':'Review sale'}</button>
    </>}
   </div>
   {selected===row.id&&<Allocation {...{row,banks,today,submit,busy}}/>}
  </div>)}
 </section>;
}

function TdsCalculator({apply}){
 const [baseAmount,amount]=useState(''),[rate,change]=useState('');
 const valid=Number(baseAmount)>0&&Number(baseAmount)<1e12&&Number(rate)>0&&Number(rate)<=100;
 const estimate=valid?Number((BigInt(paise(baseAmount))*BigInt(paise(rate))+5000n)/10000n)/100:0;
 return <details className="rounded-lg border p-3">
  <summary className="cursor-pointer font-semibold text-teal-800">Calculate TDS from a verified rate</summary>
  <div className="mt-3 grid gap-3 sm:grid-cols-3">
   <label>Applicable base (₹)<input className={field} type="number" step=".01" min="0" value={baseAmount} onChange={e=>amount(e.target.value)}/></label>
   <label>Applicable rate (%)<input className={field} type="number" min="0" max="100" step=".01" value={rate} onChange={e=>change(e.target.value)}/></label>
   <div className="self-end py-2">Estimate {money(estimate)} {apply&&<button type="button" disabled={!valid} className="text-teal-800 underline" onClick={()=>apply(estimate.toFixed(2))}>Use estimate</button>}</div>
  </div>
  <p className="mt-2">Verify the section, threshold, rate and actual deduction before posting.</p>
 </details>;
}

function Allocation({row,banks,today,submit,busy}){
 const [form,set]=useState({day:today,bank_id:'',received:'',tds:'0',reference:''});
 const bind=key=>({required:true,className:field,value:form[key],onChange:e=>set({...form,[key]:e.target.value})});
 const remaining=paise(row.balance)-paise(form.received)-paise(form.tds);
 const record=()=>submit('/receivables/'+row.id+'/post',{updated_at:row.updated_at,...(row.booked?{...form,action:'receipt'}:{action:'sale'})},row.booked?'Receipt posted and billing updated.':'Revenue posted. You can now record a receipt.');
 return <form className="mt-4 space-y-4 rounded-xl bg-slate-50 p-4" onSubmit={e=>{e.preventDefault();record();}}>
  {row.booked?<><fieldset className="grid gap-3 sm:grid-cols-3" disabled={busy}>
   <label>Date received<input type="date" min={row.issue_date} max={today} {...bind('day')}/></label>
   <label>Received into<select {...bind('bank_id')}><option value="">Choose account</option>{banks.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
   <label>Transaction reference<input maxLength={150} {...bind('reference')}/></label>
   <label>Actual receipt (₹)<input type="number" min=".01" step=".01" {...bind('received')}/></label>
   <label>Verified customer TDS (₹)<input type="number" min="0" step=".01" {...bind('tds')}/></label>
  </fieldset><TdsCalculator apply={tds=>set({...form,tds})}/><p>Remaining after receipt and TDS <strong>{money(remaining/100)}</strong></p></>:
  <p>{row.issue_date} · Revenue {money(row.subtotal)} · CGST {money(row.cgst)} · SGST {money(row.sgst)} · IGST {money(row.igst)} · Client owes {money(row.total_amount)}</p>}
  <button className={primary} disabled={busy||remaining<0}>{row.booked?'Confirm and post receipt':'Confirm and post sale'}</button>
 </form>;
}

export function Taxes({today}){
 const [month,pick]=useState(today.slice(0,7)),[totals,set]=useState(null),[error,fail]=useState('');
 useEffect(()=>{
  let active=true;
  if(month)api.get(base+'/tax-review',{params:{month:month+'-01'}}).then(({data})=>{if(active)set(data);}).catch(e=>{if(active)fail(accountingError(e));});
  return ()=>{active=false;};
 },[month]);
 return <section className={panel}>
  <h2 className="text-lg font-semibold">Monthly GST & TDS review</h2>
  <label>Review month<input type="month" className={field} value={month} max={today.slice(0,7)} onChange={e=>{set(null);fail('');pick(e.target.value);}}/></label>
  <p>Net movements in posted tax accounts, including adjustments and payments. These figures alone cannot establish filing amounts or eligible input credit.</p>
  {error&&<p role="alert">{error}</p>}
  {totals&&<div className="grid gap-4 md:grid-cols-3">
   {[['Output GST','2101','2102','2103'],['Input GST','1201','1202','1203'],['TDS','1300','2200']].map(([label,...codes])=>
    <div key={label} className="rounded-xl bg-slate-50 p-4"><strong>{label}</strong>{codes.map((c,i)=>
     <div className="mt-2 flex justify-between gap-2" key={c}><span>{(label==='TDS'?['Receivable','Payable']:['CGST','SGST','IGST'])[i]}</span><span>{money(totals[c])}</span></div>)}</div>)}
  </div>}
  <TdsCalculator/>
  <p>Check sales against GSTR-1, purchases against GSTR-2B and adjustments before preparing GSTR-3B. Verify customer deductions against Form 26AS. Filing remains external.</p>
 </section>;
}
