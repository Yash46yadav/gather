import React, { useState } from 'react';
import { ArrowRight, CalendarDays, CalendarCheck2, Clock3, Plus, Users } from 'lucide-react';
import { Empty,ErrorBox,Loading,formatDate,statusClass,statusName,useData } from './ui.jsx';

function EventCard({event}) {
  return <a className="event-card" href={'/events/'+event.id}>
    <div className={`event-cover ${event.status}`} style={event.banner?{backgroundImage:`url(${event.banner})`}:undefined}>
      {!event.banner && <span className="cover-art" aria-hidden="true"/>}
      <span className={'badge '+statusClass(event.status)}>{statusName(event.status)}</span>
    </div>
    <div className="event-body"><span className="category">{event.category}</span><h3>{event.title}</h3>
      <div className="event-meta"><span><CalendarDays size={15}/>{formatDate(event.starts_at)}</span><span><Users size={15}/>{event.registered}</span><ArrowRight size={17} className="event-arrow"/></div>
    </div>
  </a>;
}
export function Dashboard({org,eventsOnly}) {
  const { data,error,loading,reload } = useData('/events');
  const [filter,setFilter] = useState('Upcoming');
  const events = data?.events ?? [];
  const upcoming = events.filter(event => +new Date(event.ends_at)>Date.now());
  const past = events.filter(event => +new Date(event.ends_at)<=Date.now());
  const active = upcoming.filter(event => event.status==='published' && !event.manually_closed && !event.moderated);
  const visible = filter==='Upcoming'?upcoming:filter==='Past'?[...past].reverse():events;
  return <>
    <div className="page-heading">
      <div className="eyebrow"><span/> ORGANIZER WORKSPACE</div>
      <h1>{eventsOnly?'Your events':'Event overview'}</h1>
      <p>{eventsOnly?'Create, publish, and manage events for your organization.':`Here's what's happening at ${org.name}.`}</p>
    </div>
    {error && <><ErrorBox message={error.message}/><button className="button" onClick={reload}>Retry</button></>}
    {loading && <Loading/>}
    {data && <>
      {!eventsOnly && <div className="stats">
        {[[CalendarDays,'Total events',events.length],[CalendarCheck2,'Active events',active.length],[Users,'Total registrations',events.reduce((sum,item)=>sum+item.registered,0)]].map(([Icon,label,count]) => <div className="stat" key={label}><span className="stat-icon"><Icon size={19}/></span><span>{label}</span><strong>{count}</strong></div>)}
      </div>}
      <section>
        <div className="section-heading"><h2>{eventsOnly?'All events':'Your events'}</h2><div className="segments" aria-label="Filter events">
          <span className="segment-marker" style={{'--segment':['Upcoming','Past','All'].indexOf(filter)}}/>
          {['Upcoming','Past','All'].map(label => <button key={label} aria-pressed={filter===label} onClick={() => setFilter(label)}>{label}</button>)}
        </div></div>
        {visible.length ? <div className="event-grid">{visible.map(event => <EventCard key={event.id} event={event}/>)}</div> :
          <Empty title={`No ${filter==='All'?'':filter.toLowerCase()+' '}events yet`} description="Events you create will appear here."><a className="button primary" href="/events/new"><Plus size={16}/> Create event</a></Empty>}
      </section>
      {!eventsOnly && <section className="recent">
        <div className="section-heading"><h2>Recent registrations</h2><Clock3 size={18}/></div>
        {data.recent.length?<div className="table-wrap"><table><thead><tr><th>Participant</th><th>Event</th><th>Registered</th></tr></thead><tbody>
          {data.recent.map(item => <tr key={item.id}><td><strong>{item.participant_name || item.email}</strong><span className="subtle">{item.participant_name && item.email}</span></td><td><a href={`/events/${item.event_id}#participants`}>{item.title}</a></td><td>{formatDate(item.created_at)}</td></tr>)}
        </tbody></table></div>:<Empty title="No registrations yet" description="New participants will appear here after registering."/>}
      </section>}
    </>}
  </>;
}
