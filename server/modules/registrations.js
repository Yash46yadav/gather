import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { registrationSchema, validateAnswers } from '../../shared/schema.js';
import { transaction } from '../db.js';
import { HttpError, parse } from '../http.js';
import { requireOrg } from './auth.js';
import { findEvent, presentEvent, ticketStats } from './events.js';
import { downloadTicket,ticketPath,ticketReceipt } from './tickets.js';

async function bySlug(db, slug, lock = false) {
  const { rows: [event] } = await db.query(
    `SELECT e.* FROM events e JOIN organizations o ON o.id=e.org_id
      WHERE e.slug=$1 AND e.status<>'draft' AND NOT e.moderated AND o.active` + (lock ? ' FOR UPDATE OF e' : ''),[slug]);
  if (!event) throw new HttpError(404,'This event page is unavailable.');
  return event;
}
const attachments = multer({storage:multer.memoryStorage(),limits:{fileSize:2*1024*1024,files:3,fields:1,fieldSize:512*1024,parts:5}}).any();
function readFiles(items) {
  const files = new Map();
  for (const item of items) {
    const id = item.fieldname;
    if (!z.uuid().safeParse(id).success || files.has(id)) throw new HttpError(422,'Invalid or duplicate file field.');
    const start = item.buffer.subarray(0,8).toString('hex');
    const type = start.startsWith('255044462d') ? 'application/pdf'
      : start === '89504e470d0a1a0a' ? 'image/png' : start.startsWith('ffd8ff') ? 'image/jpeg' : null;
    if (!type) throw new HttpError(422,'Use a PDF, PNG, or JPEG attachment.',{[id]:'Unsupported attachment type.'});
    files.set(id,{name:item.originalname.replace(/[\x00-\x1f\x7f]/g,'').slice(0,160) || 'Attachment',type,bytes:item.buffer});
  }
  return files;
}
export function publicRouter(pool,publicOrigin) {
  const router = Router();
  const limiter = rateLimit({windowMs:60000,limit:30,message:{message:'Too many submissions. Wait a minute and try again.'}});
  router.get('/:slug',async (req,res) => {
    const event = await bySlug(pool,req.params.slug);
    res.json(presentEvent(event,await ticketStats(pool,event.id)));
  });
  router.get('/:slug/tickets/:id',async (req,res) => res.json(await ticketReceipt(pool,req.params.slug,req.params.id)));
  router.get('/:slug/tickets/:id/download',async (req,res) => {
    const ticket = await ticketReceipt(pool,req.params.slug,req.params.id);
    const origin = publicOrigin || `${req.protocol}://${req.get('host')}`;
    await downloadTicket(res,ticket,new URL(ticketPath(req.params.slug,ticket.id),origin).href);
  });
  const reportLimiter = rateLimit({windowMs:60000,limit:5,message:{message:'Too many reports. Try again in a minute.'}});
  router.post('/:slug/report',reportLimiter,async (req,res) => {
    const {reason} = parse(z.object({reason:z.string().trim().min(10).max(1000)}),req.body);
    await transaction(pool,async db => {
      const event = await bySlug(db,req.params.slug,true);
      await db.query('INSERT INTO event_reports (id,event_id,reason) VALUES ($1,$2,$3)',[randomUUID(),event.id,reason]);
    });
    res.sendStatus(204);
  });
  router.post('/:slug/register',limiter,attachments,async (req,res) => {
    let submitted = req.body;
    if (req.is('multipart/form-data')) {
      try { submitted = JSON.parse(req.body?.payload); }
      catch { throw new HttpError(422,'Invalid registration data.'); }
    }
    const { email,ticketId,answers } = parse(registrationSchema,submitted);
    const files = readFiles(req.files || []);
    const receipt = await transaction(pool,async db => {
      const event = await bySlug(db,req.params.slug,true);
      const tickets = await ticketStats(db,event.id);
      const publicEvent = presentEvent(event,tickets);
      if ((await db.query('SELECT 1 FROM registrations WHERE event_id=$1 AND email=$2',[event.id,email])).rowCount) {
        throw new HttpError(409,'This email is already registered for the event.');
      }
      if (publicEvent.reason) throw new HttpError(409,publicEvent.reason);
      const ticket = tickets.find(item => item.id === ticketId);
      if (!ticket?.remaining) throw new HttpError(409,'That ticket category is unavailable. Reload to see current availability.');
      const { details,snapshots } = validateAnswers(event.config.fields,answers,files);
      if (Object.keys(details).length) throw new HttpError(422,'Check your registration answers.',details);
      const name = snapshots.find(answer => answer.type === 'short text' && /(^|\s)name$/i.test(answer.label))?.value ?? '';
      const phone = snapshots.find(answer => answer.type === 'phone')?.value ?? '';
      const id = randomUUID();
      await db.query('INSERT INTO registrations (id,event_id,ticket_id,email,participant_name,phone,answers) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [id,event.id,ticket.id,email,name,phone,JSON.stringify(snapshots)]);
      for (const [fieldId,file] of files) {
        await db.query('INSERT INTO registration_files (registration_id,field_id,filename,mime_type,contents) VALUES ($1,$2,$3,$4,$5)',
          [id,fieldId,file.name,file.type,file.bytes]);
      }
      const ticketLink = publicOrigin ? '\nTicket: '+new URL(ticketPath(event.slug,id),publicOrigin).href : '';
      await db.query('INSERT INTO email_outbox (registration_id,recipient,subject,body) VALUES ($1,$2,$3,$4)',
        [id,email,`Registration confirmed • ${event.title}`,`You're registered for ${event.title}.\nTicket: ${ticket.name}\nRegistration ID: ${id}\nStarts: ${new Date(event.starts_at).toISOString()} (UTC)\nVenue: ${event.config.venue}${ticketLink}`]);
      return { id,title:event.title,ticket:ticket.name,email };
    });
    res.status(201).json(receipt);
  });
  return router;
}

const filterSchema = z.object({
  q: z.string().trim().max(200).optional(), ticket: z.uuid().optional(),
  from: z.iso.date().optional(), to: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1)
});
const csvCell = value => {
  const raw = String(value ?? '');
  const safe = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"','""') + '"';
};
export function participantsRouter(pool) {
  const router = Router();
  router.use(requireOrg(pool));
  router.get('/:id/participants/:registrationId/files/:fieldId',async (req,res) => {
    const event = await findEvent(pool,req.params.id,req.org.id);
    const registrationId = parse(z.uuid(),req.params.registrationId);
    const fieldId = parse(z.uuid(),req.params.fieldId);
    const {rows:[file]} = await pool.query(`SELECT f.filename,f.mime_type,f.contents FROM registration_files f
      JOIN registrations r ON r.id=f.registration_id WHERE r.id=$1 AND f.field_id=$2 AND r.event_id=$3`,[registrationId,fieldId,event.id]);
    if (!file) throw new HttpError(404,'Attachment not found.');
    res.attachment(file.filename).type(file.mime_type).send(file.contents);
  });
  router.get('/:id/participants', async (req,res) => {
    const event = await findEvent(pool,req.params.id,req.org.id);
    const { q,ticket,from,to,page } = parse(filterSchema,req.query);
    if (from && to && from > to) throw new HttpError(422,'The end date must be on or after the start date.');
    const values = [event.id, q || null, ticket || null, from || null, to || null];
    const where = ` FROM registrations r JOIN tickets t ON t.id=r.ticket_id WHERE r.event_id=$1
       AND ($2::text IS NULL OR strpos(lower(r.participant_name),lower($2))>0 OR strpos(r.email,lower($2))>0 OR strpos(r.phone,$2)>0
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(r.answers) a WHERE a->>'type' IN ('phone','email') AND strpos(lower(a->>'value'),lower($2))>0))
       AND ($3::uuid IS NULL OR r.ticket_id=$3)
       AND ($4::date IS NULL OR r.created_at >= ($4::date::timestamp AT TIME ZONE 'UTC'))
       AND ($5::date IS NULL OR r.created_at < (($5::date+1)::timestamp AT TIME ZONE 'UTC'))`;
    const columns = 'SELECT r.id,r.participant_name,r.email,r.phone,r.created_at,r.answers,t.name AS ticket';
    const order = ' ORDER BY r.created_at DESC,r.id DESC';
    if (req.query.format === 'csv') {
      const { rows } = await pool.query(columns + where + order,values);
      const custom = new Map();
      for (const row of rows) for (const answer of row.answers) custom.set(answer.id,answer.label);
      const header = ['Registration ID','Name','Email','Phone','Ticket','Registered at (UTC)',...custom.values()];
      const lines = rows.map(row => {
        const answers = new Map(row.answers.map(item => [item.id,Array.isArray(item.value) ? item.value.join('; ') : item.value]));
        return [row.id,row.participant_name,row.email,row.phone,row.ticket,row.created_at.toISOString(),...[...custom.keys()].map(key => answers.get(key))];
      });
      return res.type('text/csv').attachment(event.slug+'-participants.csv').send('\uFEFF'+[header,...lines].map(line => line.map(csvCell).join(',')).join('\r\n'));
    }
    const [{rows},{rows:[{total}]}] = await Promise.all([
      pool.query(columns + where + order + ' LIMIT 20 OFFSET $6',[...values,(page-1)*20]),
      pool.query('SELECT count(*)::int AS total '+where,values)
    ]);
    res.json({rows,total,page});
  });
  return router;
}
