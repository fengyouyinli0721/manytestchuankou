import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { apply as applyHost } from '../index.js';

const source = await fs.readFile(new URL('../client.js', import.meta.url), 'utf8');
let definition;
vm.runInNewContext(source, { window: { __ModuleLoader__: { load(value) { definition = value; } } }, URL, URLSearchParams });
const { createRunner, normalizeTasks, installTargetNavigation } = definition.factory(() => ({}));
const tasks = [
  { cwd: 'C:\\Projects\\a', prompt: 'Analyze A', title: 'A' },
  { cwd: 'C:\\Projects\\b', prompt: 'Analyze B', title: 'B' },
];
function harness(overrides = {}) {
  const calls = [], windows = [];
  let sequence = 0;
  const runner = createRunner({
    rpc: async (method, args) => {
      calls.push({ method, args });
      return method === 'session/create' ? { sessionId: `s${++sequence}` } : { accepted: true };
    },
    getLaunchUrl: async () => 'http://127.0.0.1:3080/?token=fixture-only',
    openWindow: (url, id) => { windows.push({ url, id }); return {}; },
    uuid: () => `request-${++sequence}`, timeZone: () => 'Asia/Shanghai', t: key => key,
    ...overrides,
  });
  return { runner, calls, windows };
}
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

test('validates the entire batch before creating anything', async () => {
  const { runner, calls } = harness();
  await assert.rejects(runner.prepare([...tasks, { cwd: './relative', prompt: '' }]), /invalid/);
  assert.equal(calls.length, 0);
  assert.throws(() => normalizeTasks([], 'invalid'), /invalid/);
  assert.throws(() => normalizeTasks(Array(13).fill(tasks[0]), 'invalid'), /invalid/);
  assert.throws(() => normalizeTasks([{ cwd: 'C:\\a', prompt: 7 }], 'invalid'), /invalid/);
  assert.throws(() => normalizeTasks([{ cwd: 'C:\\a', prompt: '', agentPreset: ' ' }], 'invalid'), /invalid/);
  assert.equal(normalizeTasks([{ cwd: '/tmp/project', prompt: '' }], 'invalid')[0].cwd, '/tmp/project');
  assert.equal(normalizeTasks([{ cwd: '\\\\server\\share', prompt: '' }], 'invalid')[0].cwd, '\\\\server\\share');
});

test('launch URL failure creates no sessions', async () => {
  const { runner, calls } = harness({ getLaunchUrl: async () => { throw new Error('auth'); } });
  await assert.rejects(runner.prepare(tasks), /auth/);
  assert.equal(calls.length, 0);
});

test('session creation runs concurrently and does not submit prompts during preparation', async () => {
  const gate = deferred();
  let creates = 0;
  const { runner } = harness({ rpc: async method => {
    assert.equal(method, 'session/create');
    const id = ++creates;
    await gate.promise;
    return { sessionId: `parallel-${id}` };
  } });
  const pending = runner.prepare(tasks);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(creates, 2, 'both creates must begin before either resolves');
  gate.resolve();
  const batch = await pending;
  assert.equal(batch.rows[0].sessionId, 'parallel-1');
  assert.equal(batch.rows[1].sessionId, 'parallel-2');
  for (const row of batch.rows) {
    assert.equal(row.phase, 'ready');
    const url = new URL(row.url);
    assert.equal(url.searchParams.get('token'), 'fixture-only');
    assert.equal(new URLSearchParams(url.hash.slice(1)).get('dsh-many-windows'), row.sessionId);
  }
});

test('opens all windows synchronously, then submits all prompts concurrently to distinct sessions', async () => {
  const events = [], gate = deferred();
  let id = 0;
  const { runner } = harness({
    openWindow: () => { events.push('window'); return {}; },
    rpc: async method => {
      if (method === 'session/create') return { sessionId: `id-${++id}` };
      events.push('prompt');
      await gate.promise;
      return { accepted: true };
    },
  });
  const batch = await runner.prepare(tasks);
  const pending = runner.start(batch);
  assert.deepEqual(events, ['window', 'window', 'prompt', 'prompt']);
  assert.ok(batch.rows.every(row => row.phase === 'submitting'));
  gate.resolve();
  await pending;
  assert.ok(batch.rows.every(row => row.phase === 'submitted'));
  assert.notEqual(batch.rows[0].requestId, batch.rows[1].requestId);
  await assert.rejects(runner.start(batch), /started/);
});

test('popup blocking or shell forwarding never drops the task', async () => {
  const { runner, calls } = harness({ openWindow: () => null });
  const batch = await runner.prepare(tasks);
  await runner.start(batch);
  assert.ok(batch.rows.every(row => row.windowUnconfirmed && row.phase === 'submitted'));
  const prompts = calls.filter(call => call.method === 'session/prompt');
  assert.equal(prompts.length, 2);
  assert.notEqual(prompts[0].args.request.sessionId, prompts[1].args.request.sessionId);
  assert.equal(prompts[0].args.request.mode, 'queue');
  assert.equal(prompts[0].args.request.content[0].text, 'Analyze A');
  assert.equal(prompts[0].args.request.clientTimeZone, 'Asia/Shanghai');
});

test('empty prompts only open idle sessions and never call the model', async () => {
  const { runner, calls } = harness();
  const batch = await runner.prepare([{ cwd: 'C:\\Projects\\a', prompt: '  ' }]);
  await runner.start(batch, { openWindows: false });
  assert.equal(batch.rows[0].phase, 'idle');
  assert.equal(calls.filter(call => call.method === 'session/prompt').length, 0);
});

test('a failed create does not prevent other tasks from starting', async () => {
  let count = 0;
  const { runner } = harness({ rpc: async method => {
    if (method === 'session/prompt') return { accepted: true };
    if (++count === 1) { const error = new Error('bad cwd'); error.definitive = true; throw error; }
    return { sessionId: 'good' };
  } });
  const batch = await runner.prepare(tasks);
  assert.equal(batch.rows[0].phase, 'failed');
  await runner.start(batch);
  assert.equal(batch.rows[1].phase, 'submitted');
  assert.equal(batch.rows[0].error, 'bad cwd');
});

test('unknown prompt outcomes are not retried; definitive Host rejections stay distinguishable', async () => {
  let prompts = 0;
  const { runner } = harness({ rpc: async method => {
    if (method === 'session/create') return { sessionId: `s-${++prompts}` };
    prompts++;
    if (prompts === 3) throw new Error('disconnected');
    const error = new Error('rejected'); error.definitive = true; throw error;
  } });
  const batch = await runner.prepare(tasks);
  await runner.start(batch, { openWindows: false });
  assert.equal(batch.rows[0].phase, 'unknown');
  assert.equal(batch.rows[1].phase, 'failed');
  assert.equal(prompts, 4);
  await assert.rejects(runner.start(batch), /started/);
});

test('rejects overlapping batches and copied or foreign batches', async () => {
  const gate = deferred();
  const { runner } = harness({ getLaunchUrl: () => gate.promise });
  const pending = runner.prepare(tasks);
  await assert.rejects(runner.prepare(tasks), /busy/);
  gate.resolve('http://127.0.0.1:3080/?token=fixture-only');
  const batch = await pending;
  await assert.rejects(runner.start({ ...batch }), /noBatch/);
  runner.dispose();
  await assert.rejects(runner.prepare(tasks), /unavailable/);
});

test('Host bridge uses official authentication, a read-only owner route, and no caching', async () => {
  let route;
  applyHost({
    webApp: { getAdvertisedUrl: () => 'http://localhost:3080/' },
    connection: {
      authenticatedUrl: url => `${url}?token=fixture-only`,
      fetch: { register: value => { route = value; } },
    },
  });
  assert.equal(route.path, '/api/many-windows/launch-url');
  assert.deepEqual(route.methods, ['GET']);
  const response = await route.fetch();
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await response.json()).url, 'http://localhost:3080/?token=fixture-only');
});
