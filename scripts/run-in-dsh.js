// 在已经登录并安装本插件的 DSH 页面，按 F12 打开 Console，粘贴执行。
// prepare 只创建会话，不发送任务。请把 cwd 和 prompt 改成自己的内容。
const batch = await window.dshMultiWindow.prepare([
  {
    title: '分析项目 A',
    cwd: 'C:\\Projects\\project-a',
    prompt: '只读检查当前项目，概述结构并列出需要改进的三个问题。',
  },
  {
    title: '分析项目 B',
    cwd: 'C:\\Projects\\project-b',
    prompt: '只读检查当前项目，概述结构并列出需要改进的三个问题。',
  },
]);
// 准备完成后，也可直接点击页面内“打开窗口并开始”按钮，保留浏览器点击手势。
// 下一行会打开所有已准备的窗口，并同时向独立会话提交任务。
await window.dshMultiWindow.start(batch);
// 这里只输出不含登录凭据的摘要；不要分享 batch 中的完整窗口 URL。
console.table(batch.rows.map(({ task, sessionId, phase, windowUnconfirmed }) => ({
  title: task.title, sessionId, phase, windowUnconfirmed,
})));
