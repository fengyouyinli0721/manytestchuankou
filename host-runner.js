import { randomUUID } from 'node:crypto';

export class ManyWindowsError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'ManyWindowsError';
    this.code = code;
    this.status = status;
    this.definitive = true;
  }
}

const fail = (code, message, status) => { throw new ManyWindowsError(code, message, status); };
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const messageOf = error => error instanceof Error ? error.message : String(error);

/** Validate the complete batch before creating its first Session. */
export function normalizeTasks(tasks) {
  if (!Array.isArray(tasks) || tasks.length < 1 || tasks.length > 12) {
    fail('many-windows/invalid-tasks', 'tasks must contain 1–12 tasks');
  }
  return Array.from(tasks, (task, index) => {
    const at = `tasks[${index}]`;
    if (!isRecord(task) || typeof task.cwd !== 'string' || typeof task.prompt !== 'string') {
      fail('many-windows/invalid-tasks', `${at} requires string cwd and prompt`);
    }
    const cwd = task.cwd.trim();
    if (!/^(?:[A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\]+|\/)/.test(cwd) || /[\x00-\x1f]/.test(cwd)) {
      fail('many-windows/invalid-tasks', `${at}.cwd must be an absolute path`);
    }
    if (task.title !== undefined && (typeof task.title !== 'string' || task.title.length > 120)) {
      fail('many-windows/invalid-tasks', `${at}.title must be a string of at most 120 characters`);
    }
    if (task.agentPreset !== undefined && (typeof task.agentPreset !== 'string' || !task.agentPreset.trim())) {
      fail('many-windows/invalid-tasks', `${at}.agentPreset must be a non-empty string`);
    }
    return Object.freeze({
      cwd, prompt: task.prompt, title: task.title || `#${index + 1}`,
      ...(task.agentPreset === undefined ? {} : { agentPreset: task.agentPreset.trim() }),
    });
  });
}

function canonicalTimeZone(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || (value !== 'UTC' && !/^[A-Za-z_]+\/[A-Za-z0-9_+\-/]+$/.test(value))) {
    fail('many-windows/invalid-time-zone', 'timeZone must be UTC or a valid IANA Area/Location name');
  }
  try { return new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions().timeZone; }
  catch { fail('many-windows/invalid-time-zone', 'timeZone must be UTC or a valid IANA Area/Location name'); }
}

/** An unclassified exception may follow a committed side effect: never retry it. */
function outcomeOf(error) {
  const code = typeof error?.code === 'string' ? error.code : undefined;
  const ambiguous = code === 'gateway/internal' || code === 'gateway/cancelled' || /transport|timeout|disconnected|carrier/i.test(code || '');
  return error?.definitive === true || (code !== undefined && !ambiguous) ? 'failed' : 'unknown';
}

/** Host-owned operation state, shared by authenticated UI routes and the agent tool. */
export function createHostRunner(controller, { uuid = randomUUID, maxBatches = 100 } = {}) {
  const batches = new Map();
  const pending = new Set();
  const lifetime = new AbortController();
  let disposed = false;
  const check = () => { if (disposed) fail('many-windows/unavailable', 'The plugin was unloaded; refresh DSH', 503); };
  const snapshot = batch => ({
    batchId: batch.batchId, started: batch.started,
    rows: batch.rows.map(row => ({ ...row, task: { ...row.task } })),
  });
  function lookup(batchId) {
    check();
    if (typeof batchId !== 'string' || !batchId) fail('many-windows/invalid-batch', 'batchId must be a non-empty string');
    const batch = batches.get(batchId);
    if (!batch) fail('many-windows/batch-not-found', 'Unknown batchId in this Host generation; do not recreate or resubmit an unconfirmed batch automatically', 404);
    return batch;
  }
  function track(operation) {
    pending.add(operation);
    void operation.then(() => pending.delete(operation), () => pending.delete(operation));
    return operation;
  }
  const signalFor = signal => signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal;

  return {
    prepare({ tasks } = {}, { signal } = {}) {
      check();
      const normalized = normalizeTasks(tasks);
      signal?.throwIfAborted();
      if (batches.size >= maxBatches) fail('many-windows/capacity', 'Host batch limit reached; reload the plugin before preparing another batch', 409);
      const batch = {
        batchId: uuid(), started: false,
        rows: normalized.map(task => ({ task, phase: 'creating', requestedSessionId: uuid() })),
      };
      batches.set(batch.batchId, batch);
      const operationSignal = signalFor(signal);
      return track((async () => {
        await Promise.all(batch.rows.map(async row => {
          try {
            operationSignal.throwIfAborted();
            const result = await controller.create({
              cwd: row.task.cwd, sessionId: row.requestedSessionId,
              ...(row.task.agentPreset === undefined ? {} : { agentPreset: row.task.agentPreset }),
            });
            if (typeof result?.sessionId !== 'string' || !result.sessionId) throw new Error('Session creation returned no sessionId; outcome unknown');
            row.sessionId = result.sessionId;
            row.phase = 'ready';
            if (result.agentPreset !== undefined) row.agentPreset = result.agentPreset;
          } catch (error) {
            row.phase = outcomeOf(error);
            row.error = messageOf(error);
            return;
          }
          // A title failure does not invalidate the independently created Session.
          try {
            operationSignal.throwIfAborted();
            if (typeof controller.rename !== 'function') throw new Error('Session rename is unavailable in this Host');
            const result = await controller.rename({ sessionId: row.sessionId, title: row.task.title });
            if (typeof result?.title !== 'string') throw new Error('Session rename returned no accepted title');
            row.title = result.title;
          } catch (error) { row.titleError = messageOf(error); }
        }));
        return snapshot(batch);
      })());
    },
    start({ batchId, timeZone } = {}, { signal } = {}) {
      const batch = lookup(batchId);
      const clientTimeZone = canonicalTimeZone(timeZone);
      signal?.throwIfAborted();
      if (batch.rows.some(row => row.phase === 'creating')) fail('many-windows/busy', 'This batch is still being prepared', 409);
      if (batch.started) fail('many-windows/already-started', 'This batch has already started; use status to inspect it instead of retrying', 409);
      // Lock before the first await, including batches containing only empty prompts.
      batch.started = true;
      const operationSignal = signalFor(signal);
      return track((async () => {
        await Promise.all(batch.rows.map(async row => {
          if (row.phase !== 'ready') return;
          if (!row.task.prompt.trim()) { row.phase = 'idle'; return; }
          row.phase = 'submitting';
          row.requestId = uuid();
          try {
            operationSignal.throwIfAborted();
            const result = await controller.prompt({
              sessionId: row.sessionId, requestId: row.requestId, mode: 'queue',
              content: [{ type: 'text', text: row.task.prompt }],
              ...(clientTimeZone === undefined ? {} : { clientTimeZone }),
            }, operationSignal);
            if (result?.accepted !== true) throw new Error('Prompt admission returned no acceptance; outcome unknown');
            row.phase = 'submitted';
          } catch (error) {
            row.phase = outcomeOf(error);
            row.error = messageOf(error);
          }
        }));
        return snapshot(batch);
      })());
    },
    status({ batchId } = {}) { return snapshot(lookup(batchId)); },
    async dispose() {
      disposed = true;
      lifetime.abort(new Error('Many windows plugin unloaded'));
      await Promise.allSettled([...pending]);
      batches.clear();
    },
  };
}

/** Native dsh-tools ToolDefinition: parameters/output.schema are raw JSON Schema. */
export function createManyWindowsTool(runner) {
  return {
    name: 'many_windows',
    description: 'Prepare independent DSH sessions, start their tasks concurrently, or inspect batch submission status. Windows are opened only by the user interface. Submitted means accepted, not completed. Unknown outcomes must be inspected and never automatically retried.',
    parameters: {
      type: 'object', additionalProperties: false, required: ['action'],
      properties: {
        action: { type: 'string', enum: ['prepare', 'start', 'status'] },
        tasks: {
          type: 'array', description: 'For prepare: 1–12 independent tasks.',
          items: {
            type: 'object', additionalProperties: false, required: ['cwd', 'prompt'],
            properties: {
              cwd: { type: 'string', description: 'Absolute working directory.' },
              prompt: { type: 'string', description: 'Task text. Empty or whitespace creates an idle session without submitting a prompt.' },
              title: { type: 'string', description: 'Optional title, at most 120 characters.' },
              agentPreset: { type: 'string', description: 'Optional non-empty DSH agent preset name; omitted uses the configured default.' },
            },
          },
        },
        batchId: { type: 'string', description: 'For start/status: batchId returned by prepare in this Host generation.' },
        timeZone: { type: 'string', description: 'For start: optional UTC or IANA Area/Location time zone for prompt metadata.' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(args, exec) {
      exec?.signal?.throwIfAborted();
      if (!isRecord(args)) fail('many-windows/invalid-action', 'Expected an action object');
      const { action, ...request } = args;
      if (action === 'prepare') return runner.prepare(request, { signal: exec?.signal });
      if (action === 'start') return runner.start(request, { signal: exec?.signal });
      if (action === 'status') return runner.status(request);
      fail('many-windows/invalid-action', 'action must be prepare, start, or status');
    },
  };
}
