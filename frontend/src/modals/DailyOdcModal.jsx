import { useEffect, useRef, useState } from 'react';
import Modal from '../components/Modal';
import { MasterField, apiError, buttonClass, inputClass } from '../components/MasterForms';
import api from '../api/axios';
import { formatCurrency, formatDate } from '../utils/helpers';

const today = () => new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
function nextDate(day) {
  const date = new Date((day || today()) + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate()+1);
  return date.toISOString().slice(0,10);
}
const amount = row => Number(row.headcount) * Math.round(Number(row.rate)*100);

export default function DailyOdcModal({ clients, branches, branch, onClose, onSave, onPrint }) {
  const [rates,setRates] = useState([]);
  const [rateId,setRateId] = useState('');
  const [lookupFailed,setLookupFailed] = useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    api.get('/erp/billing/direct-options',{signal:controller.signal})
      .then(({data})=>setRates(data.jobs||[]))
      .catch(()=>{if(!controller.signal.aborted) setLookupFailed(true);});
    return ()=>controller.abort();
  },[]);
  const [clientId,setClientId] = useState('');
  const [acting,setActing] = useState(branch);
  const [description,setDescription] = useState('');
  const [days,setDays] = useState(()=>[{day:today(),headcount:'',rate:''}]);
  const [gst,setGst] = useState('');
  const [error,setError] = useState('');
  const [saved,setSaved] = useState(null);
  const [busy,setBusy] = useState(false);
  const pending = useRef(false);
  const active = clients.filter(c=>c.is_active!==false && c.branch);
  const client = active.find(c=>c.id===Number(clientId));
  const available=rates.filter(r=>r.client_id===client?.id&&(!branch||branch===r.branch));
  const selected=available.find(r=>r.id===Number(rateId));
  function selectRate(value) {
    const rate=available.find(r=>r.id===Number(value));
    setRateId(value);
    setActing(branch||rate?.branch||client?.branch||'');
    if(rate?.scope&&!description) setDescription(rate.scope);
    setDays(rows=>rows.map((row,i)=>({...row,rate:rate?.rate??row.rate,
      day:i===0&&rows.length===1&&!row.headcount&&rate?.date?rate.date:row.day})));
  }
  const branchName = branches.find(b=>b.code===acting)?.name;
  const subtotal = days.reduce((n,row)=>n+amount(row),0);
  const tax = gst && gst!=='NONE' ? Math.round(subtotal*18/100) : 0;
  const duplicate = new Set(days.map(r=>r.day).filter(Boolean)).size < days.filter(r=>r.day).length;
  const update = (i,key,value) => setDays(rows=>rows.map((r,j)=>i===j?{...r,[key]:value}:r));
  function addDay() {
    const last=days.at(-1);
    setDays([...days,{day:nextDate(last.day),headcount:'',rate:last.rate}]);
  }
  async function save(event) {
    event.preventDefault();
    if (pending.current || saved || duplicate || !client || !branchName) return;
    pending.current=true;
    setBusy(true);
    setError('');
    try {
      const {data}=await api.post('/erp/billing/odc',{
        client_id:client.id,branch:acting,description,gst,
        ...(selected?{contract_id:selected.id,version:selected.version}:{}),
        days:days.map(r=>{
          const names=(r.names||'').split('\n').map(n=>n.trim()).filter(Boolean);
          return {day:r.day,rate:r.rate,headcount:Number(r.headcount),...(names.length?{names}:{})};
        })
      });
      const invoice={...data,client_name:client.company_name,branch_name:branchName};
      setSaved(invoice);
      onSave([invoice]);
    } catch(err) {
      setError(
        err.response?apiError(err):'Response lost. Check the invoice list before retrying.');
    } finally {pending.current=false;setBusy(false);}
  }
  return <Modal isOpen title="ODC invoice" maxWidth="max-w-3xl" onClose={()=>{if(!pending.current) onClose();}}
      subtitle="Enter the headcount and rate for each service date. No contract or names required.">
    {saved?<div className="space-y-4 text-sm">
      <p role="status">Draft {saved.invoice_number} saved · {saved.branch_name}</p>
      <p className="whitespace-pre-wrap">{saved.notes}</p>
      <p className="font-semibold">{formatCurrency(saved.total_amount)} · Due {formatDate(saved.due_date)}</p>
      <button className={buttonClass} onClick={()=>{onClose();onPrint(saved);}}>View / print invoice</button>
      <button className={buttonClass} onClick={onClose}>Done</button>
    </div>:<form onSubmit={save}><fieldset disabled={busy} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <MasterField label="Client" required value={clientId} onChange={v=>{
          if(clientId && !window.confirm('Change client and clear the current deployment details?')) return;
          setRateId('');setDays([{day:today(),headcount:'',rate:''}]);setDescription('');setGst('');
          setClientId(v);setActing(branch||active.find(c=>c.id===Number(v))?.branch||'');
        }} options={[{value:'',label:'Choose client'},...active.map(c=>({value:c.id,label:c.company_name}))]}/>
        <MasterField label="Acting branch" required value={acting} disabled={Boolean(branch||selected)} onChange={setActing}
          options={[{value:'',label:'Select branch'},...branches.filter(b=>b.is_active!==false).map(b=>({value:b.code,label:b.name}))]}/>
      </div>
      {lookupFailed&&<p role="alert">Saved rates unavailable. You can still enter a rate directly.</p>}
      {client&&available.length>0&&<MasterField label="ODC rate" value={rateId} onChange={selectRate}
        options={[{value:'',label:'Enter daily rates directly'},...available.map(r=>({value:r.id,label:[r.reference,r.branch,r.rate?formatCurrency(r.rate)+' per person':'Rate at billing',r.scope].filter(Boolean).join(' · ')}))]}/>}
      {selected&&<p className="text-xs text-slate-600">{selected.quantity?'Planned count '+selected.quantity+'. ':''}Enter actual numbers below. Each contract date can be invoiced once.</p>}
      <MasterField label="Event or work description (optional)" maxLength={500} value={description} onChange={setDescription}/>
      {days.map((row,i)=><div key={i} className="grid grid-cols-2 items-end gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-5">
        <label className="text-xs">Date {i+1}<input className={inputClass} required type="date" value={row.day} onChange={e=>update(i,'day',e.target.value)}/></label>
        <label className="text-xs">Headcount {i+1}<input className={inputClass} required type="number" min="1" max="10000" value={row.headcount} onChange={e=>update(i,'headcount',e.target.value)}/></label>
        <label className="text-xs">Rate per person (₹)<input className={inputClass} required type="number" min="0.01" max="99999999" step="0.01" readOnly={Boolean(selected?.rate)} value={row.rate} onChange={e=>update(i,'rate',e.target.value)}/></label>
        <strong className="py-2 text-sm tabular-nums">{formatCurrency(amount(row)/100)}</strong>
        {days.length>1&&<button type="button" className={buttonClass} aria-label={'Remove day '+(i+1)} onClick={()=>setDays(days.filter((_,j)=>i!==j))}>Remove</button>}
        <details className="col-span-full text-xs text-teal-900">
          <summary className="cursor-pointer">Names for day {i+1} (optional) · {(row.names||'').split('\n').filter(n=>n.trim()).length} entered</summary>
          <textarea aria-label={'Names for day '+(i+1)} className={inputClass} rows={4} value={row.names||''}
            placeholder="One name per line. Names appear only on the deployment summary." onChange={e=>update(i,'names',e.target.value)}/>
        </details>
      </div>)}
      {duplicate&&<p role="alert" className="text-sm text-rose-700">Use one headcount per service date.</p>}
      <button type="button" className={buttonClass} disabled={days.length>=366} onClick={addDay}>+ Add day</button>
      <MasterField label="GST treatment" required value={gst} onChange={setGst} options={[
        {value:'',label:'Choose treatment'},{value:'NONE',label:'No GST'},{value:'INTRA',label:'18% CGST + SGST combined'},{value:'INTER',label:'18% IGST'}]}/>
      {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-teal-50 p-4 text-sm">
        <div><p>{days.reduce((n,r)=>n+Number(r.headcount),0)} person-days · {formatCurrency(subtotal/100)} before GST</p>
        {gst&&<strong>Total {formatCurrency((subtotal+tax)/100)}</strong>}</div>
        <button className="rounded-lg bg-teal-700 px-4 py-2 text-white disabled:opacity-50" disabled={busy||duplicate||!branchName||!client}>{busy?'Saving…':'Save invoice draft'}</button>
      </div>
    </fieldset></form>}
  </Modal>;
}
