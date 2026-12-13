import {extractPdf} from '../utils/invoiceHints';
import {useState} from 'react';
import api from '../api/axios';
import {useAccess} from '../context/AccessContext';
import {formatCurrency} from '../utils/helpers';

const path='/erp/accounts/recorded-invoices';
const field='mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2';
const button='rounded-lg bg-teal-800 px-4 py-2 font-medium text-white disabled:opacity-50';
function fileData(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=reject;
    reader.readAsDataURL(file);
  });
}
function Input({name,label,type='text',...props}){
  return <label>{label}<input required className={field} name={name} type={type} {...props}/></label>;
}
export default function SalesRegister({clients,onSave}){
  const {can}=useAccess();
  const [rows,setRows]=useState(null);
  const [hints,setHints]=useState([]);
  async function inspect(event){
    const file=event.target.files[0];
    setHints([]);setMessage('');
    if(!file)return;
    if(file.size>2097152){event.target.value='';setMessage('Choose a file up to 2 MiB.');return;}
    if(file.type!=='application/pdf'){setMessage('Enter the details from the image manually.');return;}
    setBusy(true);setMessage('Reading PDF text locally…');
    try{
      const fields=await extractPdf(file);
      setHints(fields);setMessage(fields.length?'Check each suggestion against the original.':'No labelled fields detected. Enter details manually.');
    }catch{setMessage('Unable to read this PDF. Enter the details manually.');}
    finally{setBusy(false);}
  }
  const [mode,setMode]=useState('GST');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  async function run(action){
    if(busy)return;
    setBusy(true);setMessage('');
    try{await action();}
    catch(e){
      const detail=e.response?.data?.detail;
      setMessage(typeof detail==='string'?detail:detail?.[0]?.msg||'Unable to confirm. Refresh the register before retrying.');
    }finally{setBusy(false);}
  }
  function replace(row){setRows(old=>[row,...old.filter(r=>r.id!==row.id)]);}
  function submit(e,row){
    e.preventDefault();
    const form=e.currentTarget;
    const data=Object.fromEntries(new FormData(form));
    run(async()=>{
      if(row){
        replace((await api.patch(path+'/'+row.id+'/receipts',data)).data);
        form.reset(); setMessage('Payment recorded.'); onSave(); return;
      }
      if(mode==='Upload'){
        if(data.original.size>2097152){setMessage('Maximum upload size is 2 MiB.');return;}
        data.original=await fileData(data.original);
      }
      data.billing_month=data.issue_date.slice(0,7);
      if(data.treatment!=='GST')data.tax_rate=0;
      const result=await api.post(path,data);
      replace(result.data);form.reset();setHints([]);setMessage('Invoice recorded in operational accounts.');onSave();
    });
  }
  async function download(row){
    const {data}=await api.get(path+'/'+row.id+'/original',{responseType:'blob'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(data);
    a.download='invoice-'+row.id+'.'+({'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg'}[row.mime]);
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  const [uploadedGST,setUploadedGST]=useState(true);
  const gst=mode==='GST'||(mode==='Upload'&&uploadedGST);
  return <section className="rounded-xl border bg-white p-5 text-sm">
    <button className="font-semibold text-teal-800" disabled={busy} onClick={()=>run(async()=>setRows((await api.get(path)).data))}>
      {rows?'Refresh recorded sales':'Record invoice or payment'}</button>
    {message&&<p className="my-3 font-medium" role="status">{message}</p>}
    {rows&&<>
      {can('finance.create')&&clients.length>0&&<>
        <div className="my-4 flex flex-wrap gap-2">{['GST','Without GST','Upload'].map(m=><button disabled={busy} key={m} className={m===mode?button:'rounded-lg border px-4 py-2'} onClick={()=>{setMode(m);setHints([]);setMessage('');}}>{m}</button>)}</div>
        <form key={mode} onSubmit={e=>submit(e,null)}>
          <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {mode==='Upload'&&<><Input label="Original PDF, JPEG or PNG (2 MiB)" name="original" onChange={inspect} type="file" accept="application/pdf,image/png,image/jpeg"/>
              <label>Supplier tax<select className={field} value={gst?'GST':'None'} onChange={e=>setUploadedGST(e.target.value==='GST')}><option>GST</option><option>None</option></select></label></>}
            {mode==='Upload'&&hints.length>0&&<div className="col-span-full rounded-lg bg-slate-50 p-4">
              <h4 className="font-semibold">PDF suggestions · first three pages</h4>
              <dl className="mt-2 grid gap-3 sm:grid-cols-3">{hints.map(([key,value])=><div key={key+value}><dt className="text-xs text-slate-500">{key}</dt><dd className="break-words">{value}</dd></div>)}</dl>
            </div>}
            <label>Client<select className={field} required name="client_id"><option value="">Select client</option>{clients.filter(c=>c.is_active!==false).map(c=><option key={c.id} value={c.id}>{c.company_name} {c.gstin}</option>)}</select></label>
            <Input name="invoice_number" label="Invoice number"/>
            <Input name="issue_date" label="Issue date" type="date"/>
            <Input name="due_date" label="Payment due" type="date"/>
            <Input name="subtotal" label="Supply value (₹)" type="number" min=".01" step=".01"/>
            {gst?<><input type="hidden" name="treatment" value="GST"/>
              <label>Tax split<select name="tax_mode" className={field}><option value="INTRA">CGST + SGST</option><option value="INTER">IGST</option></select></label>
              <Input name="tax_rate" label="Combined GST (%)" type="number" min=".01" step=".01" max="99.99"/></>:
              <><label>Tax treatment<select required className={field} name="treatment"><option value="">Select treatment</option>{['EXEMPT','NIL_RATED','NON_GST','REVERSE_CHARGE','OTHER'].map(t=><option key={t} value={t}>{t.replaceAll('_',' ')}</option>)}</select></label>
              <Input name="reason" label="Legal basis for no supplier GST"/></>}
            <Input name="confirmed_total" label="Verify invoice total (₹)" type="number" step=".01" min=".01"/>
            <label className="col-span-full"><input type="checkbox" required/> I verified the client, tax treatment and issued invoice. This records a sale without posting to the MD books.</label>
            <button className={button}>Record issued invoice</button>
          </fieldset>
        </form>
      </>}
      <h3 className="mt-6 font-semibold">Manually recorded invoices</h3>
      {!rows.length&&<p className="mt-2">No sales recorded here yet.</p>}
      {rows.map(r=><details key={r.id} className="mt-3 border-t pt-3">
        <summary className="cursor-pointer">{r.company_name} · {r.invoice_number} · {formatCurrency(r.balance)} outstanding · Due {r.due_date}</summary>
        <p className="my-2">{r.issue_date} · {r.treatment} {r.reason} · CGST {formatCurrency(r.cgst)} · SGST {formatCurrency(r.sgst)} · IGST {formatCurrency(r.igst)} · Total {formatCurrency(r.total_amount)}</p>
        {r.mime&&<button disabled={busy} className="underline" onClick={()=>run(()=>download(r))}>Download original</button>}
        {Number(r.balance)>0&&can('finance.edit')&&<form onSubmit={e=>submit(e,r)}><fieldset disabled={busy} className="mt-3 flex flex-wrap items-end gap-3">
          <Input label="Received (₹)" name="amount" type="number" step=".01" min=".01" max={r.balance}/>
          <Input label="Payment date" type="date" name="paid_on"/><Input label="Receipt reference" name="reference"/>
          <button className={button}>Record payment</button>
        </fieldset></form>}
      </details>)}
    </>}
  </section>;
}
