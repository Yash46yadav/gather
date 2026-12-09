import React,{useRef,useState} from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Eye, GripVertical, Monitor, Plus, Smartphone, Trash2 } from 'lucide-react';
import { eventSchema, fieldTypes, choiceTypes, fonts, sectionTypes, templates } from '../shared/schema.js';
import { newEvent } from '../shared/sample.js';
import { Landing,Registration } from './public.jsx';
import { api,Dialog,ErrorBox,Field,ImageInput,Loading,useData } from './ui.jsx';

const steps = ['Event details','Landing page','Registration form','Tickets & dates'];
const move = (items,index,direction) => {
  const target = index+direction;
  if (target<0 || target>=items.length) return items;
  const copy=[...items];
  [copy[index],copy[target]]=[copy[target],copy[index]];
  return copy;
};
const localValue = date => {
  if (!date) return '';
  const value = new Date(date);
  return new Date(+value-value.getTimezoneOffset()*60000).toISOString().slice(0,16);
};
function DateInput({label,value,onChange}) {
  return <Field label={label}><input type="datetime-local" required value={localValue(value)} onChange={event=>onChange(event.target.value?new Date(event.target.value).toISOString():'')}/></Field>;
}
function Details({data,update,upload}) {
  return <>
    <div className="form-grid">
      <Field label="Event name *"><input required maxLength={200} autoFocus value={data.title} placeholder="e.g. Design & Build Summit" onChange={e=>update('title',e.target.value)}/></Field>
      <Field label="Category *"><input required maxLength={100} value={data.category} placeholder="e.g. Conference" onChange={e=>update('category',e.target.value)}/></Field>
      <div className="span-all"><Field label="Description *"><textarea required maxLength={6000} value={data.description} onChange={e=>update('description',e.target.value)}/></Field></div>
      <Field label="Format"><select value={data.mode} onChange={e=>update('mode',e.target.value)}><option>Offline</option><option>Online</option></select></Field>
      <Field label={data.mode==='Online'?'Online location or meeting link *':'Venue or location *'}><input required maxLength={500} value={data.venue} onChange={e=>update('venue',e.target.value)}/></Field>
      <DateInput label="Event starts *" value={data.startsAt} onChange={value=>update('startsAt',value)}/>
      <DateInput label="Event ends *" value={data.endsAt} onChange={value=>update('endsAt',value)}/>
      <Field label="Organizer *"><input required maxLength={200} value={data.organizer} onChange={e=>update('organizer',e.target.value)}/></Field>
      <Field label="Contact information *"><input required maxLength={200} value={data.contact} onChange={e=>update('contact',e.target.value)}/></Field>
      <ImageInput label="Event banner" value={data.banner} onChange={value=>update('banner',value)} {...upload}/>
      <ImageInput label="Event logo" value={data.logo} onChange={value=>update('logo',value)} {...upload}/>
    </div>
    <p className="help">Times use your device’s local timezone.</p>
  </>;
}
function PageEditor({data,update,upload}) {
  const [nextType,setNextType] = useState(sectionTypes[0]);
  const dragSource = useRef(null);
  const [dropTarget,setDropTarget] = useState(null);
  const {page} = data;
  const pageUpdate = (key,value) => update('page',{...page,[key]:value});
  const changeSection = (index,key,value) => pageUpdate('sections',page.sections.map((section,i)=>i===index?{...section,[key]:value}:section));
  function dropSection(event,target) {
    const dragged=dragSource.current;
    if (!dragged) return;
    event.preventDefault();
    const from=page.sections.findIndex(section=>section.id===dragged);
    const to=page.sections.findIndex(section=>section.id===target);
    if (from>=0 && to>=0 && from!==to) {
      const ordered=[...page.sections];
      ordered.splice(to,0,ordered.splice(from,1)[0]);
      pageUpdate('sections',ordered);
    }
    dragSource.current=null;
    setDropTarget(null);
  }
  return <>
    <div className="form-grid">
      <Field label="Landing page template"><select value={page.template || 'Classic'} onChange={e=>pageUpdate('template',e.target.value)}>{templates.map(template=><option key={template}>{template}</option>)}</select></Field>
      <Field label="Page heading"><input maxLength={200} value={page.heading} placeholder={data.title || 'Defaults to the event name'} onChange={e=>pageUpdate('heading',e.target.value)}/></Field>
      <Field label="Font"><select value={page.font} onChange={e=>pageUpdate('font',e.target.value)}>{fonts.map(font=><option key={font}>{font}</option>)}</select></Field>
      <Field label="Accent color"><input type="color" value={page.color} onChange={e=>pageUpdate('color',e.target.value)}/></Field>
      <ImageInput label="Page banner" value={data.banner} onChange={value=>update('banner',value)} {...upload}/>
      <Field label="Page description"><textarea maxLength={6000} value={page.description} placeholder="Defaults to the event description" onChange={e=>pageUpdate('description',e.target.value)}/></Field>
      <Field label="Highlights" hint="One highlight per line"><textarea maxLength={1500} value={page.highlights} onChange={e=>pageUpdate('highlights',e.target.value)}/></Field>
    </div>
    <div className="section-heading"><h3>Page sections</h3></div>
    {!page.sections.length && <p className="help">Add sections to give visitors more context about your event.</p>}
    <div className="builder-items">{page.sections.map((section,index)=><details className={'builder-item'+(dropTarget===section.id?' drop-target':'')} key={section.id} open
      onDragOver={e=>{if(dragSource.current){e.preventDefault();e.dataTransfer.dropEffect='move';setDropTarget(section.id);}}}
      onDrop={e=>dropSection(e,section.id)}>
      <summary>{section.type} <span className="subtle">{section.title!==section.type?section.title:''}</span></summary>
      <div className="builder-controls">
        <span className="drag-grip" title="Drag to reorder" aria-hidden="true" draggable
          onDragStart={e=>{e.dataTransfer.setData('text/plain',section.id);e.dataTransfer.effectAllowed='move';dragSource.current=section.id;}}
          onDragEnd={()=>{dragSource.current=null;setDropTarget(null);}}><GripVertical size={18}/></span>
        <button type="button" className="icon-btn" aria-label={`Move ${section.title} up`} disabled={index===0} onClick={()=>pageUpdate('sections',move(page.sections,index,-1))}><ArrowUp size={17}/></button>
        <button type="button" className="icon-btn" aria-label={`Move ${section.title} down`} disabled={index===page.sections.length-1} onClick={()=>pageUpdate('sections',move(page.sections,index,1))}><ArrowDown size={17}/></button>
        <button type="button" className="icon-btn danger-text" aria-label={`Remove ${section.title}`} onClick={()=>pageUpdate('sections',page.sections.filter(item=>item.id!==section.id))}><Trash2 size={17}/></button>
      </div>
      <Field label="Section title *"><input required maxLength={200} value={section.title} onChange={e=>changeSection(index,'title',e.target.value)}/></Field>
      <Field label="Section content"><textarea maxLength={4000} value={section.body} onChange={e=>changeSection(index,'body',e.target.value)}/></Field>
      <ImageInput label="Section image" value={section.image} onChange={value=>changeSection(index,'image',value)} {...upload}/>
    </details>)}</div>
    <div className="inline add-row"><select aria-label="Section type" value={nextType} onChange={e=>setNextType(e.target.value)}>{sectionTypes.map(type=><option key={type}>{type}</option>)}</select>
      <button type="button" className="button" disabled={page.sections.length>=24} onClick={()=>pageUpdate('sections',[...page.sections,{id:crypto.randomUUID(),type:nextType,title:nextType,body:'',image:''}])}><Plus size={16}/> Add section</button></div>
  </>;
}
function FormEditor({data,update}) {
  const change = (index,patch) => update('fields',data.fields.map((field,i)=>i===index?{...field,...patch}:field));
  return <>
    <div className="locked-field"><strong>Confirmation email</strong><span>Required for confirmations and duplicate prevention</span></div>
    <div className="builder-items">{data.fields.map((field,index)=><div key={field.id} className="builder-item">
      <div className="form-grid">
        <Field label="Field label *"><input required maxLength={100} value={field.label} onChange={e=>change(index,{label:e.target.value})}/></Field>
        <Field label="Field type"><select value={field.type} onChange={e=>change(index,{type:e.target.value,options:[]})}>{fieldTypes.map(type=><option key={type} disabled={type==='file upload' && field.type!==type && data.fields.filter(item=>item.type===type).length>=3}>{type}</option>)}</select></Field>
        {field.type==='file upload' && <p className="help span-all">PDF, PNG, or JPEG up to 2 MB. Only your organization can download submissions.</p>}
        {choiceTypes.includes(field.type) && <div className="span-all"><Field label="Options *" hint="Separate options with a comma"><input required value={field.options.join(',')} onChange={e=>change(index,{options:e.target.value.split(',')})}/></Field></div>}
      </div>
      <div className="section-heading">
        <label className="switch-control"><input type="checkbox" role="switch" checked={field.required} onChange={e=>change(index,{required:e.target.checked})}/><span className="switch"/><span>Required field</span></label>
        <button type="button" aria-label={`Remove ${field.label || 'field'}`} className="icon-btn danger-text" onClick={()=>update('fields',data.fields.filter(item=>item.id!==field.id))}><Trash2 size={17}/></button>
      </div>
    </div>)}</div>
    <button type="button" className="button add-row" disabled={data.fields.length>=30} onClick={()=>update('fields',[...data.fields,{id:crypto.randomUUID(),label:'',type:'short text',required:false,options:[]}])}><Plus size={16}/> Add field</button>
  </>;
}
function TicketsEditor({data,update}) {
  const change = (index,key,value) => update('tickets',data.tickets.map((ticket,i)=>i===index?{...ticket,[key]:value}:ticket));
  return <>
    <div className="form-grid">
      <DateInput label="Registration opens *" value={data.opensAt} onChange={value=>update('opensAt',value)}/>
      <DateInput label="Registration closes *" value={data.closesAt} onChange={value=>update('closesAt',value)}/>
      <Field label="Maximum event registrations *"><input type="number" min="1" max="1000000" required value={data.capacity || ''} onChange={e=>update('capacity',Number(e.target.value))}/></Field>
    </div>
    <h3 className="add-row">Ticket categories</h3><p className="help">All tickets are free. Both the event limit and category limit apply.</p>
    <div className="builder-items">{data.tickets.map((ticket,index)=><div className="builder-item ticket-editor" key={ticket.id}>
      <Field label="Category name *"><input required maxLength={100} value={ticket.name} onChange={e=>change(index,'name',e.target.value)}/></Field>
      <Field label="Quantity *"><input type="number" min="1" max="1000000" required value={ticket.quantity || ''} onChange={e=>change(index,'quantity',Number(e.target.value))}/></Field>
      <button type="button" aria-label={`Remove ${ticket.name || 'ticket'}`} className="icon-btn danger-text" disabled={data.tickets.length===1 || Boolean(ticket.registered)} onClick={()=>update('tickets',data.tickets.filter(item=>item.id!==ticket.id))}><Trash2 size={18}/></button>
    </div>)}</div>
    <button type="button" className="button add-row" disabled={data.tickets.length>=20} onClick={()=>update('tickets',[...data.tickets,{id:crypto.randomUUID(),name:'',quantity:20}])}><Plus size={16}/> Add ticket category</button>
  </>;
}
function Editor({initial,id,org}) {
  const [data,setData] = useState(()=>initial || {...newEvent(),organizer:org.name,contact:org.email});
  const [step,setStep] = useState(0);
  const [preview,setPreview] = useState(false);
  const [mobile,setMobile] = useState(false);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [uploads,setUploads] = useState(0);
  const update = (key,value) => setData(old=>({...old,[key]:value}));
  const upload = {onError:setError,onBusy:active=>setUploads(count=>count+(active?1:-1))};
  const changeStep = next => {setStep(next);setError('');};
  async function submit(event) {
    event.preventDefault();
    if (busy || uploads) return;
    if (step<3) return changeStep(step+1);
    const normalized = {...data,fields:data.fields.map(field=>({...field,options:field.options.map(option=>option.trim()).filter(Boolean)}))};
    const parsed = eventSchema.safeParse(normalized);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setStep(({page:1,fields:2,tickets:3,capacity:3,opensAt:3,closesAt:3})[issue.path[0]] ?? 0);
      return setError(`${issue.path.join(' · ')} — ${issue.message}`);
    }
    setBusy(true);
    setError('');
    try {
      const result = await api(id?'/events/'+id:'/events',{method:id?'PUT':'POST',body:parsed.data});
      location.href='/events/'+(id || result.id)+'?saved=1';
    } catch (failure) { setError(failure.message);setBusy(false); }
  }
  const Panel = [Details,PageEditor,FormEditor,TicketsEditor][step];
  return <>
    <a className="back-link" href={id?'/events/'+id:'/events'}><ArrowLeft size={16}/> {id?'Event management':'All events'}</a>
    <div className="section-heading editor-heading"><div className="page-heading"><h1>{id?'Edit event':'Create an event'}</h1><p>Build the page, design the form, and set your capacity.</p></div>
      <button className="button" onClick={()=>setPreview(true)}><Eye size={17}/> Preview page</button></div>
    <div className="wizard-tabs" aria-label="Event setup steps" style={{'--step':step}}>
      {steps.map((label,index)=><button key={label} type="button" aria-current={index===step?'step':undefined} onClick={()=>changeStep(index)}><span>{index+1}</span>{label}</button>)}
      <span className="wizard-marker" aria-hidden="true"/>
    </div>
    <form className="editor-panel" onSubmit={submit}>
      <h2>{steps[step]}</h2><ErrorBox message={error}/>
      <div className="step-content" key={step}><Panel data={data} update={update} upload={upload} org={org}/></div>
      <div className="editor-footer"><button className="button" type="button" disabled={step===0} onClick={()=>changeStep(step-1)}><ArrowLeft size={17}/> Back</button>
        <button className="button primary" disabled={busy||uploads>0}>{busy?<><span className="spinner"/> Saving…</>:step<3?<>Continue <ArrowRight size={17}/></>:id?'Save changes':'Save draft'}</button></div>
    </form>
    {preview && <Dialog title="Landing page preview" onClose={()=>setPreview(false)}>
      <div className="segments preview-tabs"><button aria-label="Desktop preview" aria-pressed={!mobile} onClick={()=>setMobile(false)}><Monitor size={17}/> Desktop</button><button aria-label="Mobile preview" aria-pressed={mobile} onClick={()=>setMobile(true)}><Smartphone size={17}/> Mobile</button></div>
      <div className={mobile?'preview mobile':'preview'}><Landing event={data}><Registration event={data} preview/></Landing></div>
    </Dialog>}
  </>;
}
export function EventEditor({id,org}) {
  return id?<ExistingEditor id={id} org={org}/>:<Editor org={org}/>;
}
function ExistingEditor({id,org}) {
  const {data,error,loading,reload} = useData('/events/'+id);
  if (loading || (!data && !error)) return <Loading/>;
  if (error) return <><ErrorBox message={error.message}/><button className="button" onClick={reload}>Retry</button></>;
  return <Editor id={id} org={org} initial={data}/>;
}
