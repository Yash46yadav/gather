import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { createSupabaseMedia } from '../server/media.js';
import { createBrevoSender } from '../server/mail.js';

test('hosted media round-trips through an unchanged Gather URL', async () => {
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5n8AAAAASUVORK5CYII=','base64');
  const objects = new Map();
  const mediaStorage = createSupabaseMedia({
    url:'https://project.supabase.co',key:'sb_secret_demo',bucket:'gather-media'
  },async (url,options) => {
    assert.equal(url.origin,'https://project.supabase.co');
    assert.equal(options.headers.apikey,'sb_secret_demo');
    assert.equal(options.headers.authorization,undefined);
    assert.equal(options.redirect,'error');
    const name = url.pathname.split('/').at(-1);
    if (options.method === 'POST') {
      assert.equal(options.headers['content-type'],'image/png');
      assert.match(url.pathname,/^\/storage\/v1\/object\/gather-media\//);
      objects.set(name,Buffer.from(options.body));
      return Response.json({Key:name});
    }
    assert.match(url.pathname,/^\/storage\/v1\/object\/authenticated\/gather-media\//);
    return objects.has(name) ? new Response(objects.get(name)) :
      Response.json({statusCode:'404',error:'Object not found'},{status:400});
  });
  const app = request(createApp(null,{mediaStorage}));
  const {body:{url}} = await app.post('/api/media?purpose=signup').set('X-Gather-Request','1')
    .attach('image',image,'image.png').expect(201);
  assert.match(url,/^\/media\/[a-f0-9-]{36}\.png$/);
  const result = await app.get(url).expect(200).expect('Content-Type',/image\/png/);
  assert.deepEqual(result.body,image);
  await app.get('/media/missing.png').expect(404);
  await app.get('/media/11111111-1111-1111-1111-111111111111.png').expect(404);
});

test('storage provider failures become a retryable response without exposing credentials', async () => {
  const mediaStorage = createSupabaseMedia({
    url:'https://project.supabase.co',key:'sb_secret_demo',bucket:'gather-media'
  },async () => { throw new Error('Upstream error with private details'); });
  const result = await request(createApp(null,{mediaStorage})).get('/media/11111111-1111-1111-1111-111111111111.png').expect(502);
  assert.deepEqual(result.body,{message:'Image storage is temporarily unavailable.'});
});

test('Brevo receives a server-side transactional email and reports failures for retry', async () => {
  let status = 201;
  const send = createBrevoSender({apiKey:'test-key',email:'sender@example.test'},async (url,options) => {
    assert.equal(url,'https://api.brevo.com/v3/smtp/email');
    assert.equal(options.method,'POST');
    assert.equal(options.headers['api-key'],'test-key');
    assert.deepEqual(JSON.parse(options.body),{
      sender:{email:'sender@example.test',name:'Gather'},
      to:[{email:'attendee@example.test'}],subject:'Confirmed',textContent:'Registration ID: 123'
    });
    return Response.json({},{status});
  });
  const mail = {recipient:'attendee@example.test',subject:'Confirmed',body:'Registration ID: 123'};
  await send(mail);
  status = 429;
  await assert.rejects(()=>send(mail),{code:'BREVO_429'});
});
