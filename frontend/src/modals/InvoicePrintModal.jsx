import { useEffect, useState } from 'react';
import api from '../api/axios';
import { InvoiceCharges, OdcSummary } from './OdcPrint';
import Modal from '../components/Modal';
import CompanyLogo from '../components/CompanyLogo';
import { formatCurrency, formatDate } from '../utils/helpers';
import { amountInWords } from '../utils/invoiceWords';
import './invoice.css';
import { Printer } from 'lucide-react';
import { useCompany } from '../context/CompanyContext';

export default function InvoicePrintModal({ isOpen, onClose, invoice = null, client }) {
  const { company, loading, error } = useCompany();
  const [issuer,setIssuer]=useState({});
  useEffect(()=>{
    if(!isOpen) return;
    const controller=new AbortController();
    api.get('/erp/billing/issuer',{signal:controller.signal}).then(({data})=>setIssuer(data)).catch(()=>{});
    return ()=>controller.abort();
  },[isOpen]);
  const [summary,setSummary]=useState(null);
  const [pending,setPending]=useState(false);
  const [failed,setFailed]=useState(false);
  async function toggleSummary(){
    if(summary){setSummary(null);return;}
    setPending(true);
    setFailed(false);
    try {
      const {data}=await api.get('/erp/billing/odc/'+invoice.id+'/summary');
      setSummary(data);
    } catch {setFailed(true);}
    finally {setPending(false);}
  }
  if (!invoice) return null;

  const period = invoice.service_start
    ? (invoice.service_start === invoice.service_end ? invoice.service_start : invoice.service_start + ' to ' + invoice.service_end)
    : invoice.billing_month;
  const address = [company.address, company.city, company.state, company.pincode].filter(Boolean).join(', ');
  const contact = [company.contact_phone, company.contact_email, company.website].filter(Boolean).join(' | ');
  const legal = [issuer.cin&&'CIN: '+issuer.cin,issuer.pan&&'PAN: '+issuer.pan,company.gstin&&'GSTIN: '+company.gstin].filter(Boolean).join(' | ');
  const title=company.legal_name||company.display_name;
  const odc=invoice.invoice_number?.startsWith('ODC-');
  const clientName=invoice.client_name||client?.company_name||'Client #'+invoice.client_id;
  const dates=invoice.service_start?[...new Set([invoice.service_start,invoice.service_end].filter(Boolean))].map(formatDate).join(' – '):period;
  const branch=invoice.branch_name||invoice.billing_branch;
  const status=invoice.status==='DRAFT'||invoice.status==='CANCELLED'?invoice.status:'';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="max-w-3xl"
      title={`Invoice: ${invoice.invoice_number}`}
      subtitle={`Billing period: ${period}`}
    >
      {invoice.odc_days?.length>0&&<div className="mb-3 print:hidden">
        <button className="rounded-lg border px-3 py-2 text-sm font-semibold text-teal-800" disabled={pending} onClick={toggleSummary}>
          {summary?'Back to invoice':pending?'Loading…':'Deployment summary'}</button>
        {failed&&<p role="alert">Could not load the summary. Please retry.</p>}
      </div>}
      <article className="invoice-print-sheet das-document" aria-label={'Invoice '+invoice.invoice_number}>
        <header>
          <CompanyLogo compact imageClassName="w-32" />
          <div><b>{title}</b><p>{address}</p><p>{contact}</p><p>{legal}</p></div>
        </header>
        <h1>{summary?'ODC manpower deployment summary':(status?status+' ':'')+'Invoice'}</h1>
        <div className="flex flex-wrap justify-between gap-2">
          <span><b>Invoice No.</b> {invoice.invoice_number}</span><span><b>Date</b> {formatDate(invoice.issue_date)}</span>
        </div>
        <section>
          <b>{summary?'Client':'Bill To,'}</b>
          {client?.contact_person&&<p>{client.contact_person}</p>}
          <p><b>{clientName}</b></p>
          {client?.billing_address&&<p>{client.billing_address}</p>}
          {!summary&&client?.gstin&&<p>GSTIN: {client.gstin}</p>}
          {branch&&<p>Acting branch · {branch}</p>}
        </section>
        {summary?<><p>Service period · {dates}</p><OdcSummary rows={summary}/></>:<>
          <section>
            <b>Subject: Invoice for {odc?'ODC manpower services':'services'}, {dates}</b>
            <p>Dear Sir / Madam,</p>
            <p>Please find below our invoice for the services supplied.</p>
          </section>
          <h2>Invoice details</h2>
          <InvoiceCharges invoice={invoice} period={dates}/>
          {Number(invoice.tax_amount)>0&&<div className="mt-2 text-right">
            {['cgst','sgst','igst'].filter(k=>Number(invoice[k])>0).map(k=><p key={k}>{k.toUpperCase()} {formatCurrency(invoice[k])}</p>)}
            <p>GST ({invoice.tax_rate}%) {formatCurrency(invoice.tax_amount)}</p>
            <strong>Total {formatCurrency(invoice.total_amount)}</strong>
          </div>}
          <p className="mt-2"><b>Amount in words:</b> {amountInWords(invoice.total_amount)}</p>
          {Number(invoice.tax_rate)===0&&<p>GST is not charged on this invoice.</p>}
          <p>Payment due on {formatDate(invoice.due_date)}</p>
          <section>Thank you for your business.</section>
          <i>This is an electronic copy and does not require a signature.</i>
        </>}
        <footer>{[title,company.gstin&&'GSTIN '+company.gstin,company.city,company.state].filter(Boolean).join(' | ')}</footer>
        {error&&<p role="alert">Company details unavailable. Reload before printing.</p>}
        <div className="flex justify-end gap-3 border-t border-slate-200 pt-4 print:hidden">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 font-medium text-slate-600 hover:bg-slate-50">Close</button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={pending || loading || Boolean(error)}
            className="flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Printer className="h-4 w-4" /> Print / Save PDF
          </button>
        </div>
      </article>
    </Modal>
  );
}
