import { Router } from 'express';
import { z } from 'zod';
import { transaction } from '../db.js';
import { HttpError,parse } from '../http.js';
import { requireOrg } from './auth.js';

export function adminRouter(pool) {
  const router = Router();
  router.use(requireOrg(pool,'admin'));
  router.get('/',async (req,res) => {
    const [organizations,events,totals,reports] = await Promise.all([
      pool.query(`SELECT id,name,email,active FROM organizations WHERE role='organizer' ORDER BY name`),
      pool.query(`SELECT e.id,e.title,e.slug,e.status,e.moderated,o.name AS organizer,o.active,
        (SELECT count(*)::int FROM event_reports r WHERE r.event_id=e.id AND r.resolved_at IS NULL) AS reports
        FROM events e JOIN organizations o ON o.id=e.org_id ORDER BY e.created_at DESC`),
      pool.query('SELECT count(*)::int AS registrations FROM registrations'),
      pool.query(`SELECT r.id,r.event_id,r.reason,r.created_at,e.title FROM event_reports r
        JOIN events e ON e.id=r.event_id WHERE r.resolved_at IS NULL ORDER BY r.created_at DESC`)
    ]);
    res.json({organizations:organizations.rows,events:events.rows,...totals.rows[0],reports:reports.rows});
  });
  router.patch('/organizations/:id',async (req,res) => {
    const id = parse(z.uuid(),req.params.id);
    const {active} = parse(z.object({active:z.boolean()}),req.body);
    await transaction(pool,async db => {
      const result = await db.query("UPDATE organizations SET active=$1 WHERE id=$2 AND role='organizer'",[active,id]);
      if (!result.rowCount) throw new HttpError(404,'Organization not found.');
      if (!active) await db.query('DELETE FROM sessions WHERE org_id=$1',[id]);
    });
    res.sendStatus(204);
  });
  router.patch('/events/:id',async (req,res) => {
    const id = parse(z.uuid(),req.params.id);
    const {moderated} = parse(z.object({moderated:z.boolean()}),req.body);
    await transaction(pool,async db => {
      const result = await db.query('UPDATE events SET moderated=$1 WHERE id=$2',[moderated,id]);
      if (!result.rowCount) throw new HttpError(404,'Event not found.');
      if (moderated) await db.query('UPDATE event_reports SET resolved_at=now() WHERE event_id=$1 AND resolved_at IS NULL',[id]);
    });
    res.sendStatus(204);
  });
  router.patch('/reports/:id/dismiss',async (req,res) => {
    const result = await pool.query('UPDATE event_reports SET resolved_at=now() WHERE id=$1 AND resolved_at IS NULL',
      [parse(z.uuid(),req.params.id)]);
    if (!result.rowCount) throw new HttpError(404,'Open report not found.');
    res.sendStatus(204);
  });
  return router;
}
