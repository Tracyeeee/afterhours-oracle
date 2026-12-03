import { env } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import { createApp } from '../../server/src/app.js';
import { D1Store } from './d1-store.js';

const { app } = createApp({
  secureCookie: !env.LOCAL_DEV,
  originFor: req => req.headers['x-oracle-origin'],
  clientIp: req => req.headers['x-oracle-client-ip'] || 'local',
}, new D1Store(env.DB));
app.listen(3000);
const api = httpServerHandler({ port: 3000 });
export default {
  async fetch(request, bindings, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      const headers = new Headers(request.headers);
      headers.set('x-oracle-origin',url.origin);
      headers.set('x-oracle-client-ip',request.headers.get('CF-Connecting-IP') || 'local');
      return api.fetch(new Request(request,{ headers }),bindings,ctx);
    }
    const response = await bindings.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set('X-Content-Type-Options','nosniff');
    headers.set('X-Frame-Options','DENY');
    headers.set('Referrer-Policy','same-origin');
    headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'");
    return new Response(response.body,{status:response.status,headers});
  },
};
