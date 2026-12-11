import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, inject } from '../index.js';
import { createHostRunner, createManyWindowsTool } from '../host-runner.js';

const tasks = [
  { cwd: 'C:\\Projects\\a', prompt: 'Analyze A', title: 'A', agentPreset: 'creator' },
  { cwd: '/tmp/b', prompt: 'Analyze B', title: 'B' },
];
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const tick = () => new Promise(resolve => setImmediate(resolve));
function harness(overrides = {}) {
  const calls = [];
  let n = 0;
  const controller = {
    async create(request) { calls.push(['create', request]); return { sessionId: request.sessionId }; },
    async rename(request) { calls.push(['rename', request]); return { title: request.title, seq: 0 }; },
    async prompt(request, signal) { calls.push(['prompt', request, signal]); return { accepted: true }; },
    ...overrides,
  };
  return { runner: createHostRunner(controller, { uuid: () => `id-${++n}` }), calls, controller };
}

test('Host validates the whole 1–12 task batch before side effects', async () => {
  const { runner, calls } = harness();
  const invalid = [[], Array(13).fill(tasks[0]), [...tasks, { cwd: './relative', prompt: '' }],
    [{ cwd: 'C:\\a', prompt: 7 }], [{ cwd: 'C:\\a', prompt: '', title: 4 }],
    [{ cwd: 'C:\\a', prompt: '', agentPreset: ' ' }], Array(1)];
  for (const input of invalid) assert.throws(() => runner.prepare({ tasks: input }), /tasks/);
  assert.deepEqual(calls, []);
  const batch = await runner.prepare({ tasks: [{ cwd: '\\\\server\\share', prompt: '' }] });
  assert.equal(batch.rows[0].phase, 'ready');
  assert.equal(batch.rows[0].task.title, '#1');
});

test('prepare concurrently creates unique Sessions and applies confirmed Host titles without prompting', async () => {
  const gate = deferred();
  let creates = 0;
  const { runner, calls } = harness({ async create(request) { creates++; await gate.promise; return { sessionId: request.sessionId, agentPreset: 'active' }; } });
  const promise = runner.prepare({ tasks });
  assert.equal(creates, 2);
  gate.resolve();
  const batch = await promise;
  assert.equal(batch.started, false);
  assert.notEqual(batch.rows[0].sessionId, batch.rows[1].sessionId);
  assert.deepEqual(batch.rows.map(row => row.title), ['A', 'B']);
  assert.equal(batch.rows[0].agentPreset, 'active');
  assert.equal(calls.filter(([action]) => action === 'prompt').length, 0);
  assert.ok(!JSON.stringify(batch).includes('token='));
  assert.ok(batch.rows.every(row => !('url' in row)));
  batch.rows[0].task.prompt = 'mutated';
  assert.equal(runner.status({ batchId: batch.batchId }).rows[0].task.prompt, tasks[0].prompt);
});

test('start uses Promise.all, stable distinct request IDs, and locks before any await', async () => {
  const gate = deferred(), prompts = [];
  const { runner } = harness({ async prompt(request, signal) { prompts.push([request, signal]); await gate.promise; return { accepted: true }; } });
  const batch = await runner.prepare({ tasks });
  const pending = runner.start({ batchId: batch.batchId, timeZone: 'Asia/Shanghai' });
  assert.equal(prompts.length, 2);
  assert.throws(() => runner.start({ batchId: batch.batchId }), /already started/);
  const inFlight = runner.status({ batchId: batch.batchId });
  assert.equal(inFlight.started, true);
  assert.ok(inFlight.rows.every(row => row.phase === 'submitting'));
  assert.notEqual(prompts[0][0].requestId, prompts[1][0].requestId);
  assert.notEqual(prompts[0][0].sessionId, prompts[1][0].sessionId);
  assert.equal(prompts[0][0].mode, 'queue');
  assert.equal(prompts[0][0].clientTimeZone, 'Asia/Shanghai');
  assert.deepEqual(prompts[0][0].content, [{ type: 'text', text: 'Analyze A' }]);
  assert.ok(prompts[0][1] instanceof AbortSignal);
  gate.resolve();
  assert.ok((await pending).rows.every(row => row.phase === 'submitted'));
});

test('empty prompts stay idle without model calls and cannot be started twice', async () => {
  const { runner, calls } = harness();
  const batch = await runner.prepare({ tasks: [{ cwd: 'C:\\a', prompt: '  ' }] });
  const result = await runner.start({ batchId: batch.batchId });
  assert.equal(result.rows[0].phase, 'idle');
  assert.equal(calls.filter(([action]) => action === 'prompt').length, 0);
  assert.throws(() => runner.start({ batchId: batch.batchId }), /already started/);
});

test('failed and unknown create outcomes do not block successful tasks or retry creation', async () => {
  let count = 0;
  const { runner, calls } = harness({ async create(request) {
    if (++count === 1) throw Object.assign(new Error('invalid cwd'), { code: 'session/cwd-invalid' });
    if (count === 2) throw new Error('create disconnected');
    return { sessionId: request.sessionId };
  } });
  const batch = await runner.prepare({ tasks: [...tasks, { cwd: '/c', prompt: 'C' }] });
  assert.deepEqual(batch.rows.map(row => row.phase), ['failed', 'unknown', 'ready']);
  assert.ok(batch.rows[1].requestedSessionId);
  const result = await runner.start({ batchId: batch.batchId });
  assert.deepEqual(result.rows.map(row => row.phase), ['failed', 'unknown', 'submitted']);
  assert.equal(count, 3);
  assert.equal(calls.filter(([action]) => action === 'prompt').length, 1);
});

test('rename failure preserves Session readiness and records titleError', async () => {
  const { runner } = harness({ async rename() { throw new Error('no title service'); } });
  const batch = await runner.prepare({ tasks });
  assert.ok(batch.rows.every(row => row.phase === 'ready' && row.titleError === 'no title service'));
  assert.ok((await runner.start({ batchId: batch.batchId })).rows.every(row => row.phase === 'submitted'));
});

test('unknown prompt outcomes and definitive rejections remain distinguishable and never retry', async () => {
  let count = 0;
  const { runner } = harness({ async prompt() {
    if (++count === 1) throw new Error('disconnected');
    throw Object.assign(new Error('rejected'), { code: 'session/agent-busy' });
  } });
  const batch = await runner.prepare({ tasks });
  const result = await runner.start({ batchId: batch.batchId });
  assert.deepEqual(result.rows.map(row => row.phase), ['unknown', 'failed']);
  assert.throws(() => runner.start({ batchId: batch.batchId }), /already started/);
  assert.equal(count, 2);
});

test('bad time zone and unknown batch fail before prompt admission', async () => {
  const { runner, calls } = harness();
  assert.throws(() => runner.status({ batchId: 'foreign' }), /Unknown batchId/);
  const batch = await runner.prepare({ tasks });
  assert.throws(() => runner.start({ batchId: batch.batchId, timeZone: 'Mars/Base' }), /timeZone/);
  assert.equal(runner.status({ batchId: batch.batchId }).started, false);
  assert.equal(calls.filter(([action]) => action === 'prompt').length, 0);
});

test('tool prepare/start/status use the same Host state as UI routes', async () => {
  const { runner, calls } = harness();
  const tool = createManyWindowsTool(runner);
  assert.equal(tool.name, 'many_windows');
  assert.equal(tool.parameters.type, 'object');
  assert.equal(tool.output.schema.type, 'object');
  const exec = { signal: new AbortController().signal };
  const batch = await tool.execute({ action: 'prepare', tasks }, exec);
  const status = runner.status({ batchId: batch.batchId });
  assert.deepEqual(status, batch);
  const result = await tool.execute({ action: 'start', batchId: batch.batchId }, exec);
  assert.deepEqual(await tool.execute({ action: 'status', batchId: batch.batchId }, exec), result);
  assert.equal(calls.filter(([action]) => action === 'prompt').length, 2);
  await assert.rejects(tool.execute({ action: 'start', batchId: batch.batchId }, exec), /already started/);
  assert.deepEqual(JSON.parse(tool.output.render({}, result)[0].text), result);
  await assert.rejects(tool.execute({ action: 'bogus' }, exec), /action/);
});

test('dispose aborts in-flight prompt admission, waits for settlement, and denies new operations', async () => {
  let signal;
  const { runner } = harness({ async prompt(_request, value) {
    signal = value;
    await new Promise(resolve => value.addEventListener('abort', resolve, { once: true }));
    value.throwIfAborted();
  } });
  const batch = await runner.prepare({ tasks: [tasks[0]] });
  const start = runner.start({ batchId: batch.batchId });
  await runner.dispose();
  assert.equal(signal.aborted, true);
  assert.equal((await start).rows[0].phase, 'unknown');
  assert.throws(() => runner.status({ batchId: batch.batchId }), /unloaded/);
  assert.throws(() => runner.prepare({ tasks }), /unloaded/);
});

test('Host routes preserve launch bridge, no-store, explicit errors, shared tool state and cleanup', async () => {
  const { controller, calls } = harness();
  const routes = new Map();
  let tool, cleanup, disposed = 0;
  apply({
    sessionController: controller,
    effect(factory) { cleanup = factory(); return cleanup; },
    tools: { register(value) { tool = value; return () => { disposed++; }; } },
    webApp: { getAdvertisedUrl: () => 'http://localhost:3080/' },
    connection: {
      authenticatedUrl: url => `${url}?token=fixture-only`,
      fetch: { register(route) { routes.set(route.path, route); return () => { routes.delete(route.path); disposed++; }; } },
    },
  });
  assert.deepEqual(inject, ['connection', 'webApp', 'sessionController', 'tools']);
  const launch = routes.get('/api/many-windows/launch-url');
  assert.deepEqual(launch.methods, ['GET']);
  assert.equal((await (await launch.fetch()).json()).url, 'http://localhost:3080/?token=fixture-only');
  const invoke = async (action, body) => routes.get(`/api/many-windows/${action}`).fetch(new Request(`http://localhost/api/many-windows/${action}`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
  }));
  for (const action of ['prepare', 'start', 'status']) assert.deepEqual(routes.get(`/api/many-windows/${action}`).methods, ['POST']);
  const prepare = await invoke('prepare', { tasks });
  assert.equal(prepare.headers.get('cache-control'), 'no-store');
  const batch = await prepare.json();
  const result = await tool.execute({ action: 'start', batchId: batch.batchId }, { signal: new AbortController().signal });
  assert.deepEqual(await (await invoke('status', { batchId: batch.batchId })).json(), result);
  const repeated = await invoke('start', { batchId: batch.batchId });
  assert.equal(repeated.status, 409);
  assert.equal((await repeated.json()).error.definitive, true);
  assert.equal((await invoke('prepare', { tasks: [] })).status, 400);
  const badJson = await routes.get('/api/many-windows/prepare').fetch(new Request('http://localhost/api/many-windows/prepare', { method: 'POST', body: '{' }));
  assert.equal(badJson.status, 400);
  assert.equal(calls.filter(([action]) => action === 'prompt').length, 2);
  await cleanup();
  assert.equal(routes.size, 0);
  assert.equal(disposed, 5);
  await assert.rejects(tool.execute({ action: 'status', batchId: batch.batchId }), /unloaded/);
});

test('original launch-url hand-built apply stub remains compatible', async () => {
  let route;
  apply({ webApp: { getAdvertisedUrl: () => 'http://localhost/' }, connection: {
    authenticatedUrl: url => `${url}?token=fixture-only`, fetch: { register: value => { route = value; } },
  } });
  assert.equal(route.path, '/api/many-windows/launch-url');
  assert.equal((await route.fetch()).headers.get('pragma'), 'no-cache');
});
