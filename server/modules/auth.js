import { createHash, randomBytes, randomUUID, scrypt as derive, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { emailSchema, loginSchema, signupSchema } from '../../shared/schema.js';
import { HttpError, parse } from '../http.js';
const scrypt = promisify(derive);
const cookie = 'gather_session';
const digest = token => createHash('sha256').update(token).digest('hex');
const duration = 7 * 24 * 60 * 60 * 1000;
const columns = 'id,name,email,phone,logo,description';

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await scrypt(password, salt, 64);
  return `${salt}:${hash.toString('hex')}`;
}
async function validPassword(password, stored) {
  const [salt, key] = (stored ?? `invalid:${'0'.repeat(128)}`).split(':');
  return timingSafeEqual(await scrypt(password, salt, 64), Buffer.from(key,'hex')) && Boolean(stored);
}
export function tokenFrom(req) {
  return req.headers.cookie?.match(/(?:^|;\s*)gather_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}
export async function configureAdmin(pool,email,password) {
  if (!email && !password) return;
  if (!email || !password || password.length < 14 || password.length > 128) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (14–128 characters) to enable the admin account.');
  }
  const address = emailSchema.parse(email);
  const {rows:[existing]} = await pool.query('SELECT id,role,password_hash FROM organizations WHERE email=$1',[address]);
  if (existing?.role === 'organizer') throw new Error('ADMIN_EMAIL must be different from your organizer email.');
  if (existing && await validPassword(password,existing.password_hash)) return;
  const passwordHash = await hashPassword(password);
  if (existing) {
    await pool.query('UPDATE organizations SET password_hash=$1 WHERE id=$2',[passwordHash,existing.id]);
    await pool.query('DELETE FROM sessions WHERE org_id=$1',[existing.id]);
    return;
  }
  const created = await pool.query(
    `INSERT INTO organizations (id,name,email,phone,password_hash,logo,description,role)
     VALUES ($1,'Platform administrator',$2,'',$3,'','','admin') ON CONFLICT (email) DO NOTHING`,
    [randomUUID(),address,passwordHash]);
  if (!created.rowCount) throw new Error('The admin email is already in use.');
}
export function requireOrg(pool, role = 'organizer') {
  return async (req, res, next) => {
    const token = tokenFrom(req);
    if (token) {
      const { rows: [org] } = await pool.query(
        `SELECT ${columns.split(',').map(column => `o.${column}`).join(',')}
           FROM sessions s JOIN organizations o ON o.id=s.org_id
          WHERE s.token_hash=$1 AND s.expires_at>now() AND o.active AND o.role=$2`, [digest(token),role]);
      if (org) {
        req.org = org;
        return next();
      }
    }
    throw new HttpError(401, 'Please sign in to continue.');
  };
}
export function authRouter(pool, secureCookies) {
  const router = Router();
  const options = { httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/' };
  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, message: { message: 'Too many attempts. Try again later.' } });
  async function signIn(req, res, org, status) {
    const token = randomBytes(32).toString('hex');
    const old = tokenFrom(req);
    if (old) await pool.query('DELETE FROM sessions WHERE token_hash=$1',[digest(old)]);
    await pool.query('INSERT INTO sessions VALUES ($1,$2,$3)', [digest(token), org.id, new Date(Date.now()+duration)]);
    res.cookie(cookie,token,{ ...options,maxAge:duration }).status(status).json(org);
  }
  router.post('/signup', limiter, async (req,res) => {
    const data = parse(signupSchema, req.body);
    const { rows: [org] } = await pool.query(
      `INSERT INTO organizations (id,name,email,phone,password_hash,logo,description) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (email) DO NOTHING RETURNING ${columns}`,
      [randomUUID(),data.name,data.email,data.phone,await hashPassword(data.password),data.logo,data.description]);
    if (!org) throw new HttpError(409,'An organization with that email already exists.');
    await signIn(req,res,org,201);
  });
  const logIn = role => async (req,res) => {
    const { email,password } = parse(loginSchema,req.body);
    const { rows: [org] } = await pool.query(`SELECT ${columns},password_hash FROM organizations WHERE email=$1 AND role=$2 AND active`,[email,role]);
    if (!(await validPassword(password,org?.password_hash))) throw new HttpError(401,'Incorrect email or password.');
    const { password_hash, ...profile } = org;
    await signIn(req,res,profile,200);
  };
  router.post('/login',limiter,logIn('organizer'));
  router.post('/admin/login',limiter,logIn('admin'));
  router.get('/admin/me',requireOrg(pool,'admin'),(req,res) => res.json(req.org));
  router.get('/me', requireOrg(pool), (req,res) => res.json(req.org));
  router.post('/logout', async (req,res) => {
    const token = tokenFrom(req);
    if (token) await pool.query('DELETE FROM sessions WHERE token_hash=$1',[digest(token)]);
    res.clearCookie(cookie,options).sendStatus(204);
  });
  return router;
}
