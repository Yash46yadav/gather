import React,{useState} from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { api,Brand,ErrorBox,Field,ImageInput,Loading,Shell,useData } from './ui.jsx';
import { Dashboard } from './dashboard.jsx';
import { EventEditor } from './editor.jsx';
import { ManageEvent } from './manage.jsx';
import { AdminLogin,AdminPanel } from './admin.jsx';
import { PublicPage,TicketPage } from './public.jsx';
import './styles.css';
import './soft-ui.css';

function Auth({signup}) {
  const [data,setData] = useState({name:'',email:'',phone:'',password:'',description:'',logo:''});
  const [show,setShow] = useState(false);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [uploading,setUploading] = useState(false);
  const update=(key,value)=>setData(old=>({...old,[key]:value}));
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(signup?'/auth/signup':'/auth/login',{method:'POST',body:signup?data:{email:data.email,password:data.password}});
      location.href='/';
    } catch (failure) {setError(failure.message);setBusy(false);}
  }
  return <div className="auth-layout">
    <aside className="auth-art"><Brand/><div className="auth-message"><h2>Bring people<br/>together.</h2><p>Create the event. Make it yours. Open the doors.</p></div><div className="auth-orbit" aria-hidden="true"/></aside>
    <main className="auth-main"><div className="auth-card"><div className="mobile-brand"><Brand/></div>
      <h1>{signup?'Create your workspace':'Welcome back'}</h1><p>{signup?'Set up an organizer account to create your first event.':'Sign in to manage your organization’s events.'}</p>
      <ErrorBox message={error}/>
      <form onSubmit={submit}>
        {signup && <Field label="Organization name *"><input required autoComplete="organization" maxLength={200} value={data.name} onChange={e=>update('name',e.target.value)}/></Field>}
        <Field label="Email *"><input required type="email" autoComplete="email" maxLength={254} value={data.email} onChange={e=>update('email',e.target.value)}/></Field>
        {signup && <Field label="Phone *"><input required type="tel" autoComplete="tel" maxLength={25} value={data.phone} onChange={e=>update('phone',e.target.value)}/></Field>}
        <Field label="Password *" hint={signup?'Use at least 10 characters.':undefined}><div className="password-control"><input required type={show?'text':'password'} autoComplete={signup?'new-password':'current-password'} minLength={signup?10:1} maxLength={128} value={data.password} onChange={e=>update('password',e.target.value)}/>
          <button type="button" className="icon-btn" aria-label={show?'Hide password':'Show password'} aria-pressed={show} onClick={()=>setShow(!show)}>{show?<EyeOff size={19}/>:<Eye size={19}/>}</button></div></Field>
        {signup && <><Field label="Organization description *"><textarea required maxLength={3000} value={data.description} onChange={e=>update('description',e.target.value)}/></Field>
          <ImageInput signup label="Organization logo" value={data.logo} onChange={value=>update('logo',value)} onError={setError} onBusy={setUploading}/></>}
        <button className="button primary wide" disabled={busy||uploading}>{busy?<><span className="spinner"/> Please wait…</>:<>{signup?'Create account':'Sign in'} <ArrowRight size={17}/></>}</button>
      </form>
      <p>{signup?'Already have an account?':'New to Gather?'} <a href={signup?'/login':'/signup'}>{signup?'Sign in':'Create an account'}</a></p>
    </div></main>
  </div>;
}
function Workspace({path}) {
  const {data:org,error,reload} = useData('/auth/me');
  if (error?.status===401) {location.replace('/login');return <Loading label="Opening sign-in…"/>;}
  if (error) return <main className="standalone"><ErrorBox message={error.message}/><button className="button" onClick={reload}>Retry</button></main>;
  if (!org) return <main className="standalone"><Loading label="Loading workspace…"/></main>;
  const match = path.match(/^\/events\/([a-z0-9-]+)(\/edit)?$/i);
  let content;
  if (path==='/' || path==='/events') content=<Dashboard org={org} eventsOnly={path==='/events'}/>;
  else if (path==='/events/new') content=<EventEditor org={org}/>;
  else if (match?.[2]) content=<EventEditor org={org} id={match[1]}/>;
  else if (match) content=<ManageEvent id={match[1]}/>;
  else content=<><h1>Page unavailable</h1><a href="/">Return to the workspace</a></>;
  return <Shell org={org}>{content}</Shell>;
}
const path = location.pathname.replace(/\/$/,'') || '/';
const ticket = path.match(/^\/event\/([a-z0-9-]+)\/ticket\/([a-f0-9-]+)$/i);
const event = path.match(/^\/event\/([a-z0-9-]+)$/i);
let screen;
if (ticket) screen=<TicketPage slug={ticket[1]} id={ticket[2]}/>;
else if (event) screen=<PublicPage slug={event[1]}/>;
else if (path==='/admin/login') screen=<AdminLogin/>;
else if (path==='/admin') screen=<AdminPanel/>;
else if (path==='/login'||path==='/signup') screen=<Auth signup={path==='/signup'}/>;
else screen=<Workspace path={path}/>;
createRoot(document.getElementById('root')).render(screen);
