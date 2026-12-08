import { createHash, randomBytes, randomUUID, scrypt as derive, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { loginSchema, signupSchema } from '../../shared/schema.js';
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
export function requireOrg(pool) {
  return async (req, res, next) => {
    const token = tokenFrom(req);
    if (token) {
      const { rows: [org] } = await pool.query(
        `SELECT ${columns.split(',').map(column => `o.${column}`).join(',')}
           FROM sessions s JOIN organizations o ON o.id=s.org_id
          WHERE s.token_hash=$1 AND s.expires_at>now()`, [digest(token)]);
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
      `INSERT INTO organizations VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (email) DO NOTHING RETURNING ${columns}`,
      [randomUUID(),data.name,data.email,data.phone,await hashPassword(data.password),data.logo,data.description]);
    if (!org) throw new HttpError(409,'An organization with that email already exists.');
    await signIn(req,res,org,201);
  });
  router.post('/login', limiter, async (req,res) => {
    const { email,password } = parse(loginSchema,req.body);
    const { rows: [org] } = await pool.query(`SELECT ${columns},password_hash FROM organizations WHERE email=$1`,[email]);
    if (!(await validPassword(password,org?.password_hash))) throw new HttpError(401,'Incorrect email or password.');
    const { password_hash, ...profile } = org;
    await signIn(req,res,profile,200);
  });
  router.get('/me', requireOrg(pool), (req,res) => res.json(req.org));
  router.post('/logout', async (req,res) => {
    const token = tokenFrom(req);
    if (token) await pool.query('DELETE FROM sessions WHERE token_hash=$1',[digest(token)]);
    res.clearCookie(cookie,options).sendStatus(204);
  });
  return router;
}
