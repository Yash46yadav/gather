import 'dotenv/config';
import { resolve } from 'node:path';
import { createApp } from './app.js';
import { makePool,migrate } from './db.js';
import { seed } from './seed.js';
import { createBrevoSender,startMailer } from './mail.js';
import { configureAdmin } from './modules/auth.js';
import { createSupabaseMedia } from './media.js';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL before starting Gather.');
const {SUPABASE_URL,SUPABASE_SECRET_KEY,SUPABASE_STORAGE_BUCKET,BREVO_API_KEY,BREVO_FROM_EMAIL} = process.env;
if ((SUPABASE_URL || SUPABASE_SECRET_KEY) && !(SUPABASE_URL && SUPABASE_SECRET_KEY)) {
  throw new Error('Set both SUPABASE_URL and SUPABASE_SECRET_KEY to enable hosted image storage.');
}
if (Boolean(BREVO_API_KEY) !== Boolean(BREVO_FROM_EMAIL)) {
  throw new Error('Set both BREVO_API_KEY and BREVO_FROM_EMAIL to enable hosted email.');
}
const mediaStorage = SUPABASE_URL ? createSupabaseMedia({
  url:SUPABASE_URL,key:SUPABASE_SECRET_KEY,bucket:SUPABASE_STORAGE_BUCKET || 'gather-media'
}) : undefined;
const send = BREVO_API_KEY ? createBrevoSender({apiKey:BREVO_API_KEY,email:BREVO_FROM_EMAIL}) : undefined;
const pool = makePool(process.env.DATABASE_URL);
await migrate(pool);
await configureAdmin(pool,process.env.ADMIN_EMAIL,process.env.ADMIN_PASSWORD);
if (process.env.DEMO_SEED === 'true') await seed(pool);
const stopMail = startMailer(pool,{
  send,
  host:process.env.SMTP_HOST || '127.0.0.1',port:Number(process.env.SMTP_PORT || 1025),
  user:process.env.SMTP_USER,password:process.env.SMTP_PASS,from:process.env.MAIL_FROM || 'Gather <events@gather.test>'
});
const port = Number(process.env.PORT || 3000);
const server = createApp(pool,{
  publicOrigin:process.env.PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL,
  mediaStorage,mediaDir:mediaStorage ? undefined : resolve(process.env.MEDIA_DIR || 'data/uploads'),staticDir:resolve('dist'),
  secureCookies:process.env.SECURE_COOKIES === 'true',trustProxy:Number(process.env.TRUST_PROXY || 0)
}).listen(port,() => console.log(`Gather is listening on port ${port}`));
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,() => {
  stopMail();
  server.close(async () => { await pool.end(); });
});
