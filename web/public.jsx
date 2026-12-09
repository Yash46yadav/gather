import React,{useState} from 'react';
import { ArrowRight, CalendarDays, Check, ChevronDown, Download, Flag, MapPin, Ticket } from 'lucide-react';
import { emailSchema, validateAnswers } from '../shared/schema.js';
import { Brand,Dialog,ErrorBox,Field,Loading,api,formatDate,formatTime,useData } from './ui.jsx';

export function Landing({event,children}) {
  const {page} = event;
  return <article className={'landing font-'+page.font.toLowerCase()+' template-'+(page.template || 'Classic').toLowerCase()} style={{'--event-accent':page.color}}>
    <div className="landing-hero" style={event.banner?{backgroundImage:`linear-gradient(100deg,#14182be8,#14182b89),url(${event.banner})`}:undefined}>
      {event.logo && <img className="event-logo" src={event.logo} alt="Event logo"/>}
      <div className="landing-label">{event.category} <span>·</span> {event.mode}</div>
      <h1>{page.heading || event.title || 'Your event title'}</h1>
      <p>{page.description || event.description || 'Your event description appears here.'}</p>
      <div className="landing-meta">
        <span><CalendarDays size={17}/>{formatDate(event.startsAt)} · {formatTime(event.startsAt)}–{formatTime(event.endsAt)}</span>
        <span><MapPin size={17}/>{event.venue || 'Venue to be announced'}</span>
      </div>
    </div>
    <div className="landing-columns">
      <div className="landing-content">
        {page.highlights.trim() && <section><h2>Highlights</h2><ul>{page.highlights.split('\n').filter(Boolean).map((line,index)=><li key={index}>{line}</li>)}</ul></section>}
        {page.sections.map(section => section.type==='FAQs'?<details key={section.id}><summary>{section.title}<ChevronDown size={17}/></summary><SectionContent section={section}/></details>:
          <section key={section.id}><h2>{section.title}</h2><SectionContent section={section}/></section>)}
        <footer className="event-contact"><strong>{event.organizer || 'Your organization'}</strong>{event.contact && <span>{event.contact}</span>}</footer>
      </div>
      <div className="landing-registration">{children}</div>
    </div>
  </article>;
}
function SectionContent({section}) {
  return <>{section.body && <p>{section.body}</p>}{section.image && <img src={section.image} alt={section.title}/>}</>;
}
function AnswerField({field,value,setValue,error,onFile,file}) {
  const detailsId = 'error-'+field.id;
  const attributes = {required:field.required, 'aria-invalid':Boolean(error),'aria-describedby':error?detailsId:undefined};
  const label = field.label + (field.required?' *':'');
  let control;
  if (field.type==='file upload') return <Field label={label} hint="PDF, PNG, or JPEG up to 2 MB. Your file is shared with the organizer.">
    <input {...attributes} type="file" accept="application/pdf,image/png,image/jpeg" onChange={event=>onFile(event.target.files?.[0])}/>
    {file && <small>Selected: {file.name}</small>}
    {error && <small id={detailsId} className="field-error">{error}</small>}
  </Field>;
  if (field.type==='radio' || field.type==='checkbox') {
    const radio = field.type==='radio';
    return <fieldset aria-describedby={error?detailsId:undefined}><legend>{label}</legend>{field.options.map(option =>
      <label key={option} className="choice"><input type={radio?'radio':'checkbox'} name={field.id} checked={radio?value===option:(value||[]).includes(option)}
        required={radio && field.required} onChange={event => setValue(radio?option:event.target.checked?[...(value||[]),option]:(value||[]).filter(item=>item!==option))}/>{option}</label>)}
      {error && <small id={detailsId} className="field-error">{error}</small>}</fieldset>;
  }
  if (field.type==='dropdown') control=<select {...attributes} value={value||''} onChange={event=>setValue(event.target.value)}><option value="">Choose an option</option>{field.options.map(item=><option key={item}>{item}</option>)}</select>;
  else if (field.type==='long text') control=<textarea {...attributes} value={value||''} onChange={event=>setValue(event.target.value)} maxLength={6000}/>;
  else control=<input {...attributes} type={{'short text':'text',phone:'tel'}[field.type]||field.type} step={field.type==='number'?'any':undefined}
    maxLength={{'short text':200,phone:25,email:254}[field.type]} value={value??''} onChange={event=>setValue(event.target.value)}/>;
  return <Field label={label}>{control}{error && <small id={detailsId} className="field-error">{error}</small>}</Field>;
}
export function Registration({event,preview=false,reload}) {
  const [answers,setAnswers] = useState({});
  const [files,setFiles] = useState(new Map());
  const [email,setEmail] = useState('');
  const [ticketId,setTicketId] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [details,setDetails] = useState({});
  const [receipt,setReceipt] = useState(null);
  async function register(submission) {
    submission.preventDefault();
    if (preview || busy) return;
    const next = validateAnswers(event.fields,answers,files).details;
    for (const [fieldId,file] of files) {
      if (file.size>2*1024*1024) next[fieldId]='The file must be 2 MB or smaller.';
    }
    if (!emailSchema.safeParse(email).success) next.email='Enter a valid email address.';
    if (!ticketId) next.ticket='Choose a ticket.';
    setDetails(next);
    if (Object.keys(next).length) { setError('Check the highlighted fields.'); return; }
    setError('');
    setBusy(true);
    try {
      const payload = {email,ticketId,answers};
      let body=payload;
      if (files.size) {
        body=new FormData();
        body.set('payload',JSON.stringify(payload));
        for (const [id,file] of files) body.set(id,file);
      }
      setReceipt(await api(`/public/events/${event.slug}/register`,{method:'POST',body}));
    }
    catch (failure) { setError(failure.message); setDetails(failure.details || {}); }
    finally { setBusy(false); }
  }
  if (receipt) return <div className="registration-card confirmation" role="status"><span className="success-icon"><Check size={26}/></span>
    <h2>You're registered</h2><p>{receipt.title} · {receipt.ticket}</p><p>A confirmation email is being sent to {receipt.email}.</p>
    <strong>Registration ID</strong><code>{receipt.id}</code>
    <a className="button primary" href={`/api/public/events/${event.slug}/tickets/${receipt.id}/download`}><Download size={17}/> Download QR ticket</a>
    <a className="button" href={`/event/${event.slug}/ticket/${receipt.id}`}>View verification page</a><a className="button" href={'/event/'+event.slug}>Back to event</a>
  </div>;
  return <section className="registration-card">
    <div className="ticket-heading"><span className="stat-icon"><Ticket size={20}/></span><span className="badge published">Free event</span></div>
    <h2>Reserve your seat</h2>
    <p>{preview?'Registration form preview':event.reason || `${event.remaining} seats available`}</p>
    {(!event.reason || preview) && <form onSubmit={register}>
      <fieldset><legend>Ticket category *</legend>
        {event.tickets.map(ticket => <label className="ticket-option" key={ticket.id}><input type="radio" name="ticket" checked={ticketId===ticket.id} onChange={()=>setTicketId(ticket.id)} disabled={!preview && !ticket.remaining} required={!preview}/><span>{ticket.name}<small>{(preview?ticket.quantity:ticket.remaining) || 'No'} left</small></span></label>)}
        {details.ticket && <small className="field-error">{details.ticket}</small>}
      </fieldset>
      <Field label="Confirmation email *"><input autoComplete="email" type="email" maxLength={254} required value={email} onChange={e=>setEmail(e.target.value)} aria-invalid={Boolean(details.email)}/>{details.email && <small className="field-error">{details.email}</small>}</Field>
      {event.fields.map(field=><AnswerField key={field.id} field={field} value={answers[field.id]} setValue={value=>setAnswers(old=>({...old,[field.id]:value}))} error={details[field.id]} file={files.get(field.id)} onFile={file=>setFiles(old=>{
        const next=new Map(old);
        if (file) next.set(field.id,file);
        else next.delete(field.id);
        return next;
      })}/>)}
      <ErrorBox message={error}/>
      {error && reload && <button type="button" className="text-button" onClick={reload}>Refresh availability</button>}
      <button disabled={busy||preview} className="button primary wide">{busy?<><span className="spinner"/> Registering…</>:<>Register for free <ArrowRight size={17}/></>}</button>
    </form>}
  </section>;
}
export function PublicPage({slug}) {
  const {data,error,loading,reload} = useData('/public/events/'+encodeURIComponent(slug));
  return <div className="public-shell"><header className="public-top"><Brand/></header>
    <main>{loading && <Loading/>}{error && <><ErrorBox message={error.message}/><button className="button" onClick={reload}>Try again</button></>}
      {data && <><Landing event={data}><Registration event={data} reload={reload}/></Landing><ReportEvent slug={data.slug}/></>}
    </main>
  </div>;
}

function ReportEvent({slug}) {
  const [open,setOpen]=useState(false);
  const [reason,setReason]=useState('');
  const [error,setError]=useState('');
  const [sent,setSent]=useState(false);
  const [busy,setBusy]=useState(false);
  async function report(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {await api(`/public/events/${slug}/report`,{method:'POST',body:{reason}});setSent(true);setOpen(false);}
    catch (failure) {setError(failure.message);}
    finally {setBusy(false);}
  }
  return <footer className="report-footer">
    {sent?<p role="status">Report sent to the platform administrator.</p>:<button className="text-button" onClick={()=>setOpen(true)}><Flag size={15}/> Report event</button>}
    {open && <Dialog title="Report this event" onClose={()=>setOpen(false)}><form className="report-form" onSubmit={report}>
      <ErrorBox message={error}/><Field label="Reason"><textarea required minLength={10} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></Field>
      <button className="button primary" disabled={busy}>{busy?'Sending…':'Send report'}</button>
    </form></Dialog>}
  </footer>;
}

export function TicketPage({slug,id}) {
  const path=`/public/events/${encodeURIComponent(slug)}/tickets/${encodeURIComponent(id)}`;
  const {data,error,loading}=useData(path);
  return <div className="public-shell"><header className="public-top"><Brand/></header><main className="registration-card ticket-verification">
    {loading && <Loading label="Verifying ticket…"/>}
    {error && <ErrorBox message={error.message}/>}
    {data && <>
      <span className={'badge '+(data.valid?'published':'cancelled')}>{data.valid?'Valid registration':'Cancelled ticket'}</span>
      <h1>{data.title}</h1>
      <p>{data.ticket} · {formatDate(data.starts_at)} · {formatTime(data.starts_at)}</p>
      <p>{data.venue}</p><p>Registration ID</p><code>{data.id}</code>
      {data.valid && <a className="button primary" href={'/api'+path+'/download'}><Download size={17}/> Download QR ticket</a>}
    </>}
    <a className="button" href={'/event/'+slug}>Back to event</a>
  </main></div>;
}
