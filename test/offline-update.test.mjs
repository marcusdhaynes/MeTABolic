import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('online app code refreshes, offline fallback stays scoped, no forced takeover', async () => {
  const scope = 'https://example.test/MeTABolic/';
  const prefix = 'metabolic-shell-v9:' + encodeURIComponent(scope) + ':';
  const appUrl = scope + 'app.mjs';
  const handlers = {};
  const deleted = [];
  const existing = new Map([[appUrl,'old app'], [scope+'index.html','offline index']]);
  let online = true;
  let cacheName;
  const storage = {
    addAll(files) { assert.ok(Array.from(files).every(x => x.startsWith(scope))); },
    match(req) { return existing.get(typeof req === 'string' ? req : req.url); },
    put(req, body) { existing.set(req.url,body); }
  };
  vm.runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url),'utf8'), {
    URL, Set,
    self: {
      registration: { scope },
      addEventListener(type, handler) { handlers[type] = handler; },
      skipWaiting() { throw Error('must not prematurely activate'); },
      clients: { claim() { throw Error('must not take over open tabs'); } }
    },
    caches: {
      async open(key) { cacheName = key; return storage; },
      async keys() { return [prefix + 'old', cacheName, 'metabolic-shell-v8', 'another-app']; },
      async delete(key) { deleted.push(key); }
    },
    async fetch(req, opts) {
      assert.equal(opts.cache, 'no-cache');
      if (!online) throw Error('offline');
      return { ok: true, type: 'basic', redirected: false, clone() { return 'new app'; } };
    }
  });
  for (const type of ['install','activate']) await new Promise(resolve => handlers[type]({ waitUntil: resolve }));
  assert.deepEqual(deleted,[prefix + 'old']);
  function get(url, method = 'GET', mode = 'same-origin') {
    let result;
    handlers.fetch({ request: {url,method,mode}, respondWith(promise) { result = promise; } });
    return result;
  }
  assert.equal(get(scope + 'api/log'),undefined);
  assert.equal(get(appUrl,'POST'),undefined);
  assert.equal(get('https://example.test/Somniel/app.mjs'),undefined);
  assert.equal((await get(appUrl)).ok,true);
  assert.equal(existing.get(appUrl),'new app');
  online = false;
  assert.equal(await get(appUrl),'new app');
  assert.equal(await get(scope+'?theme=dark','GET','navigate'),'offline index');
});
