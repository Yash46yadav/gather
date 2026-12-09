import nodemailer from 'nodemailer';
import { transaction } from './db.js';

export function createBrevoSender({ apiKey, email, name = 'Gather' }, request = fetch) {
  return async mail => {
    const response = await request('https://api.brevo.com/v3/smtp/email',{
      method:'POST',headers:{'api-key':apiKey,'content-type':'application/json'},
      signal:AbortSignal.timeout(12000),redirect:'error',
      body:JSON.stringify({
        sender:{email,name},to:[{email:mail.recipient}],subject:mail.subject,textContent:mail.body
      })
    });
    await response.body?.cancel();
    if (!response.ok) throw Object.assign(new Error('Brevo rejected the confirmation.'),{code:`BREVO_${response.status}`});
  };
}

function smtpSender(config) {
  const transport = nodemailer.createTransport({
    host: config.host, port: config.port, secure: config.port === 465,
    auth: config.user ? {user:config.user,pass:config.password} : undefined,
    connectionTimeout:5000,greetingTimeout:5000,socketTimeout:10000
  });
  return mail => transport.sendMail({
    from:config.from,to:mail.recipient,subject:mail.subject,text:mail.body,
    messageId:`<${mail.registration_id}@gather.events>`
  });
}

export function startMailer(pool, config) {
  const send = config.send ?? smtpSender(config);
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      for (let batch = 0; batch < 10; batch++) {
        const processed = await transaction(pool,async db => {
          const {rows:[mail]} = await db.query(
            'SELECT * FROM email_outbox WHERE sent_at IS NULL AND attempts<5 AND next_attempt<=now() ORDER BY next_attempt LIMIT 1 FOR UPDATE SKIP LOCKED');
          if (!mail) return false;
          try {
            await send(mail);
          } catch (error) {
            console.warn('Confirmation email retry scheduled',mail.registration_id,error.code);
            await db.query(
              "UPDATE email_outbox SET attempts=attempts+1,next_attempt=now()+make_interval(secs => 15*power(2,attempts)) WHERE registration_id=$1",[mail.registration_id]);
            return true;
          }
          await db.query('UPDATE email_outbox SET sent_at=now() WHERE registration_id=$1',[mail.registration_id]);
          return true;
        });
        if (!processed) break;
      }
    } catch (error) {
      console.error('Email job failed',error);
    } finally {
      busy = false;
    }
  },2000);
  timer.unref();
  return () => clearInterval(timer);
}
