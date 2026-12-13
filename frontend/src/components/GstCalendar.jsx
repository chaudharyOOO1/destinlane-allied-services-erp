import {useState} from 'react';
import api from '../api/axios';
import {useAccess} from '../context/AccessContext';

const field='mt-1 block w-full rounded-lg border p-2';
const forms=['GSTR-1','GSTR-3B','GSTR-2B','GSTR-1A'];
export default function GstCalendar({records,onSave}){
  const {can}=useAccess();
  const [edit,setEdit]=useState(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(new Date());
  const rows=records.filter(r=>forms.includes(r.compliance_type));
  function begin(row){
    const [frequency,month]=(row.period||'MONTHLY ').split(' ');
    setNotice('');
    setEdit({form:row.compliance_type||forms[0],month,frequency,status:row.status||'PENDING',
      due_date:row.due_date||'',reference_number:row.reference_number||'',filed_date:'',id:row.id,version:row.updated_at});
  }
  function input(key,label,choices,type='text',locked=false){
    const props={className:field,value:edit[key],disabled:locked&&Boolean(edit.id),onChange:e=>setEdit(old=>({...old,[key]:e.target.value,
      ...(key==='form'?{status:'PENDING',filed_date:'',reference_number:''}:{}),
      ...(key==='status'?{filed_date:'',reference_number:''}:{})}))};
    return <label>{label}{choices?<select {...props}>{choices.map(x=><option key={x}>{x}</option>)}</select>:<input {...props} type={type} required/>}</label>;
  }
  async function save(e){
    e.preventDefault();setBusy(true);setNotice('');
    const {id,...payload}=edit;
    payload.filed_date=payload.filed_date||null;
    try{
      const url='/erp/compliance/gst';
      const {data}=await (id?api.patch(url+'/'+id,payload):api.post(url,payload));
      setEdit(null);setNotice('Calendar updated.');onSave(data);
    }catch(err){
      const detail=err.response?.data?.detail;
      setNotice(typeof detail==='string'?detail:detail?.[0]?.msg||'Check the form and retry.');
    }finally{setBusy(false);}
  }
  return <section className="space-y-4 rounded-xl border bg-white p-5 text-sm">
    <div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold">GST compliance</h2>
      {!edit&&can('compliance.create')&&<button className="font-semibold text-teal-800" onClick={()=>begin({})}>Add deadline</button>}</div>
    <p className="text-slate-600">Enter the current portal deadline, including any extension. Check sales, reverse charge, input credits and prior adjustments with Accounts before filing NIL. Entries here are manual.</p>
    {notice&&<p role="status">{notice}</p>}
    {edit&&<form onSubmit={save}><fieldset disabled={busy} className="grid gap-4 sm:grid-cols-3">
      {input('form','Form',forms,null,true)}
      {input('frequency','Frequency',['MONTHLY','QUARTERLY'],null,true)}
      {input('month','Period ending',null,'month',true)}
      {input('due_date','Due date',null,'date')}
      {input('status','Portal status',edit.form==='GSTR-2B'?['PENDING','UNVERIFIED','AVAILABLE','RECONCILED']:['PENDING','UNVERIFIED','FILED'])}
      {['FILED','RECONCILED'].includes(edit.status)&&<>
        {input('filed_date','Completion date',null,'date')}
        {input('reference_number',edit.status==='FILED'?'Portal ARN':'Reconciliation reference')}
        <label><input type="checkbox" required/> I checked the supporting confirmation. This locks the record.</label>
      </>}
      <div className="col-span-full flex gap-4"><button className="rounded-lg bg-teal-800 px-4 py-2 text-white">Save deadline</button>
        <button type="button" onClick={()=>setEdit(null)}>Cancel</button></div>
    </fieldset></form>}
    {!rows.length&&<p>No GST deadlines recorded.</p>}
    {rows.map(row=>{
      const closed=['COMPLETED','FILED'].includes(row.status);
      return <div key={row.id} className="flex flex-wrap justify-between gap-2 border-t pt-3">
        <span>{row.compliance_type} · {row.period} · {row.status==='COMPLETED'?'RECONCILED':row.status} {row.reference_number} {row.filed_date}</span>
        <span className={!closed&&row.due_date<today?'text-rose-800':''}>{!closed&&row.due_date<today?'Overdue':'Due'} {row.due_date}</span>
        {!closed&&!edit&&can('compliance.edit')&&/^(MONTHLY|QUARTERLY) \d{4}-\d{2}$/.test(row.period)&&
          <button className="font-medium text-teal-800" onClick={()=>begin(row)}>Update</button>}
      </div>;
    })}
  </section>;
}
