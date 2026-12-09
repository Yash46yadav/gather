import { HttpError } from './http.js';

const types = {png:'image/png',jpg:'image/jpeg',gif:'image/gif',webp:'image/webp'};
const filename = /^[a-f0-9-]{36}\.(png|jpg|gif|webp)$/;

export function createSupabaseMedia({url,key,bucket}, request = fetch) {
  const origin = new URL(url);
  if (origin.protocol !== 'https:' || origin.username || origin.password) {
    throw new Error('SUPABASE_URL must be an HTTPS project URL.');
  }
  const base = new URL('/storage/v1/object/',origin);
  const credentials = {apikey:key};
  if (!key.startsWith('sb_secret_')) credentials.authorization = `Bearer ${key}`;
  const send = (path,options = {}) => request(new URL(path,base),{
    ...options, headers:{...credentials,...options.headers},
    redirect:'error',signal:AbortSignal.timeout(12000)
  });
  const object = name => {
    if (!filename.test(name)) throw new HttpError(404,'Image not found.');
    return encodeURIComponent(bucket)+'/'+name;
  };
  async function transfer(path,options) {
    try { return await send(path,options); }
    catch { throw new HttpError(502,'Image storage is temporarily unavailable.'); }
  }

  return {
    async save(name,bytes) {
      const response = await transfer(object(name),{
        method:'POST',headers:{'content-type':types[name.split('.').at(-1)]},body:bytes
      });
      await response.body?.cancel();
      if (!response.ok) throw new HttpError(502,'Image storage could not save this upload.');
    },
    async load(name) {
      const path = object(name);
      const response = await transfer('authenticated/'+path);
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        if (response.status === 404 || ['NoSuchKey','not_found'].includes(error.code) || String(error.statusCode) === '404') return null;
        throw new HttpError(502,'Image storage could not retrieve this upload.');
      }
      return {type:types[name.split('.').at(-1)],bytes:Buffer.from(await response.arrayBuffer())};
    }
  };
}
