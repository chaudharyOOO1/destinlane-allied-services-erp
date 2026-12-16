import { useRef, useState } from 'react';
import Modal from '../components/Modal';
import { useCompany } from '../context/CompanyContext';
import { formatCurrency, formatDate } from '../utils/helpers';
import api from '../api/axios';

export default function InvoiceMail({invoice, client, onClose, onSaved}) {
  const {company}=useCompany();
  const history=invoice.mail_history || [];
  const reminder=history.length>0;
  const ref=invoice.invoice_number;
  const period=invoice.service_start ? ' for services on '+formatDate(invoice.service_start)+
    (invoice.service_end && invoice.service_end!==invoice.service_start?' to '+formatDate(invoice.service_end):'') : '';
  const due=invoice.due_date?' Payment due date: '+formatDate(invoice.due_date)+'.':'';
  const [recipient,to]=useState(history.at(-1)?.recipient || client?.profile?.accounts_email || client?.contact_email || '');
  const [subject,setSubject]=useState((reminder?'Payment reminder for invoice ':'Invoice ')+ref+' | '+company.display_name);
  const [body,setBody]=useState([
    'Dear '+invoice.client_name+' team,',
    (reminder?'A friendly reminder about invoice ':'Please find attached invoice ')+ref+period+'. Invoice total: '+formatCurrency(invoice.total_amount)+'.'+due,
    reminder?'Could you please confirm when we can expect the outstanding balance? If you have already paid, please share the transaction reference so we can update our records.':'Please confirm receipt and let us know if you need any further details.',
    'Thank you,\n'+(company.legal_name||company.display_name)
  ].join('\n\n'));
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const valid=/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(recipient);
  async function confirm(){
    if(lock.current || !valid)return;
    lock.current=true;
    setBusy(true);
    try {
      const {data}=await api.patch('/erp/billing/invoices/'+invoice.id+'/confirm-mail',{
        updated_at:invoice.updated_at,kind:reminder?'reminder':'invoice',recipient
      });
      onSaved({...invoice,updated_at:data.updated_at,mail_history:[...history,data.event]});
    }catch{
      setError('Could not verify the record. Refresh and check send history before retrying. You do not need to email again.');
      lock.current=false;
      setBusy(false);
    }
  }
  const field='block w-full rounded-lg border border-slate-300 p-2 mt-1';
  return <Modal isOpen title={reminder?'Send reminder':'Send to customer'} onClose={()=>{if(!lock.current)onClose();}}>
    <div className="grid gap-3 text-sm text-slate-700">
      <label>To<input required type="email" maxLength={254} className={field} value={recipient} onChange={e=>to(e.target.value.trim())}/></label>
      <label>Subject<input className={field} value={subject} onChange={e=>setSubject(e.target.value)}/></label>
      <label>Message<textarea rows={9} className={field} value={body} onChange={e=>setBody(e.target.value)}/></label>
      <p>Open this draft in your email app or copy the text. {!reminder && 'Attach the invoice PDF saved using Print / Save PDF. '}Send there, then return here to confirm. Only the recipient and confirmation details are recorded.</p>
      {error&&<p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button disabled={!valid||!subject.trim()||!body.trim()||busy} className="rounded-lg bg-teal-700 p-3 text-white disabled:opacity-40"
          onClick={()=>{window.location.href='mailto:'+recipient+'?subject='+encodeURIComponent(subject.replace(/[\r\n]/g,' '))+'&body='+encodeURIComponent(body);}}>Open email app</button>
        <button disabled={!valid||busy} className="rounded-lg border p-3 disabled:opacity-40" onClick={confirm}>
          {reminder?'I sent the reminder':'I sent the invoice'}
        </button>
      </div>
    </div>
  </Modal>;
}
