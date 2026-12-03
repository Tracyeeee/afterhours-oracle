import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

test('real Workers runtime and D1 preserve the complete card API contract', async t => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, scriptPath: fileURLToPath(new URL('../build/worker.js',import.meta.url)),
    compatibilityDate: '2025-09-15', compatibilityFlags: ['nodejs_compat'],
    d1Databases: { DB: 'oracle-test' }, bindings: { LOCAL_DEV: 'true' },
  }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  await db.exec(readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));
  const origin = 'https://oracle.test';
  const session = async () => {
    const response = await mf.dispatchFetch(origin+'/api/session');
    const data = await response.json();
    assert.equal(response.status,200);
    return { cookie: response.headers.get('set-cookie').split(';')[0], csrf: data.csrfToken };
  };
  const owner = await session(), other = await session();
  const call = async (who,route,body,key=randomUUID()) => {
    const response = await mf.dispatchFetch(origin+route,{ method: body === undefined ? 'GET':'POST',
      headers: { Cookie:who.cookie,Origin:origin,'Content-Type':'application/json','X-CSRF-Token':who.csrf,'Idempotency-Key':key },
      ...(body === undefined ? {}:{body:JSON.stringify(body)}) });
    return {status:response.status,data:await response.json()};
  };
  await t.test('health and metadata are available',async () => {
    assert.equal((await call(owner,'/api/health')).data.ok,true);
    assert.equal((await call(owner,'/api/config')).data.paymentsEnabled,false);
  });
  let moment;
  await t.test('fixed daily and weekly results survive concurrent requests',async () => {
    const results=await Promise.all(Array.from({length:6},()=>call(owner,'/api/draws',{kind:'daily',mood:'low'})));
    assert.equal(results.every(result=>result.status===200),true);
    assert.equal(new Set(results.map(result=>result.data.id)).size,1);
    assert.equal(results[0].data.title,undefined);
    const week=await call(owner,'/api/draws',{kind:'weekly'});
    assert.equal((await call(owner,'/api/draws',{kind:'weekly'})).data.id,week.data.id);
  });
  await t.test('moment retries reuse one committed result and reject changed payloads',async () => {
    const key=randomUUID();
    const body={kind:'moment',mood:'anxious'};
    const results=await Promise.all([call(owner,'/api/draws',body,key),call(owner,'/api/draws',body,key)]);
    assert.equal(results[0].status,200);assert.equal(results[1].status,200);
    assert.equal(results[0].data.id,results[1].data.id);moment=results[0].data;
    assert.equal((await call(owner,'/api/draws',{kind:'moment',mood:'low'},key)).status,409);
    assert.notEqual((await call(owner,'/api/draws',body)).data.id,moment.id);
  });
  await t.test('reveal is idempotent and another session cannot access records',async () => {
    assert.equal((await call(other,`/api/draws/${moment.id}`)).status,404);
    assert.equal((await call(other,`/api/draws/${moment.id}/reveal`,{})).status,404);
    const revealed=await call(owner,`/api/draws/${moment.id}/reveal`,{});
    assert.equal(revealed.data.revealed,true);assert.equal(revealed.data.mood,'anxious');
    assert.deepEqual((await call(owner,`/api/draws/${moment.id}/reveal`,{})).data,revealed.data);
    assert.equal((await call(other,'/api/draws')).data.total,0);
  });
  await t.test('history and CSRF remain protected',async () => {
    const history=await call(owner,'/api/draws?limit=50');
    assert.equal(history.data.total,4);
    assert.equal(history.data.records.filter(row=>row.revealed).length,1);
    assert.equal((await call({...owner,csrf:'0'.repeat(64)},'/api/draws',{kind:'moment'})).status,403);
  });
});
