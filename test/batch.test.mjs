import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

let definition;
vm.runInNewContext(await fs.readFile(new URL('../client.js', import.meta.url), 'utf8'), {
  window: { __ModuleLoader__: { load: value => { definition = value; } } }, URL, URLSearchParams,
});
const { createRunner, normalizeTasks, buildWindowTasks, resolveLaunchUrl } = definition.factory(() => ({}));

test('Desktop launch links use the owned HTTP Host instead of the custom page origin', () => {
  const launch = 'http://127.0.0.1:63627/?token=fixture-only';
  assert.equal(resolveLaunchUrl(launch, 'dsh-app://app/', 'http://127.0.0.1:63627', 'auth'), launch);
  assert.throws(() => resolveLaunchUrl(launch, 'dsh-app://app/', undefined, 'auth'), /auth/);
  assert.throws(() => resolveLaunchUrl(launch, 'dsh-app://other/', 'http://127.0.0.1:63627', 'auth'), /auth/);
  assert.throws(() => resolveLaunchUrl('http://127.0.0.1:9999/?token=x', 'dsh-app://app/', 'http://127.0.0.1:63627', 'auth'), /auth/);
});

test('browser launch links remain same-origin and reject invalid or credentialed destinations', () => {
  const launch = 'https://dsh.example/mount/?token=fixture-only';
  assert.equal(resolveLaunchUrl(launch, 'https://dsh.example/mount/', undefined, 'auth'), launch);
  for (const value of ['https://other.example/?token=x', 'javascript:alert(1)', 'not a URL', 'https://user:pass@dsh.example/']) {
    assert.throws(() => resolveLaunchUrl(value, 'https://dsh.example/', undefined, 'auth'), /auth/);
  }
});

test('window count expands a shared task into distinct named tasks without mutating input', () => {
  const template = [{ cwd: 'C:\\Projects\\a', prompt: 'same operation', title: 'shared', agentPreset: ' standard ' }];
  const result = buildWindowTasks(template, 3, true, 'invalid', i => `Window ${i}`);
  assert.equal(result.length, 3);
  assert.equal(new Set(result.map(task => task.title)).size, 3);
  assert.ok(result.every(task => task.prompt === 'same operation' && task.agentPreset === 'standard'));
  assert.notEqual(result[0], result[1]);
  assert.ok(Object.isFrozen(result[0]));
  assert.throws(() => { result[0].prompt = 'changed'; }, TypeError);
  assert.equal(result[1].prompt, 'same operation');
  assert.equal(template[0].prompt, 'same operation');
  assert.equal(buildWindowTasks(template, 1, true, 'invalid', String).length, 1);
  assert.equal(buildWindowTasks(template, 12, true, 'invalid', String).length, 12);
  for (const count of [0, 13, 1.5, NaN]) assert.throws(() => buildWindowTasks(template, count, true, 'invalid', String), /invalid/);
});

test('individual window configuration keeps its own task and validates the selected count', () => {
  const input = [{ cwd: '/a', prompt: 'A', agentPreset: '' }, { cwd: '/b', prompt: 'B', agentPreset: '' }];
  const result = buildWindowTasks(input, 2, false, 'invalid', String);
  assert.equal(result[0].prompt, 'A');
  assert.equal(result[1].prompt, 'B');
  assert.ok(!('agentPreset' in result[0]));
  assert.throws(() => buildWindowTasks(input, 3, false, 'invalid', String), /invalid/);
});
const tasks = [{ cwd: 'C:\\Projects\\a', prompt: 'Analyze A', title: 'A' }, { cwd: '/projects/b', prompt: '', title: 'B' }];
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
function setup(overrides = {}) {
  const calls = [], events = [];
  let saved;
  const runner = createRunner({
    api: async (action, input) => {
      calls.push({ action, input }); events.push(action);
      if (action === 'prepare') saved = { batchId: 'batch-1', started: false, rows: input.tasks.map((task, i) => ({ task, sessionId: `s${i}`, phase: 'ready' })) };
      if (action === 'start') saved = { ...saved, started: true, rows: saved.rows.map(row => ({ ...row, phase: row.task.prompt ? 'submitted' : 'idle' })) };
      return saved;
    },
    getLaunchUrl: async () => 'http://127.0.0.1:3080/?token=fixture-only',
    openWindow: () => { events.push('window'); return {}; },
    timeZone: () => 'Asia/Shanghai', t: key => key,
    ...overrides,
  });
  return { runner, calls, events };
}

test('validates the entire task plan before contacting Host', async () => {
  const { runner, calls } = setup();
  await assert.rejects(runner.prepare([...tasks, { cwd: './relative', prompt: '' }]), /invalid/);
  assert.equal(calls.length, 0);
  assert.throws(() => normalizeTasks([], 'invalid'), /invalid/);
  assert.throws(() => normalizeTasks(Array(13).fill(tasks[0]), 'invalid'), /invalid/);
  assert.throws(() => normalizeTasks([{ cwd: 'C:\\a', prompt: '', agentPreset: ' ' }], 'invalid'), /invalid/);
  assert.equal(normalizeTasks([{ cwd: '\\\\server\\share', prompt: '' }], 'invalid')[0].cwd, '\\\\server\\share');
});

test('authentication failure creates no sessions', async () => {
  const { runner, calls } = setup({ getLaunchUrl: async () => { throw new Error('auth'); } });
  await assert.rejects(runner.prepare(tasks), /auth/);
  assert.equal(calls.length, 0);
});

test('uses Host prepare and gives each confirmed session its own hash URL', async () => {
  const { runner, calls } = setup();
  const batch = await runner.prepare(tasks);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, 'prepare');
  for (const row of batch.rows) {
    const url = new URL(row.url);
    assert.equal(url.searchParams.get('token'), 'fixture-only');
    assert.equal(new URLSearchParams(url.hash.slice(1)).get('dsh-many-windows'), row.sessionId);
  }
});

test('opens windows synchronously before the shared Host start operation, never twice', async () => {
  const { runner, events, calls } = setup();
  const batch = await runner.prepare(tasks);
  const pending = runner.start(batch);
  assert.deepEqual(events, ['prepare', 'window', 'window', 'start']);
  await pending;
  assert.equal(batch.rows[0].phase, 'submitted');
  assert.equal(batch.rows[1].phase, 'idle');
  assert.equal(calls[1].input.timeZone, 'Asia/Shanghai');
  await assert.rejects(runner.start(batch), /started/);
});

test('manual reopen clears stale popup warnings and notifies even when opening throws', async () => {
  let result = null, notifications = 0;
  const { runner } = setup({ openWindow: () => { if (result instanceof Error) throw result; return result; }, notify: () => notifications++ });
  const batch = await runner.prepare(tasks);
  await runner.start(batch);
  const row = batch.rows[0];
  assert.equal(row.windowUnconfirmed, true);
  const before = notifications;
  result = {}; runner.open(row, batch);
  assert.equal(row.windowUnconfirmed, false);
  result = null; runner.open(row, batch);
  assert.equal(row.windowUnconfirmed, true);
  result = new Error('blocked'); runner.open(row, batch);
  assert.equal(row.windowUnconfirmed, true);
  assert.equal(notifications, before + 3);
});

test('unknown submission is never automatically retried, status can reconcile it', async () => {
  let starts = 0, state;
  const { runner } = setup({ api: async (action, input) => {
    if (action === 'prepare') return state = { batchId: 'b', started: false, rows: input.tasks.map((task, i) => ({ task, sessionId: `s${i}`, phase: 'ready' })) };
    if (action === 'start') { starts++; throw new Error('disconnected'); }
    return { ...state, started: true, rows: state.rows.map(row => ({ ...row, phase: 'submitted' })) };
  } });
  const batch = await runner.prepare(tasks);
  await runner.start(batch, { openWindows: false });
  assert.equal(batch.rows[0].phase, 'unknown');
  await assert.rejects(runner.start(batch), /started/);
  await runner.status(batch);
  assert.equal(starts, 1);
  assert.equal(batch.rows[0].phase, 'submitted');
  assert.equal(batch.rows[0].error, undefined);
  assert.ok(batch.rows[0].url);
});

test('rejects overlapping, foreign, and disposed operations', async () => {
  const gate = deferred();
  const { runner } = setup({ getLaunchUrl: () => gate.promise });
  const pending = runner.prepare(tasks);
  await assert.rejects(runner.prepare(tasks), /busy/);
  gate.resolve('http://127.0.0.1:3080/');
  const batch = await pending;
  await assert.rejects(runner.start({ ...batch }), /noBatch/);
  runner.dispose();
  await assert.rejects(runner.start(batch), /unavailable/);
});
