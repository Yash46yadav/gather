import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import express from 'express';
import helmet from 'helmet';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { adminRouter } from './modules/admin.js';
import { authRouter, requireOrg } from './modules/auth.js';
import { eventsRouter } from './modules/events.js';
import { participantsRouter, publicRouter } from './modules/registrations.js';
import { HttpError } from './http.js';

function imageExtension(bytes) {
  if (bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) return 'png';
  if (bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))) return 'jpg';
  if (['GIF87a','GIF89a'].includes(bytes.toString('ascii',0,6))) return 'gif';
  if (bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP') return 'webp';
  throw new HttpError(422,'Upload a PNG, JPEG, GIF, or WebP image.');
}
export function createApp(pool,{ mediaDir, mediaStorage, publicOrigin, secureCookies = false, trustProxy = 0, staticDir } = {}) {
  const app = express();
  if (trustProxy) app.set('trust proxy', trustProxy);
  app.use(helmet({ contentSecurityPolicy: { directives: { 'upgrade-insecure-requests': secureCookies ? [] : null } } }));
  if (mediaDir) app.use('/media',express.static(mediaDir,{ maxAge:'7d', immutable:true }));
  if (mediaStorage) app.get('/media/:name',async (req,res) => {
    const image = await mediaStorage.load(req.params.name);
    if (!image) return res.sendStatus(404);
    res.type(image.type).set('Cache-Control','public, max-age=604800, immutable').send(image.bytes);
  });
  app.use('/api',express.json({limit:'512kb'}), (req,res,next) => {
    res.set('Cache-Control','no-store');
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.get('X-Gather-Request') !== '1') {
      return next(new HttpError(403,'Missing request header.'));
    }
    next();
  });
  app.get('/api/health',async (req,res) => { await pool.query('SELECT 1'); res.json({status:'ok'}); });
  app.use('/api/auth',authRouter(pool,secureCookies));
  app.use('/api/events',eventsRouter(pool));
  app.use('/api/events',participantsRouter(pool));
  app.use('/api/admin',adminRouter(pool));
  app.use('/api/public/events',publicRouter(pool,publicOrigin));
  if (mediaDir || mediaStorage) {
    const upload = multer({storage:multer.memoryStorage(),limits:{fileSize:3*1024*1024,files:1,fields:0}});
    const limit = rateLimit({windowMs:60*60*1000,limit:30,message:{message:'Upload limit reached. Try again later.'}});
    app.post('/api/media',limit,(req,res,next) => req.query.purpose === 'signup' ? next() : requireOrg(pool)(req,res,next),
      upload.single('image'),async (req,res) => {
        if (!req.file) throw new HttpError(422,'Choose an image.');
        const name = `${randomUUID()}.${imageExtension(req.file.buffer)}`;
        if (mediaStorage) await mediaStorage.save(name,req.file.buffer);
        else {
          await mkdir(mediaDir,{recursive:true});
          await writeFile(resolve(mediaDir,name),req.file.buffer,{flag:'wx'});
        }
        res.status(201).json({url:'/media/'+name});
      });
  }
  app.use('/api',(req,res) => res.status(404).json({message:'Endpoint not found.'}));
  app.use('/media',(req,res) => res.sendStatus(404));
  if (staticDir) {
    app.use(express.static(staticDir));
    app.get(/.*/, (req,res) => res.sendFile(resolve(staticDir,'index.html')));
  }
  app.use((error,req,res,next) => {
    if (res.headersSent) return next(error);
    const status = ['LIMIT_FILE_SIZE','LIMIT_FIELD_VALUE'].includes(error.code) ? 413
      : error instanceof multer.MulterError ? 422
      : error instanceof HttpError || error.status === 400 || error.status === 413 ? error.status : 500;
    if (status === 500) console.error(error);
    const message = status === 500 ? 'Something went wrong. Try again.'
      : status === 413 ? 'The upload or request is too large.' : status === 400 ? 'Invalid request body.' : error.message;
    res.status(status).json({message,details:error.details});
  });
  return app;
}
