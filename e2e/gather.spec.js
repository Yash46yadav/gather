import {expect,test} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {newEvent} from '../shared/sample.js';

const proxy=process.env.GATHER_PROXY ? {server:process.env.GATHER_PROXY} : undefined;
const headers={'X-Gather-Request':'1'};
const credentials=()=>({email:`qa+${randomUUID()}@example.test`,password:'Gather-qa-test-pass!'});
const org=account=>({...account,name:'Gather E2E QA',phone:'+91 90000 00000',description:'Automated QA test organization.',logo:''});
async function signup(request,account=credentials()) {
  const response=await request.post('/api/auth/signup',{headers,data:org(account)});
  expect(response.status()).toBe(201);
  return account;
}
async function eventFixture(request,overrides={}) {
  const event={...newEvent(randomUUID),title:'Gather E2E QA Workshop',description:'Disposable automated test event.',category:'Workshop',
    venue:'Virtual demo',organizer:'Gather E2E QA',contact:'qa@example.test',...overrides};
  const result=await request.post('/api/events',{headers,data:event});
  expect(result.status()).toBe(201);
  const {id}=await result.json();
  const loaded=await request.get('/api/events/'+id);
  expect(loaded.ok()).toBeTruthy();
  return {...event,id,slug:(await loaded.json()).slug};
}
const changeStatus=(request,id,action)=>request.patch('/api/events/'+id+'/status',{headers,data:{action}});
const registration=(event,email)=>({email,ticketId:event.tickets[0].id,answers:{[event.fields[0].id]:'QA Attendee'}});

test('organizer signup, incorrect password, sign-in and sign-out',async ({page})=>{
  const account=credentials();
  await page.goto('/signup');
  await page.getByLabel('Organization name').fill('Gather E2E QA');
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Phone').fill('+91 90000 00000');
  await page.getByLabel('Password',{exact:false}).first().fill(account.password);
  await page.getByLabel('Organization description').fill('Automated QA test organization.');
  await page.getByRole('button',{name:'Create account'}).click();
  await expect(page.getByRole('heading',{name:'Event overview'})).toBeVisible();
  await page.getByRole('button',{name:'Sign out'}).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password',{exact:false}).first().fill('wrong-password');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('Incorrect email or password');
  await page.getByLabel('Password',{exact:false}).first().fill(account.password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Event overview'})).toBeVisible();
});

test('wizard, preview, publish, mobile registration, dashboard, CSV and QR ticket',async ({page})=>{
  const organizer=await signup(page.request);
  await page.goto('/events/new');
  await page.getByLabel('Event name').fill('Gather E2E QA Browser Workshop');
  await page.getByLabel('Category').fill('Workshop');
  await page.getByLabel('Description').fill('An automated browser test for the complete event journey.');
  await page.getByLabel('Venue or location').fill('QA Demo Studio');
  await page.getByRole('button',{name:'Continue'}).click();
  await page.getByLabel('Landing page template').selectOption('Spotlight');
  await page.getByLabel('Page heading').fill('QA Builder Workshop');
  await page.getByRole('button',{name:'Add section'}).click();
  await page.getByLabel('Section content').fill('This session is part of an automated test.');
  await page.getByRole('button',{name:'Preview page'}).click();
  await expect(page.getByRole('heading',{name:'QA Builder Workshop'})).toBeVisible();
  await page.getByRole('button',{name:'Mobile preview'}).click();
  await expect(page.getByRole('button',{name:'Mobile preview'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Close dialog'}).click();
  await page.getByRole('button',{name:'Continue'}).click();
  await page.getByRole('button',{name:'Add field'}).click();
  await page.getByLabel('Field label').last().fill('Experience level');
  await page.getByLabel('Field type').last().selectOption('dropdown');
  await page.getByLabel('Options').fill('Beginner,Advanced');
  await page.getByRole('switch').last().check();
  await page.getByRole('button',{name:'Continue'}).click();
  await page.getByRole('button',{name:'Save draft'}).click();
  await page.getByRole('button',{name:'Publish event'}).click();
  const link=page.getByRole('link',{name:/\/event\//});
  await expect(link).toBeVisible();
  const publicPath=await link.getAttribute('href');
  const managementUrl=page.url();
  expect((await page.request.post('/api/auth/logout',{headers})).status()).toBe(204);
  await page.setViewportSize({width:390,height:844});
  await page.goto(publicPath);
  await expect(page.getByRole('heading',{name:'QA Builder Workshop'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('radio',{name:/General admission/}).check();
  await page.getByLabel('Confirmation email').fill(credentials().email);
  await page.getByLabel('Full name').fill('QA Browser Attendee');
  await page.getByRole('button',{name:'Register for free'}).click();
  expect(await page.getByLabel('Experience level').evaluate(control=>control.validity.valueMissing)).toBe(true);
  await page.getByLabel('Experience level').selectOption('Beginner');
  await page.getByRole('button',{name:'Register for free'}).click();
  await expect(page.getByRole('heading',{name:"You're registered"})).toBeVisible();
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('link',{name:'Download QR ticket'}).click()]);
  expect(download.suggestedFilename()).toMatch(/\.pdf$/);
  await page.getByRole('link',{name:'View verification page'}).click();
  await expect(page.getByText('Valid registration')).toBeVisible();
  expect((await page.request.post('/api/auth/login',{headers,data:organizer})).status()).toBe(200);
  await page.setViewportSize({width:1280,height:800});
  await page.goto(managementUrl);
  await expect(page.getByRole('heading',{name:'Registrations over time'})).toBeVisible();
  await page.getByRole('button',{name:'View details'}).click();
  await expect(page.getByRole('dialog').getByText('Beginner')).toBeVisible();
  await page.getByRole('button',{name:'Close dialog'}).click();
  const csvLink=await page.getByRole('link',{name:'Export CSV'}).getAttribute('href');
  const csv=await page.request.get(csvLink);
  expect(await csv.text()).toContain('QA Browser Attendee');
  const eventId=new URL(managementUrl).pathname.split('/').at(-1);
  expect((await changeStatus(page.request,eventId,'unpublish')).status()).toBe(204);
});

test('draft and tenant isolation, duplicate email, last-seat race and report validation',async ({playwright,baseURL})=>{
  const owner=await playwright.request.newContext({baseURL,proxy});
  const foreign=await playwright.request.newContext({baseURL,proxy});
  const visitor=await playwright.request.newContext({baseURL,proxy});
  try {
    await signup(owner);await signup(foreign);
    const event=await eventFixture(owner,{capacity:2});
    const path='/api/public/events/'+event.slug;
    expect((await visitor.get(path)).status()).toBe(404);
    expect((await foreign.get('/api/events/'+event.id)).status()).toBe(404);
    expect((await foreign.get('/api/events/'+event.id+'/participants?format=csv')).status()).toBe(404);
    expect((await owner.get('/api/admin')).status()).toBe(401);
    expect((await changeStatus(owner,event.id,'publish')).status()).toBe(204);
    expect((await visitor.post(path+'/report',{headers,data:{reason:'short'}})).status()).toBe(422);
    const book=data=>visitor.post(path+'/register',{headers,data});
    const data=registration(event,credentials().email);
    expect((await book({...data,answers:{}})).status()).toBe(422);
    expect((await book(data)).status()).toBe(201);
    expect((await book(data)).status()).toBe(409);
    const race=await Promise.all([book(registration(event,credentials().email)),book(registration(event,credentials().email))]);
    expect(race.map(r=>r.status()).sort()).toEqual([201,409]);
    expect((await (await visitor.get(path)).json()).reason).toMatch(/sold out/i);
    expect((await changeStatus(owner,event.id,'unpublish')).status()).toBe(204);
    expect((await visitor.get(path)).status()).toBe(404);
  } finally {await Promise.all([owner.dispose(),foreign.dispose(),visitor.dispose()]);}
});

test('optional admin sign-in, report moderation and private participant attachments',async ({playwright,browser,baseURL})=>{
  const email=process.env.GATHER_QA_ADMIN_EMAIL;
  const password=process.env.GATHER_QA_ADMIN_PASSWORD;
  test.skip(!email||!password,'Requires a dedicated QA admin account.');
  const owner=await playwright.request.newContext({baseURL,proxy});
  const guest=await playwright.request.newContext({baseURL,proxy});
  const admin=await browser.newContext({baseURL});
  try {
    await signup(owner);
    const data=newEvent(randomUUID);
    const file={id:randomUUID(),label:'QA document',type:'file upload',required:true,options:[]};
    const event=await eventFixture(owner,{fields:[...data.fields,file]});
    await changeStatus(owner,event.id,'publish');
    const payload=registration(event,credentials().email);
    expect((await guest.post('/api/public/events/'+event.slug+'/register',{headers,data:payload})).status()).toBe(422);
    const attachment=Buffer.from('%PDF-1.4\nQA test fixture');
    const created=await guest.post('/api/public/events/'+event.slug+'/register',{headers,multipart:{
      payload:JSON.stringify(payload),[file.id]:{name:'qa-fixture.pdf',mimeType:'application/pdf',buffer:attachment}
    }});
    expect(created.status()).toBe(201);
    const receipt=await created.json();
    const url=`/api/events/${event.id}/participants/${receipt.id}/files/${file.id}`;
    expect((await guest.get(url)).status()).toBe(401);
    expect(await (await owner.get(url)).body()).toEqual(attachment);
    const reason='Automated QA moderation check '+randomUUID();
    expect((await guest.post('/api/public/events/'+event.slug+'/report',{headers,data:{reason}})).status()).toBe(204);
    const page=await admin.newPage();
    await page.goto('/admin/login');
    await page.getByLabel('Admin email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button',{name:'Sign in as administrator'}).click();
    const report=page.locator('article').filter({hasText:reason});
    await report.getByRole('button',{name:'Take down event'}).click();
    await page.getByRole('button',{name:'Confirm'}).click();
    await expect(page.getByRole('status').filter({hasText:'Event taken down'})).toBeVisible();
    expect((await guest.get('/api/public/events/'+event.slug)).status()).toBe(404);
  } finally {await Promise.all([owner.dispose(),guest.dispose(),admin.close()]);}
});

test('date boundaries and manual close, reopen, cancel and delete lifecycle',async ({playwright,baseURL})=>{
  const owner=await playwright.request.newContext({baseURL,proxy});
  const guest=await playwright.request.newContext({baseURL,proxy});
  try {
    await signup(owner);
    const now=Date.now();
    const event=await eventFixture(owner,{opensAt:new Date(now+3600000).toISOString()});
    const path='/api/public/events/'+event.slug;
    await changeStatus(owner,event.id,'publish');
    expect((await (await guest.get(path)).json()).reason).toContain('has not opened');
    const invalid=await owner.put('/api/events/'+event.id,{headers,data:{...event,endsAt:event.startsAt}});
    expect(invalid.status()).toBe(422);
    const opened=await owner.put('/api/events/'+event.id,{headers,data:{...event,opensAt:new Date(now-60000).toISOString()}});
    expect(opened.status()).toBe(204);
    const book=()=>guest.post(path+'/register',{headers,data:registration(event,credentials().email)});
    await changeStatus(owner,event.id,'close');
    expect((await book()).status()).toBe(409);
    await changeStatus(owner,event.id,'reopen');
    expect((await (await guest.get(path)).json()).reason).toBe('');
    await changeStatus(owner,event.id,'cancel');
    expect((await (await guest.get(path)).json()).reason).toMatch(/cancelled/i);
    expect((await book()).status()).toBe(409);
    expect((await owner.delete('/api/events/'+event.id,{headers})).status()).toBe(204);
    expect((await guest.get(path)).status()).toBe(404);
  } finally {await Promise.all([owner.dispose(),guest.dispose()]);}
});
