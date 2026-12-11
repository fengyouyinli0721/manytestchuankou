/* Zero-build DSH client: React and navigation are supplied by the existing GUI. */
window.__ModuleLoader__.load({
  id: 'dsh-many-windows',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'manyWindows';
    const dictionaries = {
      zh: {
        toggle: '多窗口并行', hint: '每个任务创建独立会话。先准备，再打开窗口并同时提交任务。请把示例 cwd 改成真实绝对路径；空 prompt 只打开空白会话。',
        plan: '任务配置（JSON 数组）', prepare: '准备会话', preparing: '正在准备…',
        start: '打开窗口并开始', starting: '正在提交…', reset: '下一批（保留已有会话）', open: '打开此窗口',
        ready: '待启动', submitting: '正在提交…', submitted: '已提交', idle: '空白会话', failed: '失败', unknown: '操作结果未知', windowUnconfirmed: '窗口未确认打开，请点击重开', navigation: '窗口导航失败：{message}', workspaceUnavailable: '工作区不可用', sessionNotFound: '找不到会话：{id}', sessionInitTimeout: '会话初始化超时', invalidJson: '任务配置不是有效 JSON。',
        creating: '正在创建', error: '错误：{message}', session: '会话：{id}',
        popup: '若窗口未出现，请点“打开此窗口”；浏览器可能需要允许此站点弹出多个窗口。',
        accepted: '“已提交”表示 DSH 已接受任务，运行进度和审批请在对应窗口查看。关闭窗口不会停止任务。',
        shared: '不同会话可以同时读写文件；需要并行修改代码时，为任务指定不同目录或 Git worktree。',
        task: '任务 {index}', noBatch: '请先准备会话。', invalid: '请输入 1–12 个任务；每项需要绝对路径 cwd 和文本 prompt（可为空）。',
        busy: '当前批次正在准备或提交，请稍后再试。', started: '此批次已经启动，不能重复提交。',
        unavailable: '插件已卸载，请刷新 DSH。', auth: '无法获取 DSH 窗口登录链接。',
        protocol: 'DSH 返回了无法识别的响应。', transport: '连接中断，操作结果未知；请先检查会话列表，避免重复执行。',
        rejected: 'DSH 拒绝了请求。', empty: '没有准备成功的会话。',
      },
      en: {
        toggle: 'Parallel windows', hint: 'Each task gets an independent session. Prepare, then open windows and submit together. Replace example cwd values with real absolute paths; an empty prompt only opens a blank session.',
        plan: 'Task configuration (JSON array)', prepare: 'Prepare sessions', preparing: 'Preparing…',
        start: 'Open windows and start', starting: 'Submitting…', reset: 'Next batch (keep sessions)', open: 'Open this window',
        ready: 'Ready', submitting: 'Submitting…', submitted: 'Submitted', idle: 'Empty session', failed: 'Failed', unknown: 'Outcome unknown', windowUnconfirmed: 'Window not confirmed; click to reopen', navigation: 'Window navigation failed: {message}', workspaceUnavailable: 'Workspace unavailable', sessionNotFound: 'Session not found: {id}', sessionInitTimeout: 'Session initialization timed out', invalidJson: 'Task configuration is not valid JSON.',
        creating: 'Creating', error: 'Error: {message}', session: 'Session: {id}',
        popup: 'If a window is missing, use “Open this window”. Your browser may require allowing multiple popups for this site.',
        accepted: '“Submitted” means DSH accepted the task. Check progress and approvals in its window. Closing a window does not stop the task.',
        shared: 'Sessions can write files concurrently. Use different folders or Git worktrees for parallel code changes.',
        task: 'Task {index}', noBatch: 'Prepare sessions first.', invalid: 'Enter 1–12 tasks, each with an absolute cwd and a text prompt (which may be empty).',
        busy: 'A batch is being prepared or submitted. Please wait.', started: 'This batch has already started and cannot be submitted again.',
        unavailable: 'The plugin was unloaded. Refresh DSH.', auth: 'Could not obtain a DSH window login URL.',
        protocol: 'DSH returned an unrecognized response.', transport: 'The connection failed; the outcome is unknown. Check the session list before repeating the operation.',
        rejected: 'DSH rejected the request.', empty: 'No sessions were prepared successfully.',
      },
    };

    function normalizeTasks(input, message) {
      const list = Array.isArray(input) ? input : input?.tasks;
      if (!Array.isArray(list) || list.length < 1 || list.length > 12) throw new Error(message);
      return list.map((task, i) => {
        if (!task || typeof task.cwd !== 'string' || typeof task.prompt !== 'string') throw new Error(message);
        const cwd = task.cwd.trim();
        if (!/^(?:[A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\]+|\/)/.test(cwd) || /[\x00-\x1f]/.test(cwd)) throw new Error(message);
        if (task.title !== undefined && (typeof task.title !== 'string' || task.title.length > 120)) throw new Error(message);
        if (task.agentPreset !== undefined && (typeof task.agentPreset !== 'string' || !task.agentPreset.trim())) throw new Error(message);
        return Object.freeze({ cwd, prompt: task.prompt, title: task.title || `#${i + 1}`, ...(task.agentPreset ? { agentPreset: task.agentPreset.trim() } : {}) });
      });
    }

    /** The injected transport is also used by behavioral tests. No retries of mutating RPCs. */
    function createRunner({ rpc, getLaunchUrl, openWindow, uuid, timeZone, t, notify = () => {} }) {
      let busy = false;
      let disposed = false;
      const batches = new WeakSet();
      function check() { if (disposed) throw new Error(t('unavailable')); if (busy) throw new Error(t('busy')); }
      return {
        async prepare(input) {
          check();
          const tasks = normalizeTasks(input, t('invalid'));
          busy = true;
          try {
            // Acquire an official authenticated URL before creating any sessions.
            const launchUrl = await getLaunchUrl();
            if (disposed) throw new Error(t('unavailable'));
            const batch = { rows: tasks.map(task => ({ task, phase: 'creating' })), started: false };
            batches.add(batch);
            notify(batch);
            await Promise.all(batch.rows.map(async row => {
              try {
                const request = { sessionId: uuid(), cwd: row.task.cwd, ...(row.task.agentPreset ? { agentPreset: row.task.agentPreset } : {}) };
                const result = await rpc('session/create', { request });
                if (typeof result?.sessionId !== 'string' || !result.sessionId) throw new Error(t('protocol'));
                row.sessionId = result.sessionId;
                const url = new URL(launchUrl);
                url.hash = new URLSearchParams({ 'dsh-many-windows': row.sessionId }).toString();
                row.url = url.href;
                row.phase = 'ready';
              } catch (error) { row.phase = error.definitive ? 'failed' : 'unknown'; row.error = error.message; }
              notify(batch);
            }));
            return batch;
          } finally { busy = false; }
        },
        // This function opens windows BEFORE its first asynchronous operation, within the click gesture.
        async start(batch, { openWindows = true } = {}) {
          check();
          if (!batch || !batches.has(batch)) throw new Error(t('noBatch'));
          if (batch.started) throw new Error(t('started'));
          const rows = batch.rows.filter(row => row.phase === 'ready');
          if (!rows.length) throw new Error(t('empty'));
          batch.started = true;
          busy = true;
          notify(batch);
          try {
            if (openWindows) rows.forEach(row => {
              try { row.windowUnconfirmed = !openWindow(row.url, row.sessionId); }
              catch { row.windowUnconfirmed = true; }
            });
            rows.forEach(row => { if (row.task.prompt.trim()) row.phase = 'submitting'; });
            notify(batch);
            await Promise.all(rows.map(async row => {
              if (!row.task.prompt.trim()) { row.phase = 'idle'; notify(batch); return; }
              row.requestId = uuid();
              try {
                const result = await rpc('session/prompt', { request: {
                  requestId: row.requestId, sessionId: row.sessionId, mode: 'queue',
                  content: [{ type: 'text', text: row.task.prompt }], clientTimeZone: timeZone(),
                } });
                if (result?.accepted !== true) throw new Error(t('protocol'));
                row.phase = 'submitted';
              } catch (error) {
                row.phase = error.definitive ? 'failed' : 'unknown';
                row.error = error.message;
              }
              notify(batch);
            }));
            return batch;
          } finally { busy = false; }
        },
        dispose() { disposed = true; },
      };
    }

    const CSS = `
      .dsh-mw{font:inherit;color:inherit;max-width:100%;padding:4px 0}
      .dsh-mw summary{cursor:pointer;list-style:revert;font-size:12px;padding:4px}
      .dsh-mw-panel{display:grid;gap:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:12px;margin:4px 0;max-height:55vh;overflow:auto}
      .dsh-mw p{margin:0;font-size:12px;line-height:1.5}
      .dsh-mw label{display:grid;gap:6px;font-size:12px}
      .dsh-mw textarea{width:100%;min-height:150px;box-sizing:border-box;resize:vertical;font:12px/1.5 monospace;color:inherit;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:8px}
      .dsh-mw button{font:inherit;font-size:12px;cursor:pointer;color:inherit;background:var(--dsw-alias-button-floating-fill);border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:6px 10px}
      .dsh-mw button:hover{background:var(--dsw-alias-button-floating-hover)}
      .dsh-mw button:disabled{opacity:.5;cursor:default}
      .dsh-mw-actions{display:flex;gap:8px;flex-wrap:wrap}
      .dsh-mw ul{margin:0;padding:0;list-style:none;display:grid;gap:8px}
      .dsh-mw li{border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px;overflow-wrap:anywhere;display:grid;gap:4px}
      .dsh-mw-status{font-size:12px;opacity:.8;white-space:pre-wrap}
      .dsh-mw button:focus-visible,.dsh-mw textarea:focus-visible,.dsh-mw summary:focus-visible{outline:2px solid var(--dsw-alias-brand-text);outline-offset:2px}
    `;

    function Launcher({ t, controller, initialPlan }) {
      const [text, setText] = React.useState(initialPlan);
      const [batch, setBatch] = React.useState(null);
      const [busy, setBusy] = React.useState('');
      const [error, setError] = React.useState('');
      const [, redraw] = React.useState(0);
      React.useEffect(() => controller.subscribe(value => { setBatch(value); redraw(n => n + 1); }), [controller]);
      async function prepare() {
        setError(''); setBusy('prepare');
        try { setBatch(await controller.prepare(JSON.parse(text))); }
        catch (e) { setError(e instanceof SyntaxError ? t('invalidJson') : e.message); }
        finally { setBusy(''); }
      }
      async function start() {
        setError(''); setBusy('start');
        try { await controller.start(batch); }
        catch (e) { setError(e.message); }
        finally { setBusy(''); }
      }
      return h('details', { className: 'dsh-mw', open: controller.navigationError ? true : undefined },
        h('style', null, CSS), h('summary', null, t('toggle')),
        h('div', { className: 'dsh-mw-panel' },
          controller.navigationError && h('p', { role: 'alert' }, t(controller.navigationError.key, controller.navigationError.values)),
          h('p', null, t('hint')),
          h('label', null, t('plan'), h('textarea', { value: text, disabled: !!busy || !!batch, spellCheck: false, onChange: e => setText(e.target.value) })),
          h('div', { className: 'dsh-mw-actions' },
            !batch && h('button', { type: 'button', disabled: !!busy, onClick: prepare }, t(busy === 'prepare' ? 'preparing' : 'prepare')),
            batch && (!batch.started || busy === 'start') && h('button', { type: 'button', disabled: !!busy || batch.started || !batch.rows.some(r => r.phase === 'ready'), onClick: start }, t(busy === 'start' ? 'starting' : 'start')),
            batch && h('button', { type: 'button', disabled: !!busy, onClick: () => { setBatch(null); setError(''); controller.clear(); } }, t('reset'))),
          busy === 'start' && h('p', { role: 'status', 'aria-live': 'polite' }, t('starting')),
          error && h('p', { role: 'alert' }, t('error', { message: error })),
          h('div', { 'aria-live': 'polite' }, batch && h('ul', null, ...batch.rows.map((row, i) => h('li', { key: i },
            h('strong', null, row.task.title, ' · ', t(row.phase)),
            row.windowUnconfirmed && h('span', { className: 'dsh-mw-status' }, t('windowUnconfirmed')),
            row.sessionId && h('span', { className: 'dsh-mw-status' }, t('session', { id: row.sessionId })),
            row.error && h('span', { className: 'dsh-mw-status' }, row.error),
            row.url && h('button', { type: 'button', onClick: () => controller.open(row) }, t('open')))))),
          batch && h('p', null, t('popup')),
          h('p', null, t('accepted')), h('p', null, t('shared'))));
    }

    function installTargetNavigation({ target, sessions, workspaces, openSession, onError, schedule = setTimeout, cancel = clearTimeout }) {
      let done = false, disposed = false, refreshed = false, refreshing = false;
      function fail(key, values = {}) { if (!disposed && !done) { done = true; onError(key, values); } }
      function reconcile() {
        if (done || disposed) return;
        const list = sessions.list.getSnapshot();
        const workspace = workspaces.list.getSnapshot();
        if (workspace.error) { fail('workspaceUnavailable'); return; }
        if (list.phase !== 'ready' || workspace.phase !== 'ready') return;
        if (!list.byId[target]) {
          if (!refreshed) {
            refreshed = true; refreshing = true;
            void sessions.refresh().then(() => { refreshing = false; reconcile(); }, error => fail('navigation', { message: error.message }));
          } else if (!refreshing) fail('sessionNotFound', { id: target });
          return;
        }
        // Retaining publishes list updates synchronously; guard against reentrancy first.
        done = true;
        try { openSession(target); } catch (error) { onError('navigation', { message: error.message }); }
      }
      const stopSessions = sessions.list.subscribe(reconcile);
      const stopWorkspaces = workspaces.list.subscribe(reconcile);
      const timer = schedule(() => fail('sessionInitTimeout'), 30000);
      reconcile();
      return () => { disposed = true; cancel(timer); stopSessions(); stopWorkspaces(); };
    }

    return {
      inject: ['slots', 'locale', 'uiWorkspace', 'sessions', 'workspaces'],
      createRunner,
      normalizeTasks,
      installTargetNavigation,
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dictionaries));
        const t = ctx.locale.bind(NS);
        const listeners = new Set();
        let current = null;
        let alive = true;
        async function rpc(method, args) {
          const rpcId = crypto.randomUUID();
          let response;
          try {
            response = await fetch(new URL(`api/${method}`, location.href), {
              method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ type: 'client-request', rpcId, method, payload: { args } }),
              signal: AbortSignal.timeout(60000),
            });
          } catch { throw new Error(t('transport')); }
          if (!response.ok) {
            const error = new Error(`${t('rejected')} (HTTP ${response.status})`);
            error.definitive = [400, 401, 403, 404, 413, 415].includes(response.status);
            throw error;
          }
          let frame;
          try { frame = await response.json(); } catch { throw new Error(t('protocol')); }
          if (frame?.rpcId !== rpcId || frame.type !== 'server-response') throw new Error(t('protocol'));
          if (frame.result?.ok === false) {
            const failure = frame.result.error;
            if (typeof failure?.code !== 'string' || typeof failure.message !== 'string') throw new Error(t('protocol'));
            const error = new Error(`${failure.code}: ${failure.message}`);
            error.definitive = true;
            throw error;
          }
          if (frame.result?.ok !== true) throw new Error(t('protocol'));
          return frame.result.value;
        }
        const open = row => window.open(row.url, `dsh-many-windows-${row.sessionId}`, 'popup,width=1050,height=800,resizable=yes,scrollbars=yes');
        const runner = createRunner({
          rpc, openWindow: (url, sessionId) => open({ url, sessionId }),
          uuid: () => crypto.randomUUID(), timeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
          t, notify: batch => { current = batch; if (alive) listeners.forEach(fn => fn(batch)); },
          async getLaunchUrl() {
            const response = await fetch(new URL('api/many-windows/launch-url', location.href), { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15000) });
            if (!response.ok) throw new Error(`${t('auth')} (HTTP ${response.status})`);
            const result = await response.json();
            const url = new URL(result.url);
            if (!['http:', 'https:'].includes(url.protocol) || url.origin !== location.origin) throw new Error(t('auth'));
            return url.href;
          },
        });
        const api = {
          version: '1.0.0', prepare: input => runner.prepare(input), start: (batch, options) => runner.start(batch, options),
          open, clear() { current = null; listeners.forEach(fn => fn(null)); },
          subscribe(fn) { listeners.add(fn); if (current) fn(current); return () => listeners.delete(fn); },
        };
        ctx.effect(() => {
          const previous = window.dshMultiWindow;
          window.dshMultiWindow = api;
          return () => { alive = false; runner.dispose(); listeners.clear(); if (window.dshMultiWindow === api) { if (previous) window.dshMultiWindow = previous; else delete window.dshMultiWindow; } };
        });
        // A custom fragment survives DSH's token-exchange 303 redirect. No shared storage is modified.
        const target = new URLSearchParams(location.hash.slice(1)).get('dsh-many-windows');
        if (target) ctx.effect(() => installTargetNavigation({
          target, sessions: ctx.sessions, workspaces: ctx.workspaces,
          openSession: id => ctx.uiWorkspace.openSession(id),
          onError: (key, values) => { api.navigationError = { key, values }; listeners.forEach(fn => fn(current)); },
        }));
        const initialPlan = JSON.stringify([
          { title: t('task', { index: 1 }), cwd: 'C:\\Projects\\project-a', prompt: '' },
          { title: t('task', { index: 2 }), cwd: 'C:\\Projects\\project-b', prompt: '' },
        ], null, 2);
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock', id: 'dsh-many-windows.launcher', order: 40, locale: NS,
          inject: () => ({ controller: api, initialPlan }),
        }, Launcher));
      },
    };
  },
});
