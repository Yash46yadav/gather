import React,{useEffect,useState} from 'react';
import { ArrowLeft, ArrowUpRight, CalendarDays, Check, ChevronLeft, ChevronRight, CircleStop, Download, Edit3, Link2, Search, Ticket, Users } from 'lucide-react';
import { RegistrationTrend } from './registration-trend.jsx';
import { api,Dialog,Empty,ErrorBox,Field,formatDate,formatTime,Loading,statusClass,statusName,useData } from './ui.jsx';

const confirmActions = {delete:'Delete this event?',cancel:'Cancel this event?',unpublish:'Unpublish this event?'};
function Participants({event}) {
  const [input,setInput] = useState('');
  const [query,setQuery] = useState('');
  const [ticket,setTicket] = useState('');
  const [from,setFrom] = useState('');
  const [to,setTo] = useState('');
  const [page,setPage] = useState(1);
  const [participant,setParticipant] = useState(null);
  const params = new URLSearchParams();
  if (query) params.set('q',query);
  if (ticket) params.set('ticket',ticket);
  if (from) params.set('from',from);
  if (to) params.set('to',to);
  const exportParams = new URLSearchParams(params);
  exportParams.set('format','csv');
  params.set('page',page);
  const path = '/events/'+event.id+'/participants?';
  const {data,error,loading,reload} = useData(path+params);
  return <section id="participants">
    <div className="section-heading"><h2>Participants</h2><a className="button" href={'/api'+path+exportParams}><Download size={17}/> Export CSV</a></div>
    <div className="participant-filters">
      <form onSubmit={e=>{e.preventDefault();setQuery(input.trim());setPage(1);}}>
        <Field label="Search participants"><div className="search-box"><Search size={17}/><input placeholder="Name, email or phone" value={input} onChange={e=>{setInput(e.target.value);if (!e.target.value) {setQuery('');setPage(1);}}}/><button type="submit" className="text-button">Search</button></div></Field>
      </form>
      <Field label="Ticket"><select value={ticket} onChange={e=>{setTicket(e.target.value);setPage(1);}}><option value="">All tickets</option>{event.tickets.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      <Field label="From (UTC)"><input type="date" value={from} onChange={e=>{setFrom(e.target.value);setPage(1);}}/></Field>
      <Field label="To (UTC)"><input type="date" value={to} onChange={e=>{setTo(e.target.value);setPage(1);}}/></Field>
    </div>
    {error && <><ErrorBox message={error.message}/><button className="button" onClick={reload}>Retry</button></>}
    {loading && <Loading label="Loading participants…"/>}
    {data && (data.total?<><div className="table-wrap"><table><thead><tr><th>Participant</th><th>Ticket</th><th>Registered</th><th>Details</th></tr></thead><tbody>
      {data.rows.map(row=><tr key={row.id}><td><strong>{row.participant_name || row.email}</strong>{row.participant_name && <span className="subtle">{row.email}</span>}</td><td>{row.ticket}</td><td>{formatDate(row.created_at)}</td><td><button className="text-button" onClick={()=>setParticipant(row)}>View details</button></td></tr>)}
    </tbody></table></div><div className="pagination"><span>{data.total} participant{data.total===1?'':'s'}</span><button className="icon-btn" disabled={page<=1} onClick={()=>setPage(page-1)} aria-label="Previous page"><ChevronLeft size={18}/></button><span>Page {page}</span><button className="icon-btn" disabled={page*20>=data.total} onClick={()=>setPage(page+1)} aria-label="Next page"><ChevronRight size={18}/></button></div></>:
      <Empty title="No participants found" description="New registrations will appear here. Adjust your filters to broaden the results."/>)}
    {participant && <Dialog title="Participant details" onClose={()=>setParticipant(null)}><dl className="answers">
      {[['Registration ID',participant.id],['Email',participant.email],['Ticket',participant.ticket],['Registered',formatDate(participant.created_at)+' '+formatTime(participant.created_at)],...participant.answers.map(answer=>[answer.label,answer.type==='file upload'
        ? <a className="text-button" href={`/api/events/${event.id}/participants/${participant.id}/files/${answer.id}`}><Download size={15}/> {answer.value}</a>
        : Array.isArray(answer.value)?answer.value.join(', '):answer.value])].map(([label,value],index)=><div key={index}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl></Dialog>}
  </section>;
}
export function ManageEvent({id}) {
  const {data:event,error,loading,reload} = useData('/events/'+id);
  const [action,setAction] = useState('');
  const [message,setMessage] = useState(new URLSearchParams(location.search).has('saved')?'Event saved.':'');
  const [failure,setFailure] = useState('');
  const [busy,setBusy] = useState(false);
  const [copied,setCopied] = useState(false);
  useEffect(()=>{
    if (!copied) return;
    const timer=setTimeout(()=>setCopied(false),2000);
    return ()=>clearTimeout(timer);
  },[copied]);
  if (!event) return error?<><ErrorBox message={error.message}/><button className="button" onClick={reload}>Retry</button></>:<Loading/>;
  const publicPath='/event/'+event.slug;
  async function run(next) {
    setAction('');
    setBusy(true);
    setFailure('');
    setMessage('');
    try {
      await api('/events/'+id+(next==='delete'?'':'/status'),next==='delete'?{method:'DELETE'}:{method:'PATCH',body:{action:next}});
      if (next==='delete') {location.href='/events';return;}
      setMessage(({publish:'Event published.',unpublish:'Event unpublished.',close:'Registration closed.',reopen:'Manual registration closure removed.',cancel:'Event cancelled.'})[next]);
      reload();
    } catch (error) {setFailure(error.message);}
    finally {setBusy(false);}
  }
  async function copy() {
    try {await navigator.clipboard.writeText(new URL(publicPath,location.origin).href);setCopied(true);}
    catch {setFailure('Could not copy. Open the public page and copy its address.');}
  }
  const live = event.status!=='draft' && !event.moderated;
  return <>
    <a className="back-link" href="/events"><ArrowLeft size={16}/> All events</a>
    <div className="section-heading manage-heading"><div className="page-heading"><span className={'badge '+statusClass(event.status)}>{statusName(event.status)}</span>
      <h1>{event.title}</h1><p><CalendarDays size={16}/> {formatDate(event.startsAt)} · {event.category}</p></div><a className="button" href={'/events/'+id+'/edit'}><Edit3 size={17}/> Edit event</a></div>
    {message && <div className="success-note" role="status"><Check size={17}/>{message}</div>}
    <ErrorBox message={failure}/>
    <div className="publish-panel">
      <div><strong>{event.moderated?'Event taken down':live?'Public event link':'Publish your event'}</strong><p>{event.moderated?'Contact the platform administrator to restore public access.':live?(event.reason || 'Registration is open.'):'Publish when you’re ready to share the landing page.'}</p>
      {live && <a href={publicPath} target="_blank" rel="noreferrer">{publicPath} <ArrowUpRight size={15}/></a>}</div>
      <div className="inline">
        {live && <button className="button copy-button" onClick={copy}>{copied?<Check size={17}/>:<Link2 size={17}/>} {copied?'Copied':'Copy link'}</button>}
        {event.status==='draft' && !event.moderated && <button className="button primary" disabled={busy||loading} onClick={()=>run('publish')}>{busy?'Publishing…':'Publish event'}</button>}
        {event.status==='published' && <button className="button" disabled={busy||loading} onClick={()=>setAction('unpublish')}>Unpublish</button>}
      </div>
    </div>
    <div className="stats">
      <div className="stat"><span className="stat-icon"><Users size={20}/></span><span>Total registrations</span><strong>{event.registered}</strong></div>
      <div className="stat"><span className="stat-icon"><Ticket size={20}/></span><span>Seats remaining</span><strong>{event.remaining}</strong></div>
    </div>
    <section className="capacity-section"><div className="section-heading"><h2>Ticket capacity</h2></div><div className="ticket-stats">{event.tickets.map(ticket=><div key={ticket.id}><div><strong>{ticket.name}</strong><span>{ticket.registered} / {ticket.quantity} registered · {ticket.remaining} left</span></div><progress aria-label={ticket.name+' seats filled'} value={ticket.registered} max={ticket.quantity}/></div>)}</div></section>
    {event.trend?.length>0 && <RegistrationTrend days={event.trend}/>}
    <Participants event={event}/>
    <section className="action-panel"><h2>Event actions</h2><div className="inline">
      {event.status!=='cancelled' && <><button className="button" disabled={busy||loading} onClick={()=>run(event.manuallyClosed?'reopen':'close')}><CircleStop size={17}/>{event.manuallyClosed?'Reopen registration':'Close registration'}</button>
      <button className="button danger-text" disabled={busy||loading} onClick={()=>setAction('cancel')}>Cancel event</button></>}
      <button className="button danger-text" disabled={busy||loading||event.registered>0} onClick={()=>setAction('delete')}>Delete event</button>
    </div>{event.registered>0 && <p className="help">Events with participants can be cancelled while keeping their records.</p>}</section>
    {action && <Dialog title={confirmActions[action]} onClose={()=>setAction('')}><p>{action==='delete'?'This permanently removes the event.':action==='cancel'?'The public page will show that the event was cancelled.':'Visitors will lose access to the public page until you publish again.'}</p><div className="inline dialog-actions"><button className="button" onClick={()=>setAction('')}>Keep event</button><button className="button danger" onClick={()=>run(action)}>Confirm {action}</button></div></Dialog>}
  </>;
}
