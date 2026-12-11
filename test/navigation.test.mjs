import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
let moduleDefinition;
vm.runInNewContext(await fs.readFile(new URL('../client.js', import.meta.url), 'utf8'), {
  window: { __ModuleLoader__: { load: value => { moduleDefinition = value; } } }, URL, URLSearchParams,
});
const { installTargetNavigation } = moduleDefinition.factory(() => ({}));
function store(initial) {
  let value = initial;
  const listeners = new Set();
  return { getSnapshot: () => value, subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    set(next) { value = next; for (const fn of listeners) fn(); }, listeners };
}
function setup({ sessionState = { phase: 'pending', byId: {} }, refresh } = {}) {
  const sessionList = store(sessionState), workspaceList = store({ phase: 'pending' });
  const opened = [], errors = [], timers = new Set();
  let refreshed = 0;
  const dispose = installTargetNavigation({
    target: 'target-id', sessions: { list: sessionList, refresh: async () => { refreshed++; await refresh?.(sessionList); } },
    workspaces: { list: workspaceList }, openSession: id => { opened.push(id); sessionList.set(sessionList.getSnapshot()); },
    onError: error => errors.push(error), schedule: fn => { timers.add(fn); return fn; }, cancel: fn => timers.delete(fn),
  });
  return { sessionList, workspaceList, opened, errors, timers, dispose, refreshed: () => refreshed };
}

test('waits for both baselines and selects the target once even on synchronous reentrancy', () => {
  const env = setup();
  env.sessionList.set({ phase: 'ready', byId: { 'target-id': {} } });
  assert.equal(env.opened.length, 0);
  env.workspaceList.set({ phase: 'ready' });
  env.workspaceList.set({ phase: 'ready' });
  assert.deepEqual(env.opened, ['target-id']);
  env.dispose();
  assert.equal(env.sessionList.listeners.size + env.workspaceList.listeners.size + env.timers.size, 0);
});

test('refreshes a missing target once before opening it', async () => {
  const env = setup({ sessionState: { phase: 'ready', byId: {} }, refresh: async list => {
    list.set({ phase: 'ready', byId: { 'target-id': {} } });
  } });
  env.workspaceList.set({ phase: 'ready' });
  await Promise.resolve();
  assert.deepEqual(env.opened, ['target-id']);
  assert.equal(env.refreshed(), 1);
  assert.equal(env.errors.length, 0);
  env.dispose();
});

test('reports a missing target rather than silently showing an unrelated session', async () => {
  const env = setup({ sessionState: { phase: 'ready', byId: {} } });
  env.workspaceList.set({ phase: 'ready' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(env.refreshed(), 1);
  assert.equal(env.errors[0], 'sessionNotFound');
  assert.equal(env.opened.length, 0);
  env.dispose();
});

test('disposal before readiness prevents late navigation', () => {
  const env = setup();
  env.dispose();
  env.sessionList.set({ phase: 'ready', byId: { 'target-id': {} } });
  env.workspaceList.set({ phase: 'ready' });
  assert.equal(env.opened.length, 0);
});
