import 'dotenv/config';
import { resolve } from 'node:path';
import { createApp } from './app.js';
import { makePool,migrate } from './db.js';
import { seed } from './seed.js';
import { startMailer } from './mail.js';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL before starting Gather.');
const pool = makePool(process.env.DATABASE_URL);
await migrate(pool);
if (process.env.DEMO_SEED === 'true') await seed(pool);
const stopMail = startMailer(pool,{
  host:process.env.SMTP_HOST || '127.0.0.1',port:Number(process.env.SMTP_PORT || 1025),
  user:process.env.SMTP_USER,password:process.env.SMTP_PASS,from:process.env.MAIL_FROM || 'Gather <events@gather.test>'
});
const port = Number(process.env.PORT || 3000);
const server = createApp(pool,{
  mediaDir:resolve(process.env.MEDIA_DIR || 'data/uploads'),staticDir:resolve('dist'),
  secureCookies:process.env.SECURE_COOKIES === 'true',trustProxy:Number(process.env.TRUST_PROXY || 0)
}).listen(port,() => console.log(`Gather is listening on port ${port}`));
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,() => {
  stopMail();
  server.close(async () => { await pool.end(); });
});
