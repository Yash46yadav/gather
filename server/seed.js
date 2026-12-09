import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { makePool, migrate, transaction } from './db.js';
import { hashPassword } from './modules/auth.js';
import { saveEvent } from './modules/events.js';
import { newEvent } from '../shared/sample.js';
import { pathToFileURL } from 'node:url';

export async function seed(pool) {
  await transaction(pool,async db => {
    await db.query('SELECT pg_advisory_xact_lock(61012027)');
    const email = 'demo@gather.test';
    if ((await db.query('SELECT id FROM organizations WHERE email=$1',[email])).rowCount) return;
    const org = randomUUID();
    await db.query('INSERT INTO organizations (id,name,email,phone,password_hash,logo,description) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [org,'Northstar Studio',email,'+91 98100 12345',await hashPassword('GatherDemo2026!'),'','Community events for people who build things.']);
    const sample = (title,category,description,color) => {
      const event = newEvent(randomUUID);
      return {
        ...event,title,category,description,organizer:'Northstar Studio',contact:'events@northstar.test',
        venue:'The Courtyard, Sector 16, Noida',capacity:80,
        page:{...event.page,color,highlights:'Guest talks\nHands-on sessions\nCommunity networking',sections:[
          {id:randomUUID(),type:'About the Event',title:'About the event',body:description,image:''},
          {id:randomUUID(),type:'Event Schedule',title:'Schedule',body:'10:00 AM • Doors open\n11:00 AM • Opening talk\n12:30 PM • Community lunch',image:''},
          {id:randomUUID(),type:'FAQs',title:'FAQs',body:'Is registration free?\nYes. Bring your confirmation email to the venue.',image:''}
        ]},
        tickets:[{id:randomUUID(),name:'General admission',quantity:60},{id:randomUUID(),name:'Student pass',quantity:3}]
      };
    };
    const live = sample('Design & Build Summit','Conference','A day for designers, developers, and curious builders to share the work behind their craft.','#3e4cad');
    const draft = sample('Product Teams Meetup','Meetup','An evening of practical lessons from local product teams.','#652e74');
    const past = sample('Community Workshop','Workshop','Hands-on sessions for the local community.','#326753');
    for (const key of ['startsAt','endsAt','opensAt','closesAt']) past[key] = new Date(+new Date(past[key])-30*86400000).toISOString();
    const liveId = await saveEvent(db,org,live);
    const pastId = await saveEvent(db,org,past);
    await saveEvent(db,org,draft);
    await db.query("UPDATE events SET status='published' WHERE id=ANY($1::uuid[])",[[liveId,pastId]]);
    for (const [index,name] of ['Ananya Rao','Kabir Shah','Meera Joshi','Rohan Kapoor'].entries()) {
      const phone = '+91 98100 2000'+index;
      const ticket = live.tickets[index === 3 ? 0 : 1];
      const answers = [name,phone].map((value,i) => ({...live.fields[i],value}));
      await db.query('INSERT INTO registrations (id,event_id,ticket_id,email,participant_name,phone,answers) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [randomUUID(),liveId,ticket.id,`participant${index+1}@example.test`,name,phone,JSON.stringify(answers)]);
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = makePool(process.env.DATABASE_URL);
  try { await migrate(pool); await seed(pool); } finally { await pool.end(); }
}
