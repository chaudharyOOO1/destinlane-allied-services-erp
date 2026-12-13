import {useState} from 'react';
import IndiaMap from './IndiaMap';
import points from '../assets/postalAreas.json';

export default function ClientMap({clients}){
  const [choice,setChoice]=useState('');
  const grouped=new Map();
  const missing=[];
  for(const client of clients){
    if(client.is_active===false)continue;
    const pin=String(client.pincode||'').trim();
    if(!Object.hasOwn(points,pin)){missing.push(client);continue;}
    if(!grouped.has(pin))grouped.set(pin,{pin,point:points[pin],names:[]});
    grouped.get(pin).names.push(client.company_name);
  }
  const areas=[...grouped.values()];
  const selected=grouped.has(choice)?choice:areas[0]?.pin;
  return <section className="grid overflow-hidden rounded-xl border border-slate-200 bg-white md:grid-cols-2">
    <div className="flex items-center bg-[#072944] px-6 pt-10 pb-4">
      <div className="mx-auto w-full max-w-[310px]"><IndiaMap areas={areas} selected={selected} onSelect={setChoice}/></div>
    </div>
    <div className="min-w-0 p-5">
      <h2 className="font-semibold text-slate-900">Client locations across India</h2>
      <p className="mt-1 text-sm text-slate-600">{areas.length} postal {areas.length===1?'area':'areas'} · Active clients only</p>
      <p className="mt-2 text-xs text-slate-500">Pins show approximate billing areas. Select a PIN to highlight it.</p>
      {!areas.length&&<p className="my-5 text-sm">Save a client with a recognized six-digit PIN to see a location here.</p>}
      <div className="mt-4 max-h-56 space-y-1 overflow-auto">
        {areas.map(({pin,names})=><button key={pin} type="button" onClick={()=>setChoice(pin)} aria-pressed={pin===selected}
          className={'flex w-full items-baseline gap-3 rounded-lg px-3 py-2 text-left text-sm '+(pin===selected?'bg-amber-100 text-slate-950':'hover:bg-slate-100')}>
          <strong>{pin}</strong><span className="break-words">{names.join(' · ')}</span></button>)}
      </div>
      {missing.length>0&&<details className="mt-3 text-sm text-amber-900"><summary className="cursor-pointer">Missing or unknown PIN ({missing.length})</summary>
        {missing.map(c=><p key={c.company_name}>{c.company_name} · {c.pincode||'Missing'}</p>)}</details>}
    </div>
  </section>;
}
