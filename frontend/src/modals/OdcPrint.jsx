import { formatCurrency, formatDate } from '../utils/helpers';

const total = rows => rows.reduce((sum,row)=>sum+row.headcount,0);

export function InvoiceCharges({invoice, period}) {
  const lines=(invoice.notes||'').split('\n');
  const detail=lines.at(-1).match(/^(\d+) × INR (\d+\.\d+)$/);
  const odc=Boolean(invoice.odc_days?.length || invoice.invoice_number?.startsWith('ODC-'));
  const rows=invoice.odc_days?.length?invoice.odc_days:[{
    day:invoice.service_start===invoice.service_end?invoice.service_start:null,
    headcount:detail?Number(detail[1]):null,rate:detail?.[2]
  }];
  const description=invoice.odc_days?.length?lines[0]:(detail?lines.slice(0,-1).join('\n'):invoice.notes);
  return <table className="odc-lines">
    <thead><tr>{['S.No.','Description','Date',odc?'Staff (heads)':'Qty',odc?'Rate per head':'Unit rate','Amount'].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r,i)=><tr key={r.day||i}>
      <td>{i+1}</td><td className="whitespace-pre-wrap">{description||'Services for '+period}</td>
      <td>{r.day?formatDate(r.day):period}</td><td>{r.headcount??'—'}</td>
      <td>{r.rate?formatCurrency(r.rate):'—'}</td>
      <td><strong>{formatCurrency(r.rate?r.headcount*Math.round(Number(r.rate)*100)/100:invoice.subtotal)}</strong></td>
    </tr>)}</tbody>
    <tfoot><tr><td colSpan={3}>{Number(invoice.tax_amount)?'Subtotal':'Total'}</td>
      <td>{total(rows)||''}</td><td/><td>{formatCurrency(invoice.subtotal)}</td></tr></tfoot>
  </table>;
}

export function OdcSummary({rows}) {
  const groups=[];
  for(let i=0;i<rows.length;i+=4) groups.push(rows.slice(i,i+4));
  return <section className="space-y-4">

    {groups.map(group=><table key={group[0].day} className="odc-lines w-full table-fixed text-left">
      <thead><tr className="bg-slate-900 text-white"><th className="w-12 p-2">No.</th>
        {group.map(r=><th className="p-2" key={r.day}>{formatDate(r.day)}</th>)}</tr></thead>
      <tbody>{Array.from({length:Math.max(...group.map(r=>r.names.length))},(_,i)=>
        <tr key={i} className="border-b even:bg-slate-50"><td className="p-2">{i+1}</td>
          {group.map(r=><td className="break-words p-2" key={r.day}>{r.names[i]||'—'}</td>)}</tr>)}
        {group.some(r=>r.headcount>r.names.length)&&<tr><td className="p-2" colSpan={group.length+1}>
          Names pending · {group.map(r=>formatDate(r.day)+' ('+(r.headcount-r.names.length)+')').join(' · ')}
        </td></tr>}
      </tbody>
      <tfoot><tr className="bg-slate-100 font-bold"><td className="p-2">Total</td>
        {group.map(r=><td className="p-2" key={r.day}>{r.headcount}</td>)}</tr></tfoot>
    </table>)}
    <strong className="block">Total deployment · {total(rows)} person-days</strong>
  </section>;
}
