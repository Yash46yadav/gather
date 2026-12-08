import React, { useEffect, useRef, useState } from 'react';
import { Aperture, ArrowDownRight, CalendarDays, CircleAlert, LayoutDashboard, LogOut, Plus, UploadCloud, X } from 'lucide-react';

export async function api(path, { method = 'GET', body } = {}) {
  const multipart = body instanceof FormData;
  const response = await fetch('/api'+path,{
    method, headers:{'X-Gather-Request':'1',...(body && !multipart ? {'Content-Type':'application/json'} : {})},
    body: multipart ? body : body ? JSON.stringify(body) : undefined
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw Object.assign(new Error(data.message || 'The server could not complete the request.'),data,{status:response.status});
  }
  return response.status === 204 ? null : response.json();
}
export function useData(path) {
  const [state,setState] = useState({});
  const [revision,refresh] = useState(0);
  useEffect(() => {
    let active = true;
    setState({ loading:true });
    api(path).then(data => { if (active) setState({data}); },error => { if (active) setState({error}); });
    return () => { active = false; };
  },[path,revision]);
  return {...state,reload:() => refresh(value => value+1)};
}
export const formatDate = value => !value ? 'To be announced' : new Intl.DateTimeFormat('en-IN',{dateStyle:'medium'}).format(new Date(value));
export const formatTime = value => !value ? 'To be announced' : new Intl.DateTimeFormat('en-IN',{hour:'numeric',minute:'2-digit'}).format(new Date(value));
export const statusName = status => ({published:'Published',draft:'Draft',cancelled:'Cancelled'})[status] ?? status;
export const statusClass = status => status?.toLowerCase() ?? '';
export function Brand() {
  return <a href="/" className="brand"><span className="brand-mark"><Aperture size={21}/></span> Gather<span className="brand-period">.</span></a>;
}
export function Shell({org,children}) {
  const path = location.pathname;
  const [error,setError] = useState('');
  async function logout() {
    try { await api('/auth/logout',{method:'POST'}); location.href='/login'; }
    catch (failure) { setError(failure.message); }
  }
  return <div className="app-shell">
    <aside className="sidebar">
      <Brand/>
      <div className="side-label">Workspace</div>
      <nav aria-label="Workspace menu">
        <a className={path==='/'?'active':''} href="/"><LayoutDashboard size={17}/> Overview</a>
        <a className={path.startsWith('/events')?'active':''} href="/events"><CalendarDays size={17}/> Events</a>
      </nav>
      <div className="account">
        <div className="avatar">{org.logo?<img src={org.logo} alt=""/>:org.name.slice(0,2).toUpperCase()}</div>
        <div className="account-name"><strong>{org.name}</strong><span>Organizer</span></div>
        <button className="icon-btn" onClick={logout} aria-label="Sign out"><LogOut size={17}/></button>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar"><span>{path==='/'?'Workspace overview':'Event workspace'}</span><a href="/events/new" className="button primary"><Plus size={17}/> New event</a></header>
      <main className="content"><ErrorBox message={error}/>{children}</main>
    </div>
  </div>;
}
export function ErrorBox({message}) {
  if (!message) return null;
  return <div className="error-box" role="alert"><CircleAlert size={18}/><span>{message}</span></div>;
}
export function Loading({label='Loading content…'}) {
  return <div role="status" className="skeletons"><span className="sr-only">{label}</span><div/><div/><div/></div>;
}
export function Empty({title,description,children}) {
  return <div className="empty"><span className="empty-icon"><ArrowDownRight size={22}/></span><h3>{title}</h3><p>{description}</p>{children}</div>;
}
export function Field({label,hint,children}) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
export function ImageInput({label,value,onChange,onError,signup=false,onBusy}) {
  const [busy,setBusy] = useState(false);
  async function upload(event) {
    const image = event.target.files?.[0];
    event.target.value = '';
    if (!image) return;
    setBusy(true);
    onBusy?.(true);
    try {
      const body = new FormData();
      body.set('image',image);
      const {url} = await api('/media'+(signup?'?purpose=signup':''),{method:'POST',body});
      onChange(url);
    } catch (failure) { onError(failure.message); }
    finally { setBusy(false); onBusy?.(false); }
  }
  return <div className="image-control">
    <label className="upload"><UploadCloud size={18}/><span>{busy?'Uploading…':value?`Replace ${label.toLowerCase()}`:label}</span><input aria-label={label} type="file" onChange={upload} accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy}/></label>
    {value && <><img src={value} alt="Uploaded preview"/><button type="button" className="icon-btn" onClick={() => onChange('')} aria-label={`Remove ${label.toLowerCase()}`}><X size={17}/></button></>}
  </div>;
}
export function Dialog({title,children,onClose}) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); },[]);
  return <dialog ref={dialog} className="dialog" onCancel={event => {event.preventDefault();onClose();}} aria-label={title}>
    <div className="section-heading"><h2>{title}</h2><button autoFocus className="icon-btn" aria-label="Close dialog" onClick={onClose}><X size={20}/></button></div>
    {children}
  </dialog>;
}
