# Human And AI Guide / 人类与 AI 协作指南

## English

### What This App Does

Windows App Launcher is a Tutti workspace app that manages Wine launch profiles
and starts Windows `.exe` files as native Wine processes. It is a manual-control
prototype, not a computer-use agent runtime.

### Runtime Ownership

- Tutti owns app hosting, host/port injection, app data directories, and the
  browser bridge.
- This app owns profile storage, Wine process launch, session logs, and the
  small browser UI.
- Wine owns Windows compatibility, the default prefix, registry state, and the
  virtual C drive.

### Field Semantics

- `Name`: required UI label.
- `Executable path`: required Windows executable.
- `Working directory`: optional cwd; defaults to the executable's parent folder
  when selected through the UI.
- `Wine command`: advanced override for the Wine binary.
- `Wine prefix path`: advanced override for `WINEPREFIX`; empty means Wine
  default, usually `~/.wine`.
- `Arguments`: optional CLI args passed after the executable path.
- `Environment`: optional `KEY=value` lines added to the process environment.

### Important Boundaries

- Do not run package installs from `bootstrap.sh`.
- Do not write runtime state into `package/` or `.tutti/dev-app/`.
- Do not implement AI control in this repository by shelling out to Codex or
  Claude.
- Use Tutti's `agent-chat` bridge only for user-initiated help handoffs, such
  as sending selected session logs to a built-in agent.
- Do not assume Wine is bundled. The phase-one app checks Wine and can open
  Tutti terminal with a Homebrew install command prefilled for the user to
  review and run on the host.

### Local Checks

```sh
pnpm check
pnpm package:tutti
python3 /Users/bytedance/.codex/plugins/cache/tutti-agent-skills/tutti/0.2.22/skills/tutti-workspace-app-factory/scripts/check_local_dev_app.py .
```

### Release Shape

The production workflow calls Tutti's reusable app release workflow. The package
command produces:

```text
build/tutti-app/package/
```

The package directory must contain `tutti.app.json`, `bootstrap.sh`, `AGENTS.md`,
`icon.svg`, `server.js`, and `public/`.

## 中文

### 这个 app 做什么

Windows App Launcher 是一个 Tutti workspace app，用来管理 Wine 启动 profile，
并把 Windows `.exe` 作为原生 Wine 进程启动。它是人工操作阶段的验证，不是
computer-use agent runtime。

### 运行时责任

- Tutti 负责 app 托管、host/port 注入、app 数据目录和浏览器 bridge。
- 本 app 负责 profile 存储、Wine 进程启动、session 日志和轻量 UI。
- Wine 负责 Windows 兼容层、默认 prefix、注册表状态和虚拟 C 盘。

### 字段语义

- `Name`：必填，启动器展示名。
- `Executable path`：必填，要启动的 Windows 可执行文件。
- `Working directory`：可选，进程 cwd；通过 UI 选择 exe 时默认填 exe 父目录。
- `Wine command`：高级选项，自定义 Wine binary。
- `Wine prefix path`：高级选项，自定义 `WINEPREFIX`；留空使用 Wine 默认值，通常
  是 `~/.wine`。
- `Arguments`：可选，传给 exe 的命令行参数。
- `Environment`：可选，额外 `KEY=value` 环境变量。

### 重要边界

- 不要在 `bootstrap.sh` 里安装依赖。
- 不要把运行时状态写入 `package/` 或 `.tutti/dev-app/`。
- 不要在这个仓库里通过 shell 调 Codex/Claude 实现 AI 控制。
- 只在用户主动求助时使用 Tutti 的 `agent-chat` bridge，例如把选中的 session
  日志交给内置 agent。
- 不假设 Wine 已内置。阶段一只检查 Wine，并可以打开 Tutti terminal，预填
  Homebrew 安装命令，等待用户在宿主机确认执行。

### 本地检查

```sh
pnpm check
pnpm package:tutti
python3 /Users/bytedance/.codex/plugins/cache/tutti-agent-skills/tutti/0.2.22/skills/tutti-workspace-app-factory/scripts/check_local_dev_app.py .
```

### 发布形态

生产 workflow 调用 Tutti 复用 app release workflow。package 命令生成：

```text
build/tutti-app/package/
```

package 目录必须包含 `tutti.app.json`、`bootstrap.sh`、`AGENTS.md`、`icon.svg`、
`server.js` 和 `public/`。
