import { useState } from 'react';
import { roleLabel } from '../utils/roleLabels';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import MainLayout from '../layouts/MainLayout';

export default function AccountSettings() {
  const { user, logout, applyProfile } = useAuth();
  const [name,setName] = useState(user?.full_name || '');
  const [busy,setBusy] = useState(false);
  async function saveName(event){
    event.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      const {data}=await api.patch('/auth/me/profile',{full_name:name,previous_name:user.full_name});
      applyProfile(data); setName(data.full_name); setMessage('Profile updated.');
    } catch {setError('Unable to update your name. Check your details and refresh if your profile changed.');}
    finally {setBusy(false);}
  }
  const [form, setForm] = useState({ current_password:'', new_password:'', confirm:'' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const update = e => setForm(f => ({...f, [e.target.name]:e.target.value}));
  async function submit(e){
    e.preventDefault(); setMessage(''); setError('');
    if(form.new_password.length < 12) return setError('New password must be at least 12 characters.');
    if(form.new_password !== form.confirm) return setError('New passwords do not match.');
    try { await api.post('/auth/change-password',{current_password:form.current_password,new_password:form.new_password}); setMessage('Password changed. Sign in again with your new password.'); localStorage.removeItem('destinlane_access_token'); setForm({current_password:'',new_password:'',confirm:''}); }
    catch(err){ setError(err?.response?.data?.detail || 'Unable to change password.'); }
  }
  return <MainLayout><div className="max-w-xl"><h1 className="text-2xl font-bold text-slate-950">Account</h1><p className="mt-1 text-sm text-slate-500">{user?.must_change_password?'Change your temporary password before using the ERP.':'Manage your DestinLane Portal credentials.'}</p><div className="mt-6 bg-white border border-slate-200 rounded-2xl p-6"><div className="mb-6"><p className="text-sm font-semibold text-slate-900">{user?.full_name}</p><p className="text-xs text-slate-500 mt-1">{user?.login_id} · {user?.designation || roleLabel(user?.role)}</p></div>
    {user?.designation && !user.must_change_password && <form onSubmit={saveName} className="mb-6 border-b pb-5">
      <label className="block text-sm">Display name<input required minLength={2} maxLength={150} disabled={busy} className="mt-1 block w-full rounded-lg border p-2" value={name} onChange={e=>setName(e.target.value)}/></label>
      <button disabled={busy || name.trim()===user.full_name} className="mt-2 text-sm font-semibold text-teal-800 disabled:opacity-50">Save name</button>
    </form>}
    <form onSubmit={submit} className="space-y-4"><input name="current_password" type="password" value={form.current_password} onChange={update} placeholder="Current password" required className="w-full h-11 px-3 rounded-xl border border-slate-300"/><input name="new_password" type="password" value={form.new_password} onChange={update} placeholder="New password (12+ characters)" required className="w-full h-11 px-3 rounded-xl border border-slate-300"/><input name="confirm" type="password" value={form.confirm} onChange={update} placeholder="Confirm new password" required className="w-full h-11 px-3 rounded-xl border border-slate-300"/>{error&&<p className="text-sm text-rose-600">{error}</p>}{message&&<div><p className="text-sm text-emerald-600">{message}</p><button type="button" onClick={logout} className="mt-3 text-sm font-semibold text-teal-700">Sign in again</button></div>}<button className="h-11 px-5 rounded-xl bg-slate-950 text-white text-sm font-semibold">Change password</button></form><button onClick={logout} className="mt-5 text-sm text-rose-600">Sign out</button></div></div></MainLayout>;
}
