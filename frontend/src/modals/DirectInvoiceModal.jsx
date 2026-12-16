import { useEffect, useRef, useState } from 'react';
import Modal from '../components/Modal';
import { MasterField, apiError, buttonClass } from '../components/MasterForms';
import api from '../api/axios';
import { formatCurrency, formatDate } from '../utils/helpers';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const options = (label, list) => [{ value: '', label }, ...list];

export default function DirectInvoiceModal({ mode, clients, branch, branchNames, onClose, onSave, onPrint }) {
  const odc = mode === 'ODC';
  const [lookup, setLookup] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [form, setForm] = useState(() => ({
    client:'', job:'', site:'', reference:'', day:today(), quantity:'1', rate:'',
    description:'', gst:'', includeNames:false
  }));
  useEffect(() => {
    const controller = new AbortController();
    api.get('/erp/billing/direct-options', {signal:controller.signal})
      .then(({data})=>setLookup(data))
      .catch(()=>{ if (!controller.signal.aborted) setError('Could not load jobs and sites. Close and reopen to retry.'); });
    return () => controller.abort();
  }, []);
  const change = patch => setForm(f=>({...f,...patch}));
  const activeClients = clients.filter(c=>c.is_active!==false);
  const jobs = (lookup?.jobs||[]).filter(j=>(!branch||j.branch===branch)&&activeClients.some(c=>c.id===j.client_id));
  const job = jobs.find(j=>j.id===Number(form.job));
  const client = activeClients.find(c=>c.id===(job?.client_id||Number(form.client)));
  const sites = (lookup?.sites||[]).filter(s=>s.client_id===client?.id&&(!branch||(s.branch||client?.branch)===branch));
  const site = sites.find(s=>s.id===Number(form.site));
  const acting = job?.branch||site?.branch||client?.branch;
  const mismatch = branch && acting && branch!==acting;
  const qty = job?.quantity??Number(form.quantity);
  const rate = job?.rate??form.rate;
  const subtotal = Math.round(Number(rate)*100)*qty;
  const days = site ? null : job?.credit_terms_days??client?.credit_terms_days;
  const onSubmit = async event => {
    event.preventDefault();
    if (pending.current || saved || mismatch || !acting) return;
    pending.current=true;
    setBusy(true);
    setError('');
    const request = { client_id:client.id, branch:acting, gst:form.gst, rate,
      ...(odc
        ? {odc_id:job.id,version:job.version,include_names:form.includeNames}
        : {site_id:site?.id||null,invoice_number:form.reference.trim(),description:form.description.trim(),
          quantity:qty,service_date:form.day}) };
    try {
      const {data}=await api.post('/erp/billing/direct',request);
      const invoice={...data,client_name:client.company_name,branch_name:branchNames.get(acting)||acting};
      setSaved(invoice);
      onSave([invoice]);
    } catch (err) {
      setError(err.response ? apiError(err) : 'Response lost. Check the invoice list before retrying with the same reference.');
    } finally {
      setBusy(false);
      pending.current=false;
    }
  };
  return <Modal isOpen onClose={()=>{if (!pending.current) onClose();}} title={odc?'ODC invoice':'Manual invoice'}
      subtitle="Prepare a draft without employee registration or attendance.">
    {saved ? <div className="space-y-4 text-sm">
      <p role="status">Draft {saved.invoice_number} saved · {saved.branch_name}</p>
      <p className="text-lg font-semibold">{formatCurrency(saved.total_amount)} · Due {formatDate(saved.due_date)}</p>
      <button className={buttonClass} onClick={()=>{onClose();onPrint(saved);}}>View / print invoice</button>
      <button className={buttonClass} onClick={onClose}>Done</button>
    </div> : <form onSubmit={onSubmit} className="space-y-4">
      {error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {!lookup&&!error&&<p>Loading billing details…</p>}
      {lookup&&odc&&!jobs.length?<p className="text-sm">No unbilled active ODC jobs for this branch. In Contracts &amp; Rates, choose ODC under Scope of work type and save the job as Active.</p>:
      lookup&&<fieldset disabled={busy} className="space-y-4">
        {odc?<MasterField label="ODC job" required value={form.job} onChange={v=>change({job:v,rate:'',includeNames:false,gst:''})}
          options={options('Choose an unbilled job',jobs.map(j=>({value:j.id,label:[activeClients.find(c=>c.id===j.client_id)?.company_name,j.reference,j.date,j.branch].join(' · ')})))}/>:
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <MasterField label="Client" required value={form.client} onChange={v=>change({client:v,site:'',gst:''})}
              options={options('Select client',activeClients.map(c=>({value:c.id,label:c.company_name})))}/>
            <MasterField label="Service site" value={form.site} onChange={v=>change({site:v})}
              options={options('Use client branch',sites.map(s=>({value:s.id,label:s.name})))}/>
            <MasterField label="Invoice reference" required maxLength={100} value={form.reference} onChange={v=>change({reference:v})}/>
            <MasterField label="Service date" type="date" required value={form.day} onChange={v=>change({day:v})}/>
          </div>
          <MasterField label="Work description" type="textarea" required maxLength={2000} value={form.description} onChange={v=>change({description:v})}/>
        </>}
        {client&&<p className="text-sm text-slate-700">Acting branch · {branchNames.get(acting)||acting||'Assign a branch first'} {days!=null?' · '+days+' days credit':' · Server due date applies'}</p>}
        {mismatch&&<p role="alert">Select a site in the selected branch or change the branch filter.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <MasterField label={odc?'People':'Quantity'} type="number" min="1" max="10000" required disabled={odc} value={odc?job?.quantity:form.quantity} onChange={v=>change({quantity:v})}/>
          <MasterField label={odc?'Rate per person (₹)':'Unit rate (₹)'} type="number" required min="0.01" step="0.01" disabled={job?.rate!=null} value={rate} onChange={v=>change({rate:v})}/>
          <MasterField label="GST treatment" required value={form.gst} onChange={v=>change({gst:v})}
            options={options('Choose treatment',[{value:'NONE',label:'No GST'},{value:'INTRA',label:'18% CGST + SGST combined'},{value:'INTER',label:'18% IGST'}])}/>
        </div>
        {odc&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.includeNames} onChange={e=>change({includeNames:e.target.checked})}/>Include personnel names on the client invoice</label>}
        <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
          <span className="text-sm">{form.gst?'Total':'Before GST'} · <strong>{formatCurrency((subtotal+(['INTRA','INTER'].includes(form.gst)?Math.round(subtotal*18/100):0))/100)}</strong></span>
          <button disabled={busy||!acting||Boolean(mismatch)} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy?'Saving…':'Save invoice draft'}</button>
        </div>
      </fieldset>}
    </form>}
  </Modal>;
}
