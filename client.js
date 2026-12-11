/* Zero-build DSH client: React and navigation are supplied by the existing GUI. */
window.__ModuleLoader__.load({
  id: 'dsh-many-windows',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'manyWindows';
    const dictionaries = {
      zh: {
        toggle: '多窗口同步', hint: '指定 1–12 个窗口，统一填写任务后同时发送，或切换到分别设置。每个窗口使用独立会话。',
        count: '窗口数量', sameTask: '所有窗口执行同一任务', separateTask: '分别设置每个窗口', syncHint: '同一任务会同时提交到所选数量的独立会话。后续输入、审批和鼠标键盘操作由各窗口单独处理。', windowTitle: '窗口 {index}', individualHint: '每个窗口提交各自填写的任务，统一启动。后续输入、审批和鼠标键盘操作由各窗口单独处理。',
        title: '标题', cwd: '工作目录（绝对路径）', prompt: '任务内容', preset: 'Agent 预设（可选）', defaultPreset: '沿用 DSH 默认预设', add: '添加任务', remove: '移除任务 {index}', json: 'JSON 导入 / 导出', import: '应用 JSON', export: '更新 JSON', useCurrent: '使用当前目录', checkStatus: '核对提交状态', preparingHint: '正在创建独立会话，尚未提交任务。', requestedSession: '请求会话 ID（创建结果未确认）：{id}', warning: '标题设置失败：{message}',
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
        toggle: 'Sync task windows', hint: 'Choose 1–12 windows and send a shared task together, or configure each window separately. Each window uses an independent session.',
        count: 'Number of windows', sameTask: 'Run the same task in every window', separateTask: 'Configure each window separately', syncHint: 'The shared task is submitted concurrently to independent sessions. Later input, approvals, and mouse or keyboard actions remain separate.', windowTitle: 'Window {index}', individualHint: 'Each window submits its own task and starts together. Later input, approvals, and mouse or keyboard actions remain separate.',
        title: 'Title', cwd: 'Working directory (absolute path)', prompt: 'Task', preset: 'Agent preset (optional)', defaultPreset: 'Use the DSH default preset', add: 'Add task', remove: 'Remove task {index}', json: 'JSON import / export', import: 'Apply JSON', export: 'Update JSON', useCurrent: 'Use current directory', checkStatus: 'Check submission status', preparingHint: 'Creating independent sessions. Tasks have not been submitted.', requestedSession: 'Requested session ID (creation unconfirmed): {id}', warning: 'Could not set title: {message}',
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

    function buildWindowTasks(tasks, count, shared, message, titleFor) {
      if (!Number.isInteger(count) || count < 1 || count > 12) throw new Error(message);
      const selected = shared
        ? Array.from({ length: count }, (_, index) => ({ ...tasks[0], title: titleFor(index + 1) }))
        : tasks.slice(0, count);
      if (selected.length !== count) throw new Error(message);
      return normalizeTasks(selected.map(({ agentPreset, ...task }) => ({
        ...task, ...(agentPreset?.trim() ? { agentPreset: agentPreset.trim() } : {}),
      })), message);
    }

    function resolveLaunchUrl(value, pageHref, streamBaseUrl, message) {
      try {
        const page = new URL(pageHref);
        const expected = page.protocol === 'dsh-app:' && page.hostname === 'app'
          ? new URL(streamBaseUrl)
          : page;
        const url = new URL(value);
        if (!['http:', 'https:'].includes(expected.protocol)
          || !['http:', 'https:'].includes(url.protocol)
          || url.origin !== expected.origin || url.username || url.password) throw new Error();
        return url.href;
      } catch { throw new Error(message); }
    }

    /** Host owns mutations; windows open synchronously in the user's click. */
    function createRunner({ api, getLaunchUrl, openWindow, timeZone, t, notify = () => {} }) {
      let busy = false;
      let disposed = false;
      const batches = new WeakSet();
      function check() { if (disposed) throw new Error(t('unavailable')); if (busy) throw new Error(t('busy')); }
      function merge(batch, next) {
        batch.started = next.started;
        next.rows.forEach((row, index) => {
          const previous = batch.rows[index];
          delete previous.error;
          delete previous.titleError;
          Object.assign(previous, row);
        });
        notify(batch);
      }
      function open(row, batch) {
        if (disposed) throw new Error(t('unavailable'));
        try { row.windowUnconfirmed = !openWindow(row.url, row.sessionId); }
        catch { row.windowUnconfirmed = true; }
        notify(batch);
      }
      return {
        async prepare(input) {
          check();
          const tasks = normalizeTasks(input, t('invalid'));
          busy = true;
          try {
            const launchUrl = await getLaunchUrl();
            if (disposed) throw new Error(t('unavailable'));
            const result = await api('prepare', { tasks });
            const batch = { ...result, rows: result.rows.map(row => {
              if (!row.sessionId) return row;
              const url = new URL(launchUrl);
              url.hash = new URLSearchParams({ 'dsh-many-windows': row.sessionId }).toString();
              return { ...row, url: url.href };
            }) };
            batches.add(batch);
            notify(batch);
            return batch;
          } finally { busy = false; }
        },
        async start(batch, { openWindows = true } = {}) {
          check();
          if (!batch || !batches.has(batch)) throw new Error(t('noBatch'));
          if (batch.started) throw new Error(t('started'));
          const rows = batch.rows.filter(row => row.phase === 'ready');
          if (!rows.length) throw new Error(t('empty'));
          batch.started = true;
          busy = true;
          try {
            if (openWindows) rows.forEach(row => open(row, batch));
            rows.forEach(row => { row.phase = row.task.prompt.trim() ? 'submitting' : 'idle'; });
            notify(batch);
            try { merge(batch, await api('start', { batchId: batch.batchId, timeZone: timeZone() })); }
            catch (error) {
              rows.forEach(row => { row.phase = error.definitive ? 'failed' : 'unknown'; row.error = error.message; });
              notify(batch);
            }
            return batch;
          } finally { busy = false; }
        },
        async status(batch) {
          check();
          if (!batch || !batches.has(batch)) throw new Error(t('noBatch'));
          busy = true;
          try { merge(batch, await api('status', { batchId: batch.batchId })); return batch; }
          finally { busy = false; }
        },
        open,
        dispose() { disposed = true; },
      };
    }

    const CSS = `
      .dsh-mw{font:inherit;color:inherit;max-width:100%;padding:4px 0}
      .dsh-mw-panel{color:#fff;background:#000;color-scheme:dark;--dsw-alias-bg-base:#000;--dsw-alias-border-l1:#666;--dsw-alias-button-floating-fill:#000;--dsw-alias-button-floating-hover:#222;--dsw-alias-brand-text:#fff}
      .dsh-mw-panel input::placeholder,.dsh-mw-panel textarea::placeholder{color:#bfbfbf;opacity:1}
      .dsh-mw summary{cursor:pointer;list-style:revert;font-size:12px;padding:4px}
      .dsh-mw-panel{display:grid;gap:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:12px;margin:4px 0;max-height:55vh;overflow:auto}
      .dsh-mw p{margin:0;font-size:12px;line-height:1.5}
      .dsh-mw label{display:grid;gap:6px;font-size:12px}
      .dsh-mw textarea,.dsh-mw input,.dsh-mw select{width:100%;box-sizing:border-box;font:inherit;color:inherit;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:8px}
      .dsh-mw .dsh-mw-choice{display:flex;align-items:center;gap:8px}
      .dsh-mw input[type=checkbox]{width:auto;margin:0}
      .dsh-mw textarea{min-height:80px;resize:vertical;font-size:12px;line-height:1.5}
      .dsh-mw input{min-width:0;font-size:12px}
      .dsh-mw fieldset{min-width:0;margin:0;padding:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;display:grid;gap:8px}
      .dsh-mw legend{font-size:12px;padding:0 4px}
      .dsh-mw-fields{display:grid;grid-template-columns:1fr 1fr;gap:8px}
      .dsh-mw-json textarea{font-family:monospace;min-height:150px}
      @media(max-width:600px){.dsh-mw-fields{grid-template-columns:1fr}}
      .dsh-mw button{font:inherit;font-size:12px;cursor:pointer;color:inherit;background:var(--dsw-alias-button-floating-fill);border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:6px 10px}
      .dsh-mw button:hover{background:var(--dsw-alias-button-floating-hover)}
      .dsh-mw button:disabled{opacity:.5;cursor:default}
      .dsh-mw-actions{display:flex;gap:8px;flex-wrap:wrap}
      .dsh-mw ul{margin:0;padding:0;list-style:none;display:grid;gap:8px}
      .dsh-mw li{border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px;overflow-wrap:anywhere;display:grid;gap:4px}
      .dsh-mw-status{font-size:12px;opacity:.8;white-space:pre-wrap}
      .dsh-mw button:focus-visible,.dsh-mw input:focus-visible,.dsh-mw select:focus-visible,.dsh-mw textarea:focus-visible,.dsh-mw summary:focus-visible{outline:2px solid var(--dsw-alias-brand-text);outline-offset:2px}
    `;

    function Launcher({ t, controller, useSessions, sessionId }) {
      const currentCwd = useSessions(state => state.byId[sessionId]?.cwd || '');
      const blank = () => ({ title: '', cwd: currentCwd, prompt: '', agentPreset: '' });
      const [tasks, setTasks] = React.useState(() => [blank(), blank()]);
      const [sharedTask, setSharedTask] = React.useState(blank);
      const [individualInitialized, setIndividualInitialized] = React.useState(false);
      const [expanded, setExpanded] = React.useState(false);
      const [count, setCount] = React.useState(2);
      const [shared, setShared] = React.useState(true);
      const [text, setText] = React.useState('');
      const [batch, setBatch] = React.useState(null);
      const [busy, setBusy] = React.useState('');
      const [error, setError] = React.useState('');
      const [, redraw] = React.useState(0);
      React.useEffect(() => controller.subscribe(value => { setBatch(value); redraw(n => n + 1); }), [controller]);
      const plan = () => buildWindowTasks(shared ? [sharedTask] : tasks, count, shared, t('invalid'), index =>
        sharedTask.title.trim() ? `${sharedTask.title.trim().slice(0, 110)} ${index}` : t('windowTitle', { index }));
      function resize(value) {
        setCount(value);
        setTasks(list => Array.from({ length: Math.max(value, list.length) }, (_, index) => list[index] || blank()));
      }
      function changeShared(value) {
        if (!value && !individualInitialized) {
          setTasks(list => Array.from({ length: Math.max(count, list.length) }, (_, index) => index < count
            ? { ...sharedTask, title: sharedTask.title.trim() ? `${sharedTask.title.trim().slice(0, 110)} ${index + 1}` : t('windowTitle', { index: index + 1 }) }
            : list[index]));
          setIndividualInitialized(true);
        }
        setShared(value);
      }
      function remove(index) {
        if (count <= 1) return;
        setTasks(list => list.filter((_, i) => i !== index));
        setCount(value => value - 1);
      }
      function update(index, key, value) {
        if (shared) setSharedTask(task => ({ ...task, [key]: value }));
        else setTasks(list => list.map((task, i) => i === index ? { ...task, [key]: value } : task));
      }
      async function prepare() {
        setError(''); setBusy('prepare');
        try { setBatch(await controller.prepare(plan())); }
        catch (e) { setError(e.message); }
        finally { setBusy(''); }
      }
      async function start() {
        setError(''); setBusy('start');
        try { await controller.start(batch); }
        catch (e) { setError(e.message); }
        finally { setBusy(''); }
      }
      async function status() {
        setError(''); setBusy('status');
        try { await controller.status(batch); }
        catch (e) { setError(e.message); }
        finally { setBusy(''); }
      }
      function importJson() {
        try {
          const imported = normalizeTasks(JSON.parse(text), t('invalid')).map(task => ({ ...task, agentPreset: task.agentPreset || '' }));
          setTasks(imported); setCount(imported.length); setIndividualInitialized(true); setShared(false); setError('');
        }
        catch (e) { setError(e instanceof SyntaxError ? t('invalidJson') : e.message); }
      }
      const locked = !!busy || !!batch;
      const panelId = React.useId();
      const isExpanded = expanded || !!controller.navigationError;
      return h('section', { className: 'dsh-mw' },
        h('style', null, CSS),
        h('button', { type: 'button', 'aria-expanded': isExpanded, 'aria-controls': panelId, onClick: () => setExpanded(value => !value) }, t('toggle'), isExpanded ? ' ▴' : ' ▾'),
        isExpanded && h('div', { className: 'dsh-mw-panel', id: panelId },
          controller.navigationError && h('p', { role: 'alert' }, t(controller.navigationError.key, controller.navigationError.values)),
          h('p', null, t('hint')),
          !batch && h('fieldset', { disabled: locked },
            h('label', null, t('count'), h('select', { value: count, onChange: e => resize(Number(e.target.value)) },
              ...Array.from({ length: 12 }, (_, i) => h('option', { key: i + 1, value: i + 1 }, i + 1)))),
            h('label', { className: 'dsh-mw-choice' }, h('input', { type: 'checkbox', checked: shared, onChange: e => changeShared(e.target.checked) }), t('sameTask')),
            h('p', null, t(shared ? 'syncHint' : 'individualHint'))),
          !batch && (shared ? [sharedTask] : tasks.slice(0, count)).map((task, i) => h('fieldset', { key: i, disabled: locked },
            h('legend', null, t(shared ? 'sameTask' : 'windowTitle', { index: i + 1 })),
            h('div', { className: 'dsh-mw-fields' },
              h('label', null, t('title'), h('input', { value: task.title, maxLength: 120, onChange: e => update(i, 'title', e.target.value) })),
              h('label', null, t('preset'), h('input', { value: task.agentPreset, placeholder: t('defaultPreset'), onChange: e => update(i, 'agentPreset', e.target.value) }))),
            h('label', null, t('cwd'), h('input', { value: task.cwd, placeholder: 'C:\\Projects\\project', onChange: e => update(i, 'cwd', e.target.value) })),
            h('label', null, t('prompt'), h('textarea', { value: task.prompt, onChange: e => update(i, 'prompt', e.target.value) })),
            h('div', { className: 'dsh-mw-actions' },
              currentCwd && h('button', { type: 'button', onClick: () => update(i, 'cwd', currentCwd) }, t('useCurrent')),
              !shared && h('button', { type: 'button', disabled: count <= 1, onClick: () => remove(i) }, t('remove', { index: i + 1 }))))),
          !batch && !shared && h('div', { className: 'dsh-mw-actions' }, h('button', { type: 'button', disabled: locked || count >= 12, onClick: () => resize(count + 1) }, t('add'))),
          !batch && h('details', { className: 'dsh-mw-json' }, h('summary', null, t('json')),
            h('label', null, t('plan'), h('textarea', { value: text, disabled: locked, spellCheck: false, onChange: e => setText(e.target.value) })),
            h('div', { className: 'dsh-mw-actions' },
              h('button', { type: 'button', disabled: locked, onClick: importJson }, t('import')),
              h('button', { type: 'button', disabled: locked, onClick: () => { try { setText(JSON.stringify(plan(), null, 2)); setError(''); } catch (e) { setError(e.message); } } }, t('export')))),
          h('div', { className: 'dsh-mw-actions' },
            !batch && h('button', { type: 'button', disabled: !!busy, onClick: prepare }, t(busy === 'prepare' ? 'preparing' : 'prepare')),
            batch && (!batch.started || busy === 'start') && h('button', { type: 'button', disabled: !!busy || batch.started || !batch.rows.some(r => r.phase === 'ready'), onClick: start }, t(busy === 'start' ? 'starting' : 'start')),
            batch?.started && h('button', { type: 'button', disabled: !!busy, onClick: status }, t('checkStatus')),
            batch && h('button', { type: 'button', disabled: !!busy, onClick: () => { setBatch(null); setError(''); controller.clear(); } }, t('reset'))),
          busy && h('p', { role: 'status', 'aria-live': 'polite' }, t(busy === 'prepare' ? 'preparingHint' : 'starting')),
          error && h('p', { role: 'alert' }, t('error', { message: error })),
          h('div', { 'aria-live': 'polite' }, batch && h('ul', null, ...batch.rows.map((row, i) => h('li', { key: i },
            h('strong', null, row.task.title || t('task', { index: i + 1 }), ' · ', t(row.phase)),
            h('span', { className: 'dsh-mw-status' }, row.task.cwd),
            row.windowUnconfirmed && h('span', { className: 'dsh-mw-status' }, t('windowUnconfirmed')),
            row.sessionId && h('span', { className: 'dsh-mw-status' }, t('session', { id: row.sessionId })),
            !row.sessionId && row.requestedSessionId && h('span', { className: 'dsh-mw-status' }, t('requestedSession', { id: row.requestedSessionId })),
            row.error && h('span', { className: 'dsh-mw-status' }, row.error),
            row.titleError && h('span', { className: 'dsh-mw-status' }, t('warning', { message: row.titleError })),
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
      buildWindowTasks,
      resolveLaunchUrl,
      normalizeTasks,
      installTargetNavigation,
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dictionaries));
        const t = ctx.locale.bind(NS);
        const listeners = new Set();
        let current = null;
        let alive = true;
        async function request(action, args) {
          let response;
          try {
            response = await fetch(new URL(`api/many-windows/${action}`, location.href), {
              method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(args), signal: AbortSignal.timeout(120000),
            });
          } catch { throw new Error(t('transport')); }
          let result;
          try { result = await response.json(); } catch { throw new Error(t('protocol')); }
          if (!response.ok) {
            const error = new Error(result.error?.message || result.error || `${t('rejected')} (HTTP ${response.status})`);
            error.definitive = [400, 401, 403, 404, 409, 413, 415].includes(response.status);
            throw error;
          }
          if (!result || typeof result.batchId !== 'string' || !Array.isArray(result.rows)) throw new Error(t('protocol'));
          return result;
        }
        const runner = createRunner({
          api: request,
          openWindow: (url, id) => window.open(url, `dsh-many-windows-${id}`, 'popup,width=1050,height=800,resizable=yes,scrollbars=yes'),
          timeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
          t, notify: batch => { current = batch; if (alive) listeners.forEach(fn => fn(batch)); },
          async getLaunchUrl() {
            const response = await fetch(new URL('api/many-windows/launch-url', location.href), { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15000) });
            if (!response.ok) throw new Error(`${t('auth')} (HTTP ${response.status})`);
            const result = await response.json();
            return resolveLaunchUrl(result.url, location.href, window.__DSH_TRANSPORT__?.streamBaseUrl, t('auth'));
          },
        });
        const api = {
          version: '1.2.0', prepare: input => runner.prepare(input), start: (batch, options) => runner.start(batch, options),
          status: batch => runner.status(batch), open: row => runner.open(row, current),
          clear() { current = null; listeners.forEach(fn => fn(null)); },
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
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock', id: 'dsh-many-windows.launcher', order: 40, locale: NS,
          inject: () => ({ controller: api }),
        }, Launcher));
      },
    };
  },
});
