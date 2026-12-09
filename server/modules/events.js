import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { eventSchema } from '../../shared/schema.js';
import { transaction } from '../db.js';
import { HttpError, parse } from '../http.js';
import { requireOrg } from './auth.js';

export async function findEvent(db, id, org, lock = false) {
  if (!z.uuid().safeParse(id).success) throw new HttpError(404,'Event not found.');
  const { rows: [event] } = await db.query(
    'SELECT * FROM events WHERE id=$1 AND org_id=$2' + (lock ? ' FOR UPDATE' : ''), [id,org]);
  if (!event) throw new HttpError(404,'Event not found.');
  return event;
}
export async function ticketStats(db, id) {
  const { rows } = await db.query(
    `SELECT t.id,t.name,t.quantity,count(r.id)::int AS registered FROM tickets t
       LEFT JOIN registrations r ON r.ticket_id=t.id WHERE t.event_id=$1 GROUP BY t.id ORDER BY t.name`,[id]);
  return rows.map(ticket => ({ ...ticket, remaining: ticket.quantity-ticket.registered }));
}
export function presentEvent(event,tickets,includePrivate = false) {
  const { id,title,slug,status,capacity,config,manually_closed,starts_at,ends_at,opens_at,closes_at } = event;
  const registered = tickets.reduce((sum, ticket) => sum+ticket.registered,0);
  const remaining = Math.max(0,Math.min(capacity-registered,tickets.reduce((sum,ticket) => sum+ticket.remaining,0)));
  const now = Date.now();
  const reason = status === 'cancelled' ? 'This event has been cancelled.'
    : status !== 'published' ? 'This event is not published.'
    : manually_closed ? 'The organizer has closed registration.'
    : now < +new Date(opens_at) ? 'Registration has not opened yet.'
    : now >= +new Date(closes_at) ? 'Registration has ended.'
    : !remaining ? 'This event is sold out.' : '';
  return { ...config, ...(includePrivate ? { id, capacity, registered, moderated:event.moderated } : {}), title,slug,status, remaining, reason,
    manuallyClosed: manually_closed, startsAt: starts_at,endsAt: ends_at,opensAt: opens_at,closesAt: closes_at,
    tickets: includePrivate ? tickets : tickets.map(({id,name,remaining}) => ({id,name,remaining})) };
}
export async function saveEvent(db, org, data, id) {
  const { title,startsAt,endsAt,opensAt,closesAt,capacity,tickets,...config } = data;
  const values = [title,startsAt,endsAt,opensAt,closesAt,capacity,JSON.stringify(config)];
  const eventId = id ?? randomUUID();
  if (id) {
    await findEvent(db,id,org,true);
    const previous = await ticketStats(db,id);
    if (previous.reduce((sum,ticket) => sum+ticket.registered,0) > capacity) throw new HttpError(409,'Event capacity cannot be below existing registrations.');
    for (const ticket of previous.filter(item => item.registered)) {
      const replacement = tickets.find(item => item.id === ticket.id);
      if (!replacement || replacement.quantity < ticket.registered) throw new HttpError(409,`Keep at least ${ticket.registered} seats in ${ticket.name}.`);
    }
    await db.query('UPDATE events SET title=$1, starts_at=$2,ends_at=$3,opens_at=$4,closes_at=$5,capacity=$6,config=$7 WHERE id=$8',[...values,id]);
    await db.query('DELETE FROM tickets WHERE event_id=$1 AND id <> ALL($2::uuid[])',[id,tickets.map(ticket => ticket.id)]);
  } else {
    const base = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,65).replace(/-$/,'') || 'event';
    await db.query('INSERT INTO events (title,starts_at,ends_at,opens_at,closes_at,capacity,config,id,org_id,slug) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [...values,eventId,org,`${base}-${eventId.slice(0,8)}`]);
  }
  for (const ticket of tickets) {
    const result = await db.query(
      `INSERT INTO tickets (id,event_id,name,quantity) VALUES ($1,$2,$3,$4)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, quantity=excluded.quantity
       WHERE tickets.event_id=excluded.event_id`,[ticket.id,eventId,ticket.name,ticket.quantity]);
    if (!result.rowCount) throw new HttpError(409,'A ticket ID is already in use.');
  }
  return eventId;
}
export function eventsRouter(pool) {
  const router = Router();
  router.use(requireOrg(pool));
  router.get('/',async (req,res) => {
    const { rows: events } = await pool.query(
      `SELECT e.id,e.slug,e.title,e.status,e.moderated,e.starts_at,e.ends_at,e.manually_closed,
              e.config->>'category' AS category,e.config->>'banner' AS banner,
              (SELECT count(*)::int FROM registrations r WHERE r.event_id=e.id) AS registered
       FROM events e WHERE e.org_id=$1 ORDER BY starts_at ASC`,[req.org.id]);
    const { rows: recent } = await pool.query(
      `SELECT r.id,r.participant_name,r.email,r.created_at,e.title,e.id AS event_id
       FROM registrations r JOIN events e ON r.event_id=e.id WHERE e.org_id=$1 ORDER BY r.created_at DESC LIMIT 5`,[req.org.id]);
    res.json({ events,recent });
  });
  router.post('/',async (req,res) => {
    const data = parse(eventSchema,req.body);
    const id = await transaction(pool, db => saveEvent(db,req.org.id,data));
    res.status(201).json({id});
  });
  router.get('/:id',async (req,res) => {
    const event = await findEvent(pool,req.params.id,req.org.id);
    const [tickets,{rows:trend}] = await Promise.all([
      ticketStats(pool,event.id),
      pool.query(`WITH days AS (
        SELECT generate_series((now() AT TIME ZONE 'UTC')::date-13,(now() AT TIME ZONE 'UTC')::date,'1 day')::date AS day
      ), counts AS (
        SELECT (created_at AT TIME ZONE 'UTC')::date AS day,count(*)::int AS count FROM registrations
         WHERE event_id=$1 AND created_at>=((now() AT TIME ZONE 'UTC')::date-13)::timestamp AT TIME ZONE 'UTC' GROUP BY 1
      ) SELECT days.day::text AS day,coalesce(counts.count,0) AS count FROM days LEFT JOIN counts USING (day) ORDER BY days.day`,[event.id])
    ]);
    res.json({...presentEvent(event,tickets,true),trend});
  });
  router.put('/:id',async (req,res) => {
    const data = parse(eventSchema,req.body);
    await transaction(pool, db => saveEvent(db,req.org.id,data,req.params.id));
    res.sendStatus(204);
  });
  router.patch('/:id/status',async (req,res) => {
    const { action } = parse(z.object({action:z.enum(['publish','unpublish','close','reopen','cancel'])}),req.body);
    await transaction(pool, async db => {
      const event = await findEvent(db,req.params.id,req.org.id,true);
      if (event.status === 'cancelled') throw new HttpError(409,'This event has been cancelled.');
      const status = {publish:'published',unpublish:'draft',cancel:'cancelled'}[action] ?? event.status;
      const closed = action === 'close' || action === 'cancel' ? true : action === 'reopen' ? false : event.manually_closed;
      await db.query('UPDATE events SET status=$1,manually_closed=$2 WHERE id=$3',[status,closed,event.id]);
    });
    res.sendStatus(204);
  });
  router.delete('/:id',async (req,res) => {
    await transaction(pool,async db => {
      const event = await findEvent(db,req.params.id,req.org.id,true);
      if ((await ticketStats(db,event.id)).some(ticket => ticket.registered)) throw new HttpError(409,'Cancel events with registrations to preserve participant records.');
      await db.query('DELETE FROM events WHERE id=$1',[event.id]);
    });
    res.sendStatus(204);
  });
  return router;
}
