const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('通信不可時は案内を表示し、APIと画像はキャッシュしない', async () => {
  const handlers = {};
  const offline = { status: 200, message: 'offline' };
  const self = { location: { origin: 'https://example.test' }, addEventListener: (name, handler) => { handlers[name] = handler; } };
  const caches = { match: async key => key === '/student/offline.html' ? offline : undefined };
  const script = fs.readFileSync(path.join(__dirname, '..', 'app', 'problem-management', 'webapp', 'service-worker.js'), 'utf8');
  vm.runInNewContext(script, { self, caches, URL, Response, fetch: async () => { throw new Error('offline'); } });
  let response;
  handlers.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://example.test/student/' }, respondWith: value => { response = value; } });
  assert.equal(await response, offline);
  for (const request of [
    { method: 'GET', mode: 'cors', url: 'https://example.test/odata/v4/student/Problems' },
    { method: 'GET', mode: 'no-cors', url: 'https://example.test/api/problems/1/image/problem' },
    { method: 'POST', mode: 'cors', url: 'https://example.test/api/problems' }
  ]) {
    let intercepted = false;
    handlers.fetch({ request, respondWith: () => { intercepted = true; } });
    assert.equal(intercepted, false);
  }
});
