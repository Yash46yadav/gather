import { after,before,test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { appendFile,mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import EmbeddedPostgres from 'embedded-postgres';
import request from 'supertest';
import { SMTPServer } from 'smtp-server';
import { configureAdmin } from '../server/modules/auth.js';
import { createApp } from '../server/app.js';
import { makePool,migrate } from '../server/db.js';
import { startMailer } from '../server/mail.js';
import { newEvent } from '../shared/sample.js';

let pg,pool,app,dir;
const header = ['X-Gather-Request','1'];
before(async () => {
  dir = await mkdtemp(join(tmpdir(),'gather-test-'));
  const port = Number(process.env.TEST_PG_PORT || 55437);
  let url = process.env.TEST_DATABASE_URL;
  if (url && !new URL(url).pathname.endsWith('_test')) throw new Error('Use a disposable database whose name ends in _test.');
  if (!url) {
    pg = new EmbeddedPostgres({databaseDir:join(dir,'postgres'),user:'gather',password:'test',port,
      persistent:false,autoRehydrateSymlinks:true,onLog: message=>{ if (process.env.TEST_PG_DEBUG) console.error(message); }});
    await pg.initialise();
    if (process.platform !== "win32") await appendFile(join(dir,"postgres","postgresql.conf"), "\nunix_socket_directories = ''\n");
    await pg.start();
    url = `postgres://gather:test@127.0.0.1:${port}/postgres`;
  }
  pool = makePool(url);
  await migrate(pool);
  app = request(createApp(pool,{mediaDir:join(dir,'uploads')}));
});
after(async () => {
  await pool?.end();
  await pg?.stop();
  if (dir) await rm(dir,{recursive:true,force:true});
});
async function organizer() {
  const email = `${randomUUID()}@example.test`;
  const result = await app.post('/api/auth/signup').set(...header).send({
    name:'Test Studio',email,phone:'+91 98100 12345',password:'correct-horse',logo:'',description:'Workshop organizer'
  }).expect(201);
  assert.equal(result.body.password_hash,undefined);
  return result.headers['set-cookie'][0].split(';')[0];
}
async function createEvent(cookie,patch={}) {
  const data = {...newEvent(randomUUID),title:'Studio workshop',description:'Build together',category:'Workshop',
    venue:'Noida',organizer:'Test Studio',contact:'studio@example.test',...patch};
  const {body:{id}} = await app.post('/api/events').set(...header).set('Cookie',cookie).send(data).expect(201);
  const {body:{slug}} = await app.get('/api/events/'+id).set('Cookie',cookie).expect(200);
  return {id,slug,data};
}
function status(cookie,id,action) {
  return app.patch(`/api/events/${id}/status`).set(...header).set('Cookie',cookie).send({action});
}
function register(event,email,answers={[event.data.fields[0].id]:'Ananya Rao'},ticketId=event.data.tickets[0].id) {
  return app.post(`/api/public/events/${event.slug}/register`).set(...header).send({email,ticketId,answers});
}
test('draft visibility, server-side tenant isolation, cancellation and deletion',async () => {
  const owner = await organizer();
  const stranger = await organizer();
  const event = await createEvent(owner);
  await app.get('/api/public/events/'+event.slug).expect(404);
  await app.get('/api/events/'+event.id).set('Cookie',stranger).expect(404);
  await app.get(`/api/events/${event.id}/participants?format=csv`).set('Cookie',stranger).expect(404);
  await status(stranger,event.id,'publish').expect(404);
  await status(owner,event.id,'publish').expect(204);
  await app.get('/api/public/events/'+event.slug).expect(200);
  await status(owner,event.id,'unpublish').expect(204);
  await app.get('/api/public/events/'+event.slug).expect(404);
  await status(owner,event.id,'cancel').expect(204);
  await register(event,'blocked@example.test').expect(409);
  await app.delete('/api/events/'+event.id).set(...header).set('Cookie',owner).expect(204);
});
test('required fields, normalization, search, answer snapshots and CSV safety',async () => {
  const owner = await organizer();
  const event = await createEvent(owner);
  await status(owner,event.id,'publish').expect(204);
  const nameId = event.data.fields[0].id;
  const phoneId = event.data.fields[1].id;
  await register(event,'reader@example.test',{}).expect(422);
  await register(event,'reader@example.test',{[nameId]:'Riya',[phoneId]:'bad'}).expect(422);
  const result = await register(event,'Reader@example.test',{[nameId]:'=2+2',[phoneId]:'+919810012345'}).expect(201);
  assert.match(result.body.id,/^[a-f0-9-]{36}$/);
  await register(event,'reader@example.test').expect(409);
  const updated = {...event.data,fields:event.data.fields.filter(field=>field.id!==nameId)};
  await app.put('/api/events/'+event.id).set(...header).set('Cookie',owner).send(updated).expect(204);
  const {body} = await app.get(`/api/events/${event.id}/participants?q=reader&from=2000-01-01&to=2099-12-31`).set('Cookie',owner).expect(200);
  assert.equal(body.total,1);
  assert.equal(body.rows[0].answers[0].label,'Full name');
  const csv = await app.get(`/api/events/${event.id}/participants?format=csv`).set('Cookie',owner).expect(200);
  assert.match(csv.text,/"'=2\+2"/);
  await app.delete('/api/events/'+event.id).set(...header).set('Cookie',owner).expect(409);
});
test('concurrent submissions serialize at event and ticket limits',async () => {
  const owner = await organizer();
  for (const eventLimit of [true,false]) {
    const tickets = [{id:randomUUID(),name:'General',quantity:eventLimit?2:1},{id:randomUUID(),name:'VIP',quantity:2}];
    const event = await createEvent(owner,{capacity:eventLimit?1:3,tickets});
    await status(owner,event.id,'publish').expect(204);
    const answers = {[event.data.fields[0].id]:'Contestant'};
    const results = await Promise.all([
      register(event,'one@example.test',answers,tickets[0].id),
      register(event,'two@example.test',answers,tickets[eventLimit?1:0].id)
    ]);
    assert.deepEqual(results.map(item=>item.status).sort(),[201,409]);
  }
});
test('registration windows and manual closure are enforced',async () => {
  const owner = await organizer();
  const future = await createEvent(owner,{opensAt:new Date(Date.now()+86400000).toISOString()});
  await status(owner,future.id,'publish').expect(204);
  await register(future,'early@example.test').expect(409);
  const past = await createEvent(owner,{opensAt:new Date(Date.now()-86400000).toISOString(),closesAt:new Date(Date.now()-60000).toISOString()});
  await status(owner,past.id,'publish').expect(204);
  await register(past,'late@example.test').expect(409);
  const live = await createEvent(owner);
  await status(owner,live.id,'publish').expect(204);
  await status(owner,live.id,'close').expect(204);
  await register(live,'closed@example.test').expect(409);
  await status(owner,live.id,'reopen').expect(204);
  await register(live,'reopened@example.test').expect(201);
});
test('confirmation mail is delivered to SMTP from the durable outbox',async () => {
  const received = [];
  const smtp = new SMTPServer({disabledCommands:['AUTH','STARTTLS'],onData(stream,session,done) {
    let text = '';
    stream.on('data',chunk=>{text+=chunk;});
    stream.on('end',()=>{received.push(text);done();});
  }});
  await new Promise(resolve=>smtp.listen(0,'127.0.0.1',resolve));
  const stop = startMailer(pool,{host:'127.0.0.1',port:smtp.server.address().port,from:'test@example.test'});
  try {
    const cookie = await organizer();
    const event = await createEvent(cookie);
    await status(cookie,event.id,'publish').expect(204);
    const {body:{id}} = await register(event,'receipt@example.test').expect(201);
    let sent = false;
    for (let retry=0;retry<75&&!sent;retry++) {
      await delay(100);
      const {rows:[row]}=await pool.query('SELECT sent_at FROM email_outbox WHERE registration_id=$1',[id]);
      sent=Boolean(row.sent_at);
    }
    assert.ok(sent);
    assert.ok(received.some(mail=>mail.includes(id) && mail.includes('receipt@example.test')));
  } finally {
    stop();
    await new Promise(resolve=>smtp.close(resolve));
  }
});
test('missing request header and invalid upload are rejected',async () => {
  await app.post('/api/auth/login').send({}).expect(403);
  await app.post('/api/media?purpose=signup').set(...header)
    .attach('image',Buffer.from('not an image'),'emblem.png').expect(422);
});

test('admin authentication and reports enforce moderation and organization access',async () => {
  const email='admin@example.test';
  const password='A-platform-admin-password';
  await configureAdmin(pool,email,password);
  const owner=await organizer();
  const {body:org}=await app.get('/api/auth/me').set('Cookie',owner).expect(200);
  const event=await createEvent(owner);
  await status(owner,event.id,'publish').expect(204);
  await app.get('/api/admin').set('Cookie',owner).expect(401);
  await app.post('/api/auth/login').set(...header).send({email,password}).expect(401);
  const login=await app.post('/api/auth/admin/login').set(...header).send({email,password}).expect(200);
  const admin=login.headers['set-cookie'][0].split(';')[0];
  await app.get('/api/events').set('Cookie',admin).expect(401);
  await app.post(`/api/public/events/${event.slug}/report`).set(...header).send({reason:'This event lists an incorrect venue.'}).expect(204);
  const {body:panel}=await app.get('/api/admin').set('Cookie',admin).expect(200);
  assert.ok(panel.reports.some(report=>report.event_id===event.id));
  const update=(path,body)=>app.patch('/api/admin'+path).set(...header).set('Cookie',admin).send(body);
  await update('/events/'+event.id,{moderated:true}).expect(204);
  await app.get('/api/public/events/'+event.slug).expect(404);
  await status(owner,event.id,'publish').expect(204);
  await register(event,'moderated@example.test').expect(404);
  await update('/events/'+event.id,{moderated:false}).expect(204);
  await update('/organizations/'+org.id,{active:false}).expect(204);
  await app.get('/api/auth/me').set('Cookie',owner).expect(401);
  await app.get('/api/public/events/'+event.slug).expect(404);
  await update('/organizations/'+org.id,{active:true}).expect(204);
  await app.get('/api/public/events/'+event.slug).expect(200);
});

test('registration attachments are validated and downloadable only by the owner',async () => {
  const owner=await organizer();
  const stranger=await organizer();
  const base=newEvent(randomUUID);
  const fileField={id:randomUUID(),label:'Sample work',type:'file upload',required:true,options:[]};
  const event=await createEvent(owner,{fields:[...base.fields,fileField]});
  await status(owner,event.id,'publish').expect(204);
  await register(event,'missing@example.test').expect(422);
  const content=Buffer.from('%PDF-1.4\nattachment fixture');
  const form=email=>app.post(`/api/public/events/${event.slug}/register`).set(...header)
    .field('payload',JSON.stringify({
      email,ticketId:event.data.tickets[0].id,answers:{[base.fields[0].id]:'File Test'}
    }));
  await form('bad@example.test').attach(fileField.id,Buffer.from('not a PDF'),'bad.pdf').expect(422);
  const {body:{id}}=await form('file@example.test').attach(fileField.id,content,'sample.pdf').expect(201);
  const path=`/api/events/${event.id}/participants/${id}/files/${fileField.id}`;
  await app.get(path).expect(401);
  await app.get(path).set('Cookie',stranger).expect(404);
  const attachment=await app.get(path).set('Cookie',owner).expect(200).expect('Content-Type',/application\/pdf/);
  assert.deepEqual(attachment.body,content);
});

test('the public ticket exposes no attendee details and downloads a PDF',async () => {
  const owner=await organizer();
  const base=newEvent(randomUUID);
  const event=await createEvent(owner,{page:{...base.page,template:'Spotlight'}});
  await status(owner,event.id,'publish').expect(204);
  const {body:{page}}=await app.get('/api/public/events/'+event.slug).expect(200);
  assert.equal(page.template,'Spotlight');
  const {body:{id}}=await register(event,'secret@example.test').expect(201);
  const path=`/api/public/events/${event.slug}/tickets/${id}`;
  const {body:ticket}=await app.get(path).expect(200);
  assert.equal(ticket.valid,true);
  assert.equal(ticket.email,undefined);
  assert.equal(ticket.participant_name,undefined);
  const pdf=await app.get(path+'/download').expect(200).expect('Content-Type',/application\/pdf/);
  assert.equal(pdf.body.toString('ascii',0,5),'%PDF-');
  const {body:{trend}}=await app.get('/api/events/'+event.id).set('Cookie',owner).expect(200);
  assert.equal(trend.length,14);
  assert.equal(trend.at(-1).count,1);
  await status(owner,event.id,'cancel').expect(204);
  const {body:cancelled}=await app.get(path).expect(200);
  assert.equal(cancelled.valid,false);
  await app.get(path+'/download').expect(409);
});
