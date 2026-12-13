import {useState} from 'react';
import api from '../api/axios';

const url='/erp/compliance/reminders';
function Rule({category,choices,initial}){
  const [rule,setRule]=useState(initial||{category,recipients:[],enabled:false,interval_days:1,revision:0});
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  function change(values){setMessage('');setRule({...rule,...values});}
  async function save(event){
    event.preventDefault();setBusy(true);setMessage('');
    const {category,recipients,enabled,interval_days,revision}=rule;
    try{
      const {data}=await api.put(url,{category,recipients,enabled,interval_days,revision});
      setRule(data);setMessage('Rule saved.');
    }catch(err){
      const reason=err.response?.data?.detail;
      setMessage(typeof reason==='string'?reason:'Could not save. Check recipients and frequency.');
    }finally{setBusy(false);}
  }
  return <form onSubmit={save} className="rounded-lg border p-4">
    <fieldset disabled={busy} className="space-y-3">
      <label className="block font-semibold"><input type="checkbox" checked={rule.enabled} onChange={e=>change({enabled:e.target.checked})}/> {category}</label>
      <button type="button" className="text-teal-800" onClick={()=>change({recipients:choices.map(c=>c.id)})}>Select all authorized users</button>
      {choices.map(c=><label key={c.id} className="block break-words">
        <input type="checkbox" checked={rule.recipients.includes(c.id)} onChange={e=>change({recipients:e.target.checked?[...rule.recipients,c.id]:rule.recipients.filter(x=>x!==c.id)})}/> {c.name} · {c.email}
      </label>)}
      <label className="block">Repeat overdue every <input type="number" className="w-16 rounded border p-1" min="1" max="30" required value={rule.interval_days} onChange={e=>change({interval_days:e.target.value})}/> days</label>
      <button className="rounded-lg bg-teal-800 px-3 py-2 text-white">Save rule</button>
      {message&&<p role="status">{message}</p>}
    </fieldset>
  </form>;
}
export default function ReminderSettings(){
  const [data,setData]=useState(null);
  const [error,setError]=useState('');
  async function load(){
    setError('');
    try{setData((await api.get(url)).data);}
    catch{setError('Unable to load reminder settings. Check MD access and retry.');}
  }
  return <section className="space-y-4 rounded-xl border bg-white p-5 text-sm">
    <button className="font-semibold text-teal-800" onClick={load}>{data?'Refresh delivery history':'Email reminder settings'}</button>
    {error&&<p role="alert">{error}</p>}
    {data&&<>
      <p>Daily review at 9 am IST. Notify 7, 3 and 1 day before, on the deadline and from the first overdue day. Delivery requires an authorized server sender.</p>
      <details><summary>Review email template</summary><p className="mt-3 whitespace-pre-line">{data.template}</p></details>
      <div className="grid gap-3 lg:grid-cols-3">{Object.entries(data.choices).map(([category,choices])=>
        <Rule key={category} category={category} choices={choices} initial={data.rules.find(r=>r.category===category)}/>)}</div>
      <h3 className="font-semibold">Recent attempts</h3>
      {!data.history.length&&<p>No delivery attempts recorded.</p>}
      {data.history.map(r=><p key={[r.category,r.recipient,r.business_day,r.attempt].join('-')}>{r.business_day} · {r.category} · User #{r.recipient} · Attempt {r.attempt} · {r.state}</p>)}
    </>}
  </section>;
}
