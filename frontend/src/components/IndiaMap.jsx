import {MapPin} from 'lucide-react';
import india from '../assets/india.svg';

export default function IndiaMap({areas=[],selected,onSelect}){
  return <figure className="mx-auto w-full max-w-[490px]">
    <div className="relative aspect-[580/640] w-full">
      <img src={india} className="absolute inset-0 h-full w-full" alt="Map of India" width="580" height="640"/>
      {areas.map(({pin,point:[lat,lon],names})=>{
        const active=selected===pin;
        return <button key={pin} type="button" aria-pressed={active}
          aria-label={'PIN '+pin+' · '+names.join(', ')} title={names.join(', ')+' · '+pin}
          onClick={()=>onSelect(pin)}
          className={'absolute flex -translate-x-1/2 -translate-y-full justify-center drop-shadow-md focus-visible:z-30 '+(active?'z-10 pointer-events-none':'hover:z-20')}
          style={{left:((lon-67)*18.5/580*100)+'%',top:((38-lat)*20/640*100)+'%'}}>
          <MapPin size={active?28:23} fill={active?'#ffcb64':'#fff'} stroke="#603a09" strokeWidth={1.6}/>
          {active&&<span className="pointer-events-none absolute bottom-full mb-0.5 rounded-md bg-[#ffe0a1] px-2 py-1 text-xs font-bold text-[#082941]">{pin}</span>}
        </button>;
      })}
    </div>
    <figcaption className="mt-2 text-center text-[11px] text-slate-300">
      <a href="https://github.com/datameet/maps/tree/master/States" className="underline">DataMeet</a> · Simplified boundaries
      {onSelect&&<> · PIN estimates from <a className="underline" href="https://www.geonames.org/">GeoNames</a></>} · <a className="underline" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
    </figcaption>
  </figure>;
}
