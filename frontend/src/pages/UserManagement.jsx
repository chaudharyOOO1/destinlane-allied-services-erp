import { roleLabel, loginHierarchy } from '../utils/roleLabels';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useAccess } from '../context/AccessContext';

const modules=['dashboard','employees','recruitment','clients','contracts','sites','rosters','attendance','billing','payroll','finance','compliance','risks','owner','user_management','company','staff','travel_expenses'];
const actions=['view','create','edit','delete','approve','export','pay'];
const roles=['SUPER_ADMIN','OWNER','ADMIN','HR','OPERATIONS','ACCOUNTS','SUPERVISOR','CLIENT','STAFF'];

function failure(error, fallback) {
 const detail=error.response?.data?.detail;
 if(Array.isArray(detail))return detail.map(item=>item.msg||'Invalid field').join(' ');
 return typeof detail==='string'?detail:fallback;
}

export default function UserManagement(){
 const {user}=useAuth();
 const selectionRequest=useRef(0);
 const {can,refresh}=useAccess();
 const [supported,setSupported]=useState({});
 const [revision,setRevision]=useState(''),[changes,setChanges]=useState({}),[success,setSuccess]=useState('');
 const [roleChoice,setRoleChoice]=useState('STAFF');
 const [users,setUsers]=useState([]),[selected,setSelected]=useState(null),[permissions,setPermissions]=useState({}),[saving,setSaving]=useState(''),[error,setError]=useState('');
 const location = useLocation();
 const staff = location.state?.staff;
 const query = new URLSearchParams(window.location.search);
 const [form,setForm]=useState({login_id:query.get('staff_code')||'',email:staff?.email||'',full_name:staff?.name||'',phone_number:staff?.phone||'',role:roles.includes(staff?.portal_role)?staff.portal_role:'STAFF',password:''});
 async function load(){try{const r=await api.get('/users/');setUsers(r.data||[]);const linked=(r.data||[]).find(x=>x.login_id===query.get('staff_code'));if(linked) selectUser(linked)}catch(e){setError(failure(e,'Unable to load users.'))}}
 useEffect(()=>{load()},[]);
 async function selectUser(u){const request=++selectionRequest.current;setSelected(u);setRoleChoice(u.role);setError('');setRevision('');setChanges({});try{const r=await api.get('/users/'+u.id+'/permissions');if(request!==selectionRequest.current)return;setPermissions(r.data.configured_permissions||r.data.permissions||{});setSupported(r.data.supported||{});setRevision(r.data.revision);setChanges({});setSuccess('')}catch(e){setError(failure(e,'Unable to load permissions.'))}}
 const operational=['employees','recruitment','clients','sites','rosters','attendance']
   .map(module=>module+'.view').filter(key=>supported[key]===true&&!permissions[key]);
 function grantViews(){
   const grant=Object.fromEntries(operational.map(key=>[key,true]));
   setPermissions(prev=>({...prev,...grant}));
   setChanges(prev=>({...prev,...grant}));
   setSuccess('');
 }
 function toggle(key){const next=!permissions[key];setPermissions(p=>({...p,[key]:next}));setChanges(p=>({...p,[key]:next}));setSuccess('')}
 async function saveAccess(){setSaving('access');setError('');try{const {data}=await api.put('/users/'+selected.id+'/access',{revision,changes});setRevision(data.revision);setPermissions(data.configured_permissions||data.permissions||{});setChanges({});setSuccess('Access saved.');if(selected.id===user.id)await refresh()}catch(e){setError(failure(e,'Unable to save access. Your edits are still available.'))}finally{setSaving('')}}
 async function createUser(e){e.preventDefault();setError('');try{await api.post('/users/',{...form,login_id:form.login_id.trim()||null});setForm({login_id:'',email:'',full_name:'',phone_number:'',role:'STAFF',password:''});load()}catch(e){const detail=e.response?.data?.detail;setError(Array.isArray(detail)?detail.map(x=>x.msg).join(' '):detail||'Unable to create account.')}}
 async function saveDetails(event,reset=false){
   event.preventDefault();
   if(saving)return;
   const target=event.currentTarget;
   const values=Object.fromEntries(new FormData(target));
   setError('');setSuccess('');setSaving('details');
   try{
     if(reset){
       await api.post('/users/'+selected.id+'/reset-password',values);
       target.reset();
       setSuccess('Temporary password saved. The user must change it at sign-in.');
     }else{
       const {data}=await api.put('/users/'+selected.id,values);
       setUsers(prev=>prev.map(item=>item.id===data.id?data:item));
       setSelected(data);setSuccess('User details saved.');
     }
     target.closest('details').open=false;
   }catch(e){setError(failure(e,'Could not save account details.'));}
   finally{setSaving('');}
 }
 async function setActive(u){try{await api.put('/users/'+u.id,{is_active:!u.is_active});load();if(selected?.id===u.id)setSelected({...u,is_active:!u.is_active})}catch(e){setError(failure(e,'Unable to update account status.'))}}
 return <MainLayout><div className="space-y-6">
  <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-700">Administration</p><h1 className="text-2xl font-bold text-slate-900 mt-1">User Management</h1><p className="mt-2 text-sm text-slate-600">Login hierarchy: {loginHierarchy.join(" → ")}</p><p className="text-sm text-slate-500 mt-1">Create accounts, activate or disable them, and allow or deny individual module actions.</p></div>
  {error&&<div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-sm text-rose-700">{error}</div>}
  <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
   <div className="xl:col-span-1 space-y-5">
    {can('user_management.create')&&<details className="rounded-xl border bg-white p-4"><summary className="cursor-pointer font-semibold">Create account</summary><form onSubmit={createUser} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
      <h2 className="font-bold text-slate-900">Create Account</h2>
      {['login_id','full_name','email','phone_number','password'].map(k=><input key={k} aria-label={k.replaceAll('_',' ')} required={!['login_id','phone_number'].includes(k)} type={k==='password'?'password':'text'} placeholder={k.replace('_',' ')} value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" />)}
      <select value={form.role} onChange={e=>setForm({...form,role:e.target.value})} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm">{roles.filter(r=>['OWNER','SUPER_ADMIN'].includes(user.role)||!['OWNER','SUPER_ADMIN','ADMIN'].includes(r)).map(r=><option key={r} value={r}>{roleLabel(r)}</option>)}</select>
      <button className="w-full rounded-lg bg-slate-900 text-white py-2.5 text-sm font-semibold">Create Account</button>
    </form></details>}
    <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm">
      <h2 className="px-2 py-2 font-bold text-slate-900">Accounts</h2>
      <div className="space-y-1">{users.map(u=><button disabled={Boolean(saving)} key={u.id} onClick={()=>selectUser(u)} className={'w-full text-left p-3 rounded-xl border '+(selected?.id===u.id?'border-teal-300 bg-teal-50':'border-transparent hover:bg-slate-50')}><div className="flex items-center justify-between"><span className="text-sm font-semibold text-slate-800">{u.full_name}</span><span className={'text-[10px] font-bold '+(u.is_active?'text-emerald-600':'text-rose-600')}>{u.is_active?'ACTIVE':'DISABLED'}</span></div><p className="text-xs text-slate-500 mt-1">{u.login_id || u.email} • {roleLabel(u.role)}</p></button>)}</div>
    </div>
   </div>
   <div className="xl:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
    {!selected?<div className="h-full min-h-80 flex items-center justify-center text-sm text-slate-400">Select an account to manage its access.</div>:
    <><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><h2 className="font-bold text-slate-900">{selected.full_name}</h2><p className="text-xs text-slate-500">{selected.email} • {roleLabel(selected.role)}</p></div>{can('user_management.edit')&&selected.id!==user.id&&<button onClick={()=>setActive(selected)} className={'px-3 py-2 rounded-lg text-xs font-semibold '+(selected.is_active?'bg-rose-50 text-rose-700':'bg-emerald-50 text-emerald-700')}>{selected.is_active?'Disable Account':'Enable Account'}</button>}</div><div className="mt-4 flex flex-wrap items-center gap-3"><label className="text-sm font-medium">ERP role<select disabled={selected.id===user.id||!can('user_management.edit')} value={roleChoice} onChange={e=>setRoleChoice(e.target.value)} className="ml-3 rounded-lg border px-3 py-2">{roles.filter(r=>['OWNER','SUPER_ADMIN'].includes(user.role)||!['OWNER','SUPER_ADMIN','ADMIN'].includes(r)||r===selected.role).map(r=><option key={r} value={r}>{roleLabel(r)}</option>)}</select></label><button disabled={selected.id===user.id||!can('user_management.edit')||roleChoice===selected.role} onClick={async()=>{setError('');try{const {data}=await api.put('/users/'+selected.id,{role:roleChoice});await selectUser(data);await load();}catch(err){setError(failure(err,'Unable to update role.'));}}} className="rounded-lg border px-3 py-2 text-sm">Save role</button><span className="text-xs text-slate-500">New and reset accounts must change their temporary password before using ERP.</span></div>
    {can('user_management.edit')&&selected.id!==user.id&&<div key={selected.id} className="mt-4 space-y-3 text-sm">
      <details><summary className="cursor-pointer font-semibold">Edit contact details</summary>
        <form onSubmit={e=>saveDetails(e)} className="mt-3 flex flex-wrap items-end gap-3">
          <label>Name<input name="full_name" required minLength={2} maxLength={150} className="block rounded-lg border p-2" defaultValue={selected.full_name}/></label>
          <label>Mobile<input name="phone_number" type="tel" className="block rounded-lg border p-2" defaultValue={selected.phone_number||''}/></label>
          <button disabled={Boolean(saving)} className="rounded-lg bg-teal-800 p-2 text-white">Save details</button>
        </form>
      </details>
      <details onToggle={e=>{if(!e.currentTarget.open)e.currentTarget.querySelector('form').reset();}}><summary className="cursor-pointer font-semibold">Reset password</summary>
        <form onSubmit={e=>saveDetails(e,true)} className="mt-3 flex flex-wrap items-end gap-3">
          <label>Temporary password (12–72 characters)<input type="password" autoComplete="new-password" name="new_password" minLength={12} maxLength={72} required className="block rounded-lg border p-2"/></label>
          <button disabled={Boolean(saving)} className="rounded-lg bg-teal-800 p-2 text-white">Set temporary password</button>
        </form>
      </details>
    </div>}
    {revision&&can('user_management.edit')&&operational.length>0&&!(selected.role==='OWNER'&&selected.is_superuser)&&
      <div className="my-4 rounded-lg bg-slate-50 p-4 text-sm">
        <p>Additional operational views available for this role: {operational.map(key=>key.split('.')[0]).join(', ')}.</p>
        <button disabled={Boolean(saving)} onClick={grantViews} className="mt-2 font-semibold text-teal-800">Select all listed views</button>
      </div>}
    <details className="mt-5"><summary className="cursor-pointer font-semibold">Custom permissions (optional)</summary><p className="mt-2 text-sm text-slate-500">Use the departmental role for standard access. Edit exceptions here and save them together.</p><div className="mt-3 overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-slate-200"><th className="text-left py-2">Module</th>{actions.map(a=><th key={a} className="text-center text-[10px] uppercase text-slate-400">{a}</th>)}</tr></thead><tbody>{modules.map(m=><tr key={m} className="border-b border-slate-100"><td className="py-3 font-semibold text-slate-700">{m==='owner'?'management':m.replace('_',' ')}</td>{actions.map(a=>{const k=m+'.'+a;return <td key={k} className="text-center"><button aria-label={`${m} ${a}`} title={supported[k]===false?'Unavailable for this role':''} disabled={!revision||Boolean(saving)||supported[k]===false||!can('user_management.edit')||(selected.role==='OWNER'&&selected.is_superuser)} onClick={()=>toggle(k)} className={'w-7 h-7 rounded-md border text-xs font-bold '+(permissions[k]?'bg-teal-600 text-white border-teal-600':'bg-white text-slate-300 border-slate-200')}>{permissions[k]?'✓':'—'}</button></td>})}</tr>)}</tbody></table></div>
    <div className="mt-3 flex items-center gap-3"><button disabled={!Object.keys(changes).length||Boolean(saving)} onClick={saveAccess} className="rounded-lg bg-teal-700 px-4 py-2 text-sm text-white disabled:opacity-50">{saving?'Saving…':'Save access'}</button><button disabled={Boolean(saving)} onClick={()=>selectUser(selected)} className="rounded-lg border px-4 py-2 text-sm">Reload saved access</button><span role="status" className="text-sm text-teal-700">{success|| (Object.keys(changes).length?'Unsaved changes':'')}</span></div></details>
    <p className="text-[11px] text-slate-400 mt-4">Saved permissions override role defaults. Management retains full business access. Individual permissions define each account’s working capacity.</p></>}
   </div>
  </div>
 </div></MainLayout>
}