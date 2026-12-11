# DSH 多窗口并行任务

这个仓库是一个无需构建的 DSH bundle，同时提供可在当前 DSH 页面 Console 执行的脚本。它使用 DSH 0.2.2-rc.5 的公开 Client/Host API：为每项任务创建独立 Session，通过 `session/prompt` 并发排队，并使用带 hash 标记的认证 URL 打开对应窗口。

## 功能

- 在 Composer 上方提供 **多窗口并行** 面板。
- 一次配置 1–12 个任务，每项包含绝对路径 `cwd`、`prompt`，可选 `title` 和 `agentPreset`。
- 先批量创建 Session，再在一次点击中同步打开窗口，之后并发提交非空任务。
- 窗口使用 DSH 官方 `connection.authenticatedUrl()` 获取登录 URL；不会读取或输出 Cookie/token。
- 子窗口通过 URL hash 选择 Session，等待 Session/Workspace 列表 ready 后再导航，避免新窗口初始化竞态。
- 创建、提交、窗口弹出被拦截、网络中断和 Host 明确拒绝分别显示状态；不自动重试可能已执行的请求。
- `window.dshMultiWindow` 暴露 `prepare()`、`start()`、`open()`，便于 Console 或自动化脚本调用。

## 安装

在 DSH 的 **Plugins → Add plugin** 中选择本目录，然后刷新/重启 DSH（如果插件管理器报告需要重启，按提示执行）。在已经登录的 Web GUI 中展开 Composer 上方的 **多窗口并行**。

这个 bundle 没有安装脚本或依赖；`client.js` 由 DSH Module Loader 直接加载，不需要 npm、pnpm 或浏览器扩展。

## 页面操作

1. 将下方 JSON 中每一项的 `cwd` 改为真实的绝对路径，`prompt` 改为任务；相同目录并行写文件可能互相覆盖。
2. 点击 **准备会话**。这一步只创建会话，不调用模型；创建好的会话不会因为“下一批”按钮被撤销。
3. 点击 **打开窗口并开始**。窗口会在点击的同步阶段创建，随后任务并发排队。
4. 如果浏览器拦截了部分弹窗，点击对应任务行的 **打开此窗口**。如果“提交结果未知”，先到会话列表检查，不要直接重复提交。
5. 有审批、问题或计划审查时，在对应窗口处理；关闭窗口不会停止任务。

## Console 脚本

在已登录 DSH 页面按 F12，在 Console 粘贴执行：

```js
const batch = await window.dshMultiWindow.prepare([
  {
    title: '分析项目 A',
    cwd: 'C:\\Projects\\project-a',
    prompt: '只读检查当前项目，概述结构并列出三个问题。',
  },
  {
    title: '分析项目 B',
    cwd: 'C:\\Projects\\project-b',
    prompt: '只读检查当前项目，概述结构并列出三个问题。',
  },
])
await window.dshMultiWindow.start(batch)
```

未指定 `agentPreset` 时沿用 DSH 当前默认预设；如需显式指定，在每个对象中加入 `agentPreset`。`start(batch, { openWindows: false })` 可只提交任务而不打开窗口。

## JSON 格式

```json
[
  {
    "title": "代码审查",
    "cwd": "C:\\Projects\\project-a",
    "prompt": "只读审查并输出风险清单",
    "agentPreset": "standard"
  }
]
```

`cwd` 必须是绝对 Windows (`C:\\...`、`\\\\server\\share`) 或 POSIX (`/...`) 路径；最多 12 项。请勿在任务文本中放置密码、Cookie 或 API key。

## 运行测试

```powershell
npm test
npm run check
```

测试覆盖：批量输入校验、并行 Session 创建、独立 requestId、窗口拦截、空任务、失败/未知结果不重试、重复启动保护、认证路由和子窗口导航竞态。

## 安全与限制

- 认证路由仅允许 DSH owner Peer，通过同源认证 admission；返回 URL 使用 `Cache-Control: no-store`。
- 首次认证重定向会丢 query，所以 Session ID 放在 URL hash；浏览器按重定向规则保留 fragment。若某个浏览器/代理不保留 fragment，可在对应行点击 **打开此窗口** 后手动从会话列表选择。
- DSH Desktop 是单实例应用；本项目的“多窗口”是多个已认证 Web GUI 窗口和多个 Host Session，不是绕过 Desktop 单实例锁启动多个 Electron 进程。
- 关闭窗口不会停止 Agent；结果以 DSH 会话日志为准。
- 多个任务共享同一个 DSH Host 和文件系统。需要并行改代码时，请使用不同目录或预先创建 Git worktree。

## 版本

针对 DSH `0.2.2-rc.5` 的公开接口实现。若 DSH 升级后插件出现 API 错误，请先检查 `dsh-client-ui-workspace`、`dsh-api-session-controller` 和 `dsh-client-connection` 的公开契约。
