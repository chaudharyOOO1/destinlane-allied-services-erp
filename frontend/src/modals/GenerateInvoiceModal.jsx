import { useRef, useState } from 'react';
import Modal from '../components/Modal';
import api from '../api/axios';
import { formatCurrency } from '../utils/helpers';

const currentMonth = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit',
}).format(new Date()).slice(0, 7);
const input = 'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900';

export default function GenerateInvoiceModal({ isOpen, onClose, onSave, clients = [], branch, branchName }) {
  const [clientId, setClientId] = useState('');
  const [month, setMonth] = useState(currentMonth);
  const [period, setPeriod] = useState('MONTH');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [gst, setGst] = useState('AUTO');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const active = useRef(false);

  async function generate(event) {
    event.preventDefault();
    if (active.current || result) return;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      const request = { month, client_id: Number(clientId) };
      if (branch) request.branch = branch;
      if (period !== 'MONTH') {
        request.month = start.slice(0, 7);
        request.service_start = start;
        request.service_end = period === 'DAY' ? start : end;
      }
      if (gst !== 'AUTO') request.gst_mode = gst;
      const { data } = await api.post('/erp/billing/generate', request);
      // Acknowledge committed invoices before any directory read or navigation.
      setResult(data);
      onSave(data.invoices || []);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : err.response
        ? 'Invoice generation failed. Check the selected client, rates and attendance.'
        : 'The response was lost. Close and refresh the invoice list before trying again; the server may have saved invoices.');
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  function close() {
    if (active.current) return;
    setError('');
    setResult(null);
    setClientId('');
    setPeriod('MONTH');
    setGst('AUTO');
    setStart('');
    setEnd('');
    onClose();
  }
  return <Modal isOpen={isOpen} onClose={close} title="Generate invoice drafts"
    subtitle="Use verified attendance and the effective site rate cards.">
    {result ? <div className="space-y-4 text-sm text-slate-700">
      <p role="status" className="rounded-lg bg-emerald-50 p-3 text-emerald-800">
        {result.invoices_created > 0 ? `${result.invoices_created} invoice draft(s) saved for ${result.month}.` : 'No new invoice drafts were created.'}
      </p>
      {(result.invoices || []).map(invoice => <div key={invoice.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-slate-200 p-3">
        <span>{invoice.invoice_number}</span><strong>{formatCurrency(invoice.total_amount)}</strong>
        <span className="text-xs">{invoice.billing_branch} · Due {invoice.due_date}</span>
      </div>)}
      {(result.skipped || []).map(item => <p key={item.invoice} className="text-amber-800">
        Skipped {item.site}. Invoice {item.invoice} overlaps this period. Select uncovered dates separately.
      </p>)}
      {!result.invoices_created && !result.skipped?.length && <p>Invoices may already exist, or completed verified attendance may have no billable effective rate. Review attendance, contracts and rates before generating again.</p>}
      <p className="text-xs text-slate-500">Saved drafts are not payment receipts or posted bookkeeping entries. Review the invoice and tax treatment before issuing it.</p>
      <button onClick={close} className="rounded-lg bg-slate-900 px-4 py-2 text-white">Done</button>
    </div> : <form onSubmit={generate} className="space-y-5 text-sm text-slate-700">
      <p className="font-medium">Acting branch · {branchName || 'All branches, separate invoices per site'}</p>
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
        <label>Client<select required aria-label="Invoice client" value={clientId} onChange={event => {
          const id = event.target.value;
          setClientId(id);
          const cycle = clients.find(c => String(c.id) === id)?.billing_cycle;
          const next = cycle === 'DAILY' ? 'DAY' : ['CUSTOM','ONE_TIME','WEEKLY','FORTNIGHTLY'].includes(cycle) ? 'RANGE' : 'MONTH';
          setPeriod(next);
          setGst(next === 'MONTH' ? 'AUTO' : '');
          setStart('');
          setEnd('');
        }} className={input}>
          <option value="">Select client</option>
          {clients.map(client => <option key={client.id} value={client.id}>{client.company_name}</option>)}
        </select></label>
        <label>Billing period<select className={input} value={period} onChange={e => {
          setPeriod(e.target.value);
          setGst(e.target.value === 'MONTH' ? 'AUTO' : '');
        }}>
          <option value="MONTH">Full month</option>
          <option value="DAY">One day / ODC</option>
          <option value="RANGE">One-time / custom dates</option>
        </select></label>
        {period === 'MONTH' ? <label>Billing month<input required aria-label="Invoice billing month" type="month" value={month} onChange={event => setMonth(event.target.value)} className={input}/></label>
          : <label>{period === 'DAY' ? 'Service date' : 'From'}<input required type="date" className={input} value={start} onChange={e => setStart(e.target.value)}/></label>}
        {period === 'RANGE' && <label>Through<input required type="date" className={input} min={start} value={end} onChange={e => setEnd(e.target.value)}/></label>}
        <label>GST treatment<select aria-label="GST treatment" className={input} required value={gst} onChange={e => setGst(e.target.value)}>
          <option value="">Select treatment</option>
          {period === 'MONTH' && <option value="AUTO">18% using saved regions</option>}
          <option value="INTRA">18% CGST + SGST combined</option>
          <option value="INTER">18% IGST</option>
          <option value="NONE">No GST (confirmed by Accounts)</option>
        </select></label>
      </fieldset>
      <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-5">
        <p>Amounts are calculated on the server from completed, verified attendance and the matching site rates. Sites with overlapping generated invoices are skipped.</p>
        <p>A missing GSTIN does not determine tax treatment. Confirm GST and payment terms with Accounts before issuing.</p>
      </div>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-700">{error}</p>}
      <div className="flex justify-end gap-3">
        <button type="button" onClick={close} disabled={busy} className="rounded-lg border border-slate-200 px-4 py-2">Cancel</button>
        <button disabled={busy || !clientId || !clients.length} className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white disabled:opacity-50">{busy ? 'Generating…' : 'Generate drafts'}</button>
      </div>
    </form>}
  </Modal>;
}
