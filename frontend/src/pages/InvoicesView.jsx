import { useRef, useState, useEffect, useCallback } from 'react';
import InvoiceMail from '../modals/InvoiceMail';
import MainLayout from '../layouts/MainLayout';
import StatCard from '../components/StatCard';
import FilterBar from '../components/FilterBar';
import Table from '../components/Table';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import DetailDrawer from '../components/DetailDrawer';
import DailyOdcModal from '../modals/DailyOdcModal';
import DirectInvoiceModal from '../modals/DirectInvoiceModal';
import GenerateInvoiceModal from '../modals/GenerateInvoiceModal';
import InvoicePrintModal from '../modals/InvoicePrintModal';
import { formatCurrency, formatDate } from '../utils/helpers';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useAccess } from '../context/AccessContext';
import { ReceiptText, Plus, DollarSign, CheckCircle2, Clock, Printer, ShieldAlert } from 'lucide-react';

export default function InvoicesView() {
  const {user}=useAuth();
  const {can}=useAccess();
  const role=user.role;
  const canIssue = can('billing.edit');
  const [review,setReview] = useState(null);
  const [issuing,setIssuing] = useState(false);
  const [issueError,setIssueError] = useState('');
  const submitting = useRef(false);
  const canCreate = can('billing.create');
  const [mail,setMail]=useState(null);
  const canLoadClients = (canCreate || canIssue) && can('clients.view');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [lookupWarning, setLookupWarning] = useState('');

  const [invoices, setInvoices] = useState([]);
  const [clients, setClients] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [branches, setBranches] = useState([]);
  const [branch, setBranch] = useState('');
  const [monthFilter, setMonthFilter] = useState('ALL');

  const [directMode,setDirectMode] = useState('');
  const [isGenerateModalOpen, setGenerateModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [printingInvoice, setPrintingInvoice] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    setLookupWarning('');
    const results = await Promise.allSettled([
      api.get('/erp/billing/invoices'),
      api.get('/erp/billing/branches'),
      ...(canLoadClients ? [api.get('/erp/clients')] : []),
    ]);
    if (results[0].status === 'fulfilled') setInvoices(results[0].value.data || []);
    else setLoadError('Invoices could not be loaded. Retry to show the current records.');
    if (results[1].status === 'fulfilled' && Array.isArray(results[1].value.data)) setBranches(results[1].value.data);
    if (results[2]?.status === 'fulfilled') setClients(results[2].value.data || []);
    if (canCreate && !canLoadClients) {
      setLookupWarning('Client viewing permission is required to select a client for invoice generation.');
    } else if (canCreate && results.slice(2).some(result => result.status === 'rejected')) {
      setLookupWarning('Client choices could not load. Refresh before generating an invoice.');
    }
    setLoading(false);
  }, [canCreate, canLoadClients]);
  useEffect(() => { loadData(); }, [loadData]);

  function handleSaveInvoices(saved) {
    setInvoices(current => [...saved, ...current.filter(invoice => !saved.some(row => row.id === invoice.id))]);
  }

  function issueButton(row) {
    if (row && row.status!=='DRAFT') {
      const history=row.mail_history || [];
      const eligible=canIssue && ['SENT','OVERDUE'].includes(row.status) && row.clearance_status!=='PAID';
      return <div className="text-xs text-slate-600">
        {history.length>0 && <details className="mb-1">
          <summary className="cursor-pointer text-teal-800">Already sent to customer · {formatDate(history[0].confirmed_at)}
            {history.length>1 && ' · Reminders: '+(history.length-1)}</summary>
          {history.map((h,i)=><p key={i} className="break-all">{i?'Reminder':'Invoice'} · {h.recipient} · {new Date(h.confirmed_at).toLocaleString('en-IN')}</p>)}
        </details>}
        {eligible && <button className="whitespace-nowrap rounded-lg bg-teal-700 px-3 py-2 font-semibold text-white"
          onClick={()=>{setSelectedInvoice(null);setMail(row);}}>{history.length?'Send reminder':'Send to customer'}</button>}
      </div>;
    }
    if (!row || row.status!=='DRAFT' || (row.clearance_status && row.clearance_status!=='PENDING')) return null;
    if (!canIssue) return <span className="text-xs text-slate-500">Billing edit permission needed to issue</span>;
    return <button type="button" className="whitespace-nowrap rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800"
      onClick={()=>{setSelectedInvoice(null);setIssueError('');setReview(row);}}>Issue invoice</button>;
  }

  async function confirmIssue() {
    if (submitting.current || !review) return;
    submitting.current=true;
    setIssuing(true);
    try {
      const {data}=await api.patch('/erp/billing/invoices/'+review.id+'/issue',{updated_at:review.updated_at});
      const issued={...review,...data};
      setInvoices(rows=>rows.map(row=>row.id===issued.id?issued:row));
      setReview(null);
      setPrintingInvoice(issued);
    } catch (err) {
      const detail=err.response?.data?.detail;
      setIssueError(typeof detail==='string'?detail:'Could not confirm issuance. Refresh and check the invoice status before retrying.');
    } finally {
      submitting.current=false;
      setIssuing(false);
    }
  }

  const branchNames = new Map(branches.map(b => [b.code, b.name]));
  for (const inv of invoices) {
    const code = inv.billing_branch || '__unassigned';
    if (!branchNames.has(code)) branchNames.set(code, inv.billing_branch || 'Branch required');
  }
  const enrichedInvoices = invoices.map((inv) => {
    const client = clients.find((c) => c.id === inv.client_id);
    return {
      ...inv,
      branch_name: branchNames.get(inv.billing_branch || '__unassigned'),
      client_name: inv.client_name || client?.company_name || `Client #${inv.client_id}`,
    };
  });

  if (role === 'STAFF') {
    return (
      <MainLayout>
        <div className="min-h-[60vh] flex flex-col items-center justify-center text-center p-6 space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-700 shadow-[0_0_20px_rgba(245,158,11,0.2)]">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-semibold text-slate-900">Billing Records Restricted</h2>
          <p className="text-xs text-slate-500 max-w-md">
            Corporate invoicing, client billing, and GST statements are restricted to Administrators and Corporate Clients. For wage payment schedules and overtime rates, please refer to your employee dashboard.
          </p>
          <button
            onClick={() => window.location.href = '/dashboard'}
            className="px-4 py-2 bg-white border border-slate-200 hover:border-emerald-500 text-xs font-bold text-slate-700 rounded-xl transition-all"
          >
            Return to dashboard
          </button>
        </div>
      </MainLayout>
    );
  }

  const clientScopedInvoices = enrichedInvoices.filter(inv =>
    (!branch || (inv.billing_branch || '__unassigned') === branch) &&
    (monthFilter === 'ALL' || inv.billing_month === monthFilter));

  const filteredInvoices = clientScopedInvoices.filter((inv) => {
    const cName = inv.client_name || '';
    const num = inv.invoice_number || '';
    const notes = inv.notes || '';

    const matchesSearch =
      cName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      num.toLowerCase().includes(searchTerm.toLowerCase()) ||
      notes.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === 'ALL' || inv.status === statusFilter;


    return matchesSearch && matchesStatus;
  });

  const isPaid = invoice => invoice.clearance_status === 'PAID' || invoice.status === 'PAID';
  const totalRevenue = clientScopedInvoices.reduce((sum, inv) => sum + Number(inv.total_amount || 0), 0);
  const paidRevenue = clientScopedInvoices
    .filter(isPaid)
    .reduce((sum, inv) => sum + Number(inv.total_amount || 0), 0);
  const pendingDraftRevenue = clientScopedInvoices
    .filter((inv) => !isPaid(inv) && inv.status !== 'CANCELLED')
    .reduce((sum, inv) => sum + Number(inv.outstanding_amount ?? inv.total_amount ?? 0), 0);
  const totalTaxCollected = clientScopedInvoices.reduce((sum, inv) => sum + Number(inv.tax_amount || 0), 0);

  const columns = [
    {
      id: 'invoice',
      header: 'Invoice Reference',
      accessorKey: 'invoice_number',
      render: (row) => (
        <div>
          <span className="font-mono text-xs font-bold text-teal-700">{row.invoice_number}</span>
          <p className="text-[10px] text-slate-500 font-mono">{row.status==='DRAFT'?'Draft date':'Issued'}: {formatDate(row.issue_date)}</p>
          <p className="text-xs text-slate-600">Due {formatDate(row.due_date)}</p>
        </div>
      ),
    },
    {
      id: 'client',
      header: 'Client Company',
      accessorKey: 'client_name',
      render: (row) => (
        <div>
          <p className="font-bold text-slate-900 text-xs">{row.client_name}</p>
          <p className="text-xs font-medium text-teal-700">{row.branch_name}</p>
          <span className="text-[10px] text-slate-500 font-mono">{row.service_start ? [row.service_start, row.service_end].filter((d,i) => !i || d !== row.service_start).join(' → ') : row.billing_month}</span>
        </div>
      ),
    },
    {
      id: 'subtotal',
      header: 'Subtotal',
      accessorKey: 'subtotal',
      render: (row) => <span className="font-mono text-xs text-slate-600">{formatCurrency(row.subtotal)}</span>,
    },
    {
      id: 'tax',
      header: 'GST',
      accessorKey: 'tax_amount',
      render: (row) => <span className="font-mono text-xs text-amber-700">+{formatCurrency(row.tax_amount)}</span>,
    },
    {
      id: 'total',
      header: 'Total Amount',
      accessorKey: 'total_amount',
      render: (row) => (
        <><span className="font-mono text-xs font-bold text-emerald-700">{formatCurrency(row.total_amount)}</span>{row.clearance_status==="PARTIAL" && <small className="block">Due {formatCurrency(row.outstanding_amount)}</small>}</>
      ),
    },
    {
      id: 'status',
      header: 'Invoice status',
      accessorKey: 'status',
      render: (row) => <StatusBadge status={row.status==='SENT'?'ISSUED':row.status} />,
    },
    {
      id: 'clearance',
      header: 'Clearance',
      render: (row) => <StatusBadge status={row.clearance_status || (row.status === 'PAID' ? 'PAID' : 'PENDING')} />,
    },
    {
      id: 'actions',
      header: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          {issueButton(row)}
          <button
            onClick={() => setPrintingInvoice(row)}
            className="p-1.5 rounded-lg text-slate-500 hover:text-teal-700 hover:bg-slate-100 transition-colors"
            title="Print / View PDF"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>

        </div>
      ),
    },
  ];

  return (
    <MainLayout>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
            {role === 'CLIENT' ? 'Client Invoices' : 'Billing & Invoices'}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {role === 'CLIENT'
              ? 'Review recorded invoices and download printable copies.'
              : 'Generate invoices from attendance and contract rates, then review their recorded status.'}
          </p>
        </div>
        {canCreate && (
          <div className="flex flex-wrap gap-2">
          {['ODC','Manual'].map(mode=><button key={mode}
            disabled={branch === '__unassigned' || loading || Boolean(loadError) || Boolean(lookupWarning)}
            className="rounded-xl border border-teal-700 bg-white px-4 py-2 text-xs font-bold text-teal-800 disabled:opacity-50"
            onClick={()=>setDirectMode(mode)}>{mode} invoice</button>)}
          <button
            disabled={branch === '__unassigned' || loading || Boolean(loadError) || Boolean(lookupWarning)}
            onClick={() => setGenerateModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 transition-all disabled:opacity-50 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Generate Client Invoice</span>
          </button></div>
        )}
      </div>

      {loadError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{loadError} <button onClick={loadData} className="ml-2 underline" disabled={loading}>Retry</button></div>}
      {lookupWarning && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{lookupWarning} <button onClick={loadData} className="underline" disabled={loading}>Refresh</button></p>}
      <label className="flex flex-wrap items-center gap-3 text-sm font-semibold text-slate-700">Acting branch
        <select aria-label="Acting branch" className="rounded-lg border bg-white px-3 py-2" value={branch} onChange={e => setBranch(e.target.value)}>
          <option value="">All branches</option>
          {[...branchNames].map(([code,name]) => <option key={code} value={code}>{name} {code === '__unassigned' ? '' : '(' + code + ')'}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <StatCard
          label="Total invoices"
          value={loading || loadError ? '—' : formatCurrency(totalRevenue)}
          icon={DollarSign}

          glow={role === 'CLIENT' ? 'border-purple-500/30' : 'border-cyan-500/30'}

        />
        <StatCard
          label="Invoices marked paid"
          value={loading || loadError ? '—' : formatCurrency(paidRevenue)}
          icon={CheckCircle2}

          glow="border-emerald-500/30"

        />
        <StatCard
          label="Unpaid invoices"
          value={loading || loadError ? '—' : formatCurrency(pendingDraftRevenue)}
          icon={Clock}

          glow="border-amber-500/30"

        />
        <StatCard
          label="GST on invoices"
          value={loading || loadError ? '—' : formatCurrency(totalTaxCollected)}
          icon={ReceiptText}

          glow="border-purple-500/30"

        />
      </div>

      <p className="text-xs text-slate-500">Invoice totals reflect saved invoice statuses. Bank receipts and the general ledger are reviewed separately in Company Money.</p>
      <FilterBar
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        placeholder="Search invoices by reference #, client company, memo..."
        filters={[
          {
            name: 'status',
            value: statusFilter,
            options: [
              { value: 'ALL', label: 'All Invoice Statuses' },
              { value: 'DRAFT', label: 'Draft' },
              { value: 'SENT', label: 'Issued' },
              { value: 'PAID', label: 'Paid & Settled' },
              { value: 'OVERDUE', label: 'Overdue' },
              { value: 'CANCELLED', label: 'Cancelled' },
            ],
          },
          {
            name: 'month',
            value: monthFilter,
            options: [
              { value: 'ALL', label: 'All Billing Months' },
              ...[...new Set(invoices.map(invoice => invoice.billing_month).filter(Boolean))].sort().reverse().map(month => ({ value: month, label: month })),
            ],
          },
        ]}
        onFilterChange={(name, val) => {
          if (name === 'status') setStatusFilter(val);
          if (name === 'month') setMonthFilter(val);
        }}
      />

      <Table
        columns={columns}
        data={filteredInvoices}
        onRowClick={(row) => setSelectedInvoice(row)}
        emptyTitle={loading ? "Loading invoices…" : loadError ? "Invoices unavailable" : "No invoices found"}
        emptyMessage={loading ? "Reading saved invoice records." : loadError ? "Retry loading the records above." : "No invoices match the selected filters."}
      />

      <DetailDrawer
        isOpen={!!selectedInvoice}
        onClose={() => setSelectedInvoice(null)}
        title={selectedInvoice?.client_name || 'Invoice details'}
        subtitle={`Invoice #: ${selectedInvoice?.invoice_number} | Month: ${selectedInvoice?.billing_month}`}
        data={selectedInvoice}
        type="TAX INVOICE"
        actions={<>
          {issueButton(selectedInvoice)}
          <button
            onClick={() => {
              setPrintingInvoice(selectedInvoice);
              setSelectedInvoice(null);
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 transition-all"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Printable PDF</span>
          </button>
        </>}
      />

      {mail&&<InvoiceMail invoice={mail} client={clients.find(c=>c.id===mail.client_id)}
        onClose={()=>setMail(null)} onSaved={saved=>{
          setInvoices(rows=>rows.map(row=>row.id===saved.id?saved:row));
          setMail(null);
        }}/>}
      {review&&<Modal isOpen title="Issue this invoice?" onClose={()=>{if(!submitting.current)setReview(null);}}>
        <div className="space-y-4 text-sm text-slate-700">
          <div className="space-y-1 rounded-lg bg-slate-50 p-4">
            <strong>{review.client_name} · {formatCurrency(review.total_amount)}</strong>
            <p className="break-all">{review.invoice_number}</p>
            <p>{review.branch_name} · Invoice date {formatDate(review.issue_date)} · Due {formatDate(review.due_date)}</p>
          </div>
          <p>This finalizes the existing draft and opens its printable invoice. Payment stays pending. Save the PDF, then close the preview and select Send to customer.</p>
          {issueError&&<p role="alert" className="text-rose-700">{issueError}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" disabled={issuing} onClick={()=>setReview(null)}>Cancel</button>
            {issueError?<button onClick={()=>{setReview(null);loadData();}}>Refresh invoices</button>:
              <button type="button" className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white" onClick={confirmIssue} disabled={issuing}>
                {issuing?'Issuing…':'Confirm issue'}
              </button>}
          </div>
        </div>
      </Modal>}

      {directMode==='ODC'?<DailyOdcModal clients={clients} branches={branches} branch={branch}
        onClose={()=>setDirectMode('')} onSave={handleSaveInvoices} onPrint={setPrintingInvoice}/>:
        directMode&&<DirectInvoiceModal mode={directMode} clients={clients} branch={branch} branchNames={branchNames}
        onClose={()=>setDirectMode('')} onSave={handleSaveInvoices} onPrint={setPrintingInvoice}/>}
      <GenerateInvoiceModal
        isOpen={isGenerateModalOpen}
        onClose={() => setGenerateModalOpen(false)}
        onSave={handleSaveInvoices}
        clients={clients}
        branch={branch}
        branchName={branchNames.get(branch)}
      />

      <InvoicePrintModal key={printingInvoice?.id||'closed'}
        isOpen={!!printingInvoice}
        onClose={() => setPrintingInvoice(null)}
        client={clients.find(c=>c.id===printingInvoice?.client_id)}
        invoice={printingInvoice}
      />
    </MainLayout>
  );
}