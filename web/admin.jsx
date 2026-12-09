import React,{useState} from 'react';
import { Flag,LogOut,ShieldCheck,Ticket,Users } from 'lucide-react';
import { api,Brand,Dialog,Empty,ErrorBox,Field,formatDate,Loading,statusName,useData } from './ui.jsx';

export function AdminLogin() {
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  async function signIn(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await api('/auth/admin/login',{method:'POST',body:{email,password}});
      location.href='/admin';
    } catch (error) {
      setMessage(error.message);
      setBusy(false);
    }
  }
  return <main className="standalone admin-login">
    <Brand/>
    <div className="editor-panel">
      <h1>Administrator sign in</h1>
      <p>Manage organizations, event visibility, and reports.</p>
      <ErrorBox message={message}/>
      <form className="report-form" onSubmit={signIn}>
        <Field label="Admin email"><input required type="email" autoComplete="email" value={email} onChange={event=>setEmail(event.target.value)}/></Field>
        <Field label="Password"><input required type="password" autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)}/></Field>
        <button className="button primary" disabled={busy}>{busy?'Signing in…':'Sign in as administrator'}</button>
      </form>
    </div>
  </main>;
}

export function AdminPanel() {
  const {data,error,loading,reload}=useData('/admin');
  const [tab,setTab]=useState('Reports');
  const [pending,setPending]=useState(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [failure,setFailure]=useState('');
  async function change(path,body,label) {
    setBusy(true);
    setFailure('');
    setMessage('');
    try {
      await api('/admin'+path,{method:'PATCH',body});
      setPending(null);
      setMessage(label);
      reload();
    } catch (error) {
      setPending(null);
      setFailure(error.message);
    } finally {setBusy(false);}
  }
  async function signOut() {
    try {await api('/auth/logout',{method:'POST'});location.href='/admin/login';}
    catch (error) {setFailure(error.message);}
  }
  if (error?.status===401) {
    location.replace('/admin/login');
    return <Loading label="Opening admin sign-in…"/>;
  }
  return <div className="public-shell admin-shell">
    <header className="public-top admin-top"><Brand/><button className="button" onClick={signOut}><LogOut size={16}/> Sign out</button></header>
    <main>
      <div className="page-heading"><h1>Platform administration</h1><p>Review reports and manage access across Gather.</p></div>
      <ErrorBox message={failure || error?.message}/>
      {error && <button className="button" onClick={reload}>Retry</button>}
      {message && <p className="success-note" role="status"><ShieldCheck size={18}/>{message}</p>}
      {loading && <Loading/>}
      {data && <>
        <div className="stats">
          {[[Users,'Organizations',data.organizations.length],[Flag,'Open reports',data.reports.length],[Ticket,'Total registrations',data.registrations]].map(([Icon,label,count])=>
            <div className="stat" key={label}><span className="stat-icon"><Icon size={19}/></span><span>{label}</span><strong>{count}</strong></div>)}
        </div>
        <div className="section-heading"><h2>{tab}</h2><div className="segments" aria-label="Administration view">
          <span className="segment-marker" style={{'--segment':['Reports','Events','Organizations'].indexOf(tab)}}/>
          {['Reports','Events','Organizations'].map(label=><button key={label} aria-pressed={tab===label} onClick={()=>setTab(label)}>{label}</button>)}
        </div></div>
        {tab==='Reports' && (data.reports.length?<div className="admin-reports">{data.reports.map(report=>
          <article className="builder-item" key={report.id}><h3>{report.title}</h3>
            <p>{report.reason}</p><small>{formatDate(report.created_at)}</small>
            <div className="inline"><button className="button" disabled={busy} onClick={()=>change('/reports/'+report.id+'/dismiss',undefined,'Report dismissed.')}>Dismiss report</button>
              <button className="button danger-text" disabled={busy} onClick={()=>setPending({title:'Take down '+report.title+'?',description:'The public event page will be unavailable and open reports for this event will be resolved.',path:'/events/'+report.event_id,body:{moderated:true},message:'Event taken down.'})}>Take down event</button></div>
          </article>)}</div>:<Empty title="No open reports" description="Visitor reports will appear here."/>)}
        {tab==='Events' && (data.events.length?<div className="table-wrap"><table><thead><tr><th>Event</th><th>Organization</th><th>Status</th><th>Open reports</th><th>Action</th></tr></thead><tbody>
          {data.events.map(event=><tr key={event.id}><td>{event.title}</td><td>{event.organizer}</td><td>{event.moderated?'Taken down':!event.active?'Organization suspended':statusName(event.status)}</td><td>{event.reports}</td><td>
            <button className="button" disabled={busy} onClick={()=>setPending({title:(event.moderated?'Restore ':'Take down ')+event.title+'?',description:event.moderated?'The event will return to its organizer-controlled visibility.':'The public event page will be unavailable.',path:'/events/'+event.id,body:{moderated:!event.moderated},message:event.moderated?'Event restored.':'Event taken down.'})}>{event.moderated?'Restore':'Take down'}</button>
          </td></tr>)}</tbody></table></div>:<Empty title="No events" description="Events created by organizers will appear here."/>)}
        {tab==='Organizations' && (data.organizations.length?<div className="table-wrap"><table><thead><tr><th>Organization</th><th>Email</th><th>Status</th><th>Action</th></tr></thead><tbody>
          {data.organizations.map(org=><tr key={org.id}><td>{org.name}</td><td>{org.email}</td><td>{org.active?'Active':'Suspended'}</td><td>
            <button className="button" disabled={busy} onClick={()=>setPending({title:(org.active?'Suspend ':'Reactivate ')+org.name+'?',description:org.active?'Active sessions will end and this organization’s public events will be unavailable.':'The organization can sign in and manage its events again.',path:'/organizations/'+org.id,body:{active:!org.active},message:org.active?'Organization suspended.':'Organization reactivated.'})}>{org.active?'Suspend':'Reactivate'}</button>
          </td></tr>)}</tbody></table></div>:<Empty title="No organizations" description="Organizer accounts will appear here after signup."/>)}
      </>}
      {pending && <Dialog title={pending.title} onClose={()=>{if(!busy) setPending(null);}}>
        <p>{pending.description}</p><div className="inline dialog-actions">
          <button className="button" disabled={busy} onClick={()=>setPending(null)}>Cancel</button>
          <button className="button primary" disabled={busy} onClick={()=>change(pending.path,pending.body,pending.message)}>{busy?'Saving…':'Confirm'}</button>
        </div>
      </Dialog>}
    </main>
  </div>;
}
