# dsh-lmms-mcp

> **让 DSH 里的 AI Agent 用本机 LMMS 做音乐** —— `/lmms` 指令开启、常态零常驻，双引擎覆盖作曲/游戏循环/自测与通用 `.mmpz` 编辑。
> A gesture-gated LMMS tool surface for DeepSeek Harness agents: full tools on demand, zero when idle.

简体中文文档 · [工作原理](#工作原理) · [三步上手](#三步上手tl-dr) · [使用](#会话内使用) · [配置](#可选配置) · [常见问题](#常见问题faq)

让 DeepSeek Harness（DSH）里的 AI Agent 直接用**本机安装的 LMMS** 做音乐：作曲、游戏/循环音乐、混音、LUFS·频谱自测、导出，以及通用编辑任意 `.mmp`/`.mmpz` 工程（LMMS 1.0–1.3 往返不丢数据）。

与常驻式 MCP 插件不同，本插件**默认不向模型暴露任何工具**：每个会话里发出 `/lmms` 指令后，两套引擎的完整工具清单才一次性加入；会话结束自动卸载，下一个会话回到零。模型无法自行触发或"忘关"。

## 工作原理

```
常态：   模型工具清单中没有任何 LMMS 工具（skill 也是 user-invocable-only，模型目录里不存在）
/lmms  → 插件在该会话（Agent）作用域挂载两个 vendored 引擎：
           mcp__lmms-game__*  vendor/lmms-mcp-server   作曲/循环/自测/游戏导出（76 工具）
           mcp__lmms__*       vendor/lmms-mcp-py       通用编辑任意 .mmp/.mmpz（48 工具）
           lmms_status        本地诊断工具
会话结束 → 随 Agent 作用域自动卸载，归零
```

- **零配置**：安装插件即用；LMMS 安装、工程目录、Python 均自动探测（详见[可选配置](#可选配置)）。
- **零常驻税**：不开 `/lmms` 就没有任何 schema 进入请求；开了一次整个会话都有，关不需要操作。
- **离线自包含**：两套引擎 vendored 在包内；`lmms-mcp-py` 是纯 Python 标准库实现（自带 `mcp` SDK 替身），**不需要 pip install 任何东西**；Node 引擎用 Harness 自带运行时，不需要单独装 Node。

## 三步上手（TL;DR）

1. `dsh plugin --profile web add git+https://github.com/Mushroomcowisheggs/dsh-lmms-mcp.git`
2. 确认本机装了 LMMS（Python 3.8+ 可选，详见[安装](#安装)）
3. 新建会话，对 Agent 说：「/lmms 写一个 16 小节 A 小调 122 BPM 的 deep house loop 并自测」

## 双引擎与命名空间

| 命名空间 | 引擎 | 擅长 | 运行时 |
|---|---|---|---|
| `mcp__lmms-game__*` | [SarutobiSasuke8/lmms-mcp](https://github.com/SarutobiSasuke8/lmms-mcp) 核心（MIT，vendored） | 作曲（step/melody/chords/`compose_piece`）、循环音乐、LUFS/真峰/频谱**自测**、游戏导出（intro/loop/layers/stingers+manifest）、分轨 | Harness 自带 Node |
| `mcp__lmms__*` | [ZipseLu/lmms-mcp](https://github.com/ZipseLu/lmms-mcp) 核心（MIT，vendored） | **通用编辑任意工程**：1.0–1.3 `.mmp`/`.mmpz` 保真往返、音符/鼓/18 种效果/任意参数自动化/包络/LFO/1.2 与 1.3 双方言 | Python 3.8+ 标准库 |

路由原则：新作曲、游戏音频、质量把关走 `lmms-game`；编辑用户已有工程、或需要 1.3 新增乐器/更多效果器走 `lmms`。skill（`/lmms` 注入）里有完整路由与工作流。

## 会话内使用

输入 `/lmms` 加需求即可。skill 会指导 Agent：

1. 先 `lmms_status` 确认两个引擎就绪；
2. 作曲/循环 → `lmms-game`：定型 → 选音色 → 写声部 → 编排 → 混音 → **测量自检**（LUFS/真峰/削波/loop 接缝）→ 交付（`render_mix` / `export_game_audio`）；
3. 通用编辑 → `lmms`：`open_project` → 编辑 → `save_project` → `render_project`。

约定速查：`lmms-game` 小节从 0 起数、1 拍 = 48 ticks；`lmms` 小节从 1 起数、音符以拍计。两边别对同一文件双写。

## 环境要求

| 组件 | 要求 |
|------|------|
| DeepSeek Harness | DSH Desktop 或 DSH CLI（核心包 `>=0.1.1-rc.2 <=0.2.0-rc.2`） |
| LMMS | 1.2 或 1.3（只用于渲染/试听；纯工程编辑不需要） |
| Python | 可选——3.8+ 标准库，提供通用编辑引擎；没有则 `lmms-game` 照常可用 |
| Node.js / pip | **都不需要**（Node 用 Harness 自带运行时；Python 引擎零依赖） |

## 安装

### 第 1 步：安装 DSH 插件

```bash
dsh plugin --profile web add git+https://github.com/Mushroomcowisheggs/dsh-lmms-mcp.git
```

或在 DSH 网页的插件市场（若已收录）中搜索 `dsh-lmms-mcp` 安装；也可以从本地源码目录安装：`dsh plugin --profile web add <本地路径>`。

> **一份构建兼容 0.1.x 与 0.2.x，无需任何版本豁免**：peer 范围写为 `>=0.1.1-rc.2 <=0.2.0-rc.2`——
> 从 0.1.1-rc.2 一直到当前的 0.2.0-rc.2 都能直接加载。上界用包含式 `<=0.2.0-rc.2` 而不是开放的
> `<0.3.0-0`——后者会把已发布的 `0.2.1-alpha.1` 一并放行，等于替还没验证的新版背书（与 dsh-unity-mcp
> 相同的处理，避开 0.x 上 `^` 只解析 `<0.2.0-0` 的 semver 陷阱）。

### 第 2 步：准备本机环境

按[环境要求](#环境要求)装好 LMMS（渲染/试听用）并加入 PATH——发现只认 PATH 与显式配置，**不猜任何默认安装位置**；Python 3.8+ 可选（通用编辑引擎用，**不需要 pip install 任何东西**）。LMMS 不在 PATH 时用[可选配置](#可选配置)的 `lmmsExecutable` 显式指定。

### 第 3 步：验证

1. 新建会话，对 Agent 说：

   > /lmms 先看状态

   Agent 先调 `lmms_status`：`gameEngine` / `editEngine` 都是 `ready` 即工具就绪（`lmmsFound: true` 表示渲染可用）。

2. 再对 Agent 说：

   > /lmms 写一个 16 小节 A 小调 122 BPM 的 deep house loop 并自测

   Agent 走 `mcp__lmms-game__*` 建工程、编排、混音，最后给出 LUFS / 真峰 / 削波 / loop 接缝的测量自检报告。

安装即用，无需手写 `cordis.patch.yml`。卸载：`dsh plugin --profile web remove dsh-lmms-mcp`。

## 可选配置

在 profile 的 `cordis.patch.yml` 中按 id 覆写（一般无需配置）：

```yaml
- id: lmms-mcp
  config:
    skillName: lmms              # / 手势与 skill 名
    editServerName: lmms         # 通用编辑命名空间
    gameServerName: lmms-game    # 游戏/测量命名空间
    workspace: ''                # 空 = <会话工作目录>/lmms-projects（挂载时创建）
    lmmsExecutable: ''           # 空 = PATH 探测（同 where lmms；不猜任何默认安装位置）
    python: ''                   # 空 = PATH 上的 python；可指绝对路径或 "py -3.8"
    toolCallTimeoutMs: 300000    # 渲染可达数分钟
    env: {}                      # 追加给两个引擎子进程的环境变量
```

引擎级环境变量（`LMMS_PRESETS`/`LMMS_SAMPLES`/`LMMS_FFMPEG` 等）通过 `env` 透传，语义与两个上游仓库一致。

## 打包内容与许可证

| 路径 | 来源 | 许可 |
|---|---|---|
| `lib/` `skills/` `test/` `scripts/` | 本仓库 | MIT |
| `vendor/lmms-mcp-server/` | SarutobiSasuke8/lmms-mcp 运行时（`server.mjs` + 模块 + personas/schema/采样目录） | MIT |
| `vendor/lmms-mcp-py/` | ZipseLu/lmms-mcp 核心（零修改）+ 自研纯 stdlib `mcp` shim | MIT |

vendored 引擎的升级方法与 shim 的协议范围见 `vendor/lmms-mcp-py/README.md`。

## 开发与测试（Development & testing）

```bash
# 回归测试（node:test；手势、插件入口、两个引擎的 stdio 端到端）
npm test
# 或单文件直跑（不 fork 子进程，受限沙箱内可用）：
node test/gesture.test.mjs && node test/plugin-entry.test.mjs

# 烟雾测试：对两个 vendored 引擎发起真实 stdio 握手（不需要 DSH）
npm run smoke            # 全量；npm run smoke -- py|game 单测一侧
```

测试覆盖四类回归：

- 手势检测与 `dsh-tool-skill` 规则一致：空白边界、路径/分数不误触发、非用户来源不能伪造；
- 插件契约：skill user-invocable-only、常态零挂载、`/lmms` 后双引擎 + `lmms_status` 进入该会话作用域、环境变量随会话工作区、同会话不重复挂载、会话间互不泄漏、结果 lossless JSON；
- Python shim：握手/协议协商/48 工具面/真实编辑链/错误语义/资源与提示词（无 Python 自动跳过）；
- Node 引擎：握手/76 工具面/建工程读回（缺依赖自动跳过）。

## 常见问题（FAQ）

**Q：`/lmms` 之后模型说没有工具？**
A：挂载是确定性的——挂载完成才放行手势当步，工具必然同拍可见（fixed，无"晚一拍"兜底）。若仍没有：让 Agent 调 `lmms_status` 看 `gameEngine`/`editEngine` 状态，`failed` 按其提示处理，或重启会话重新 `/lmms`。

**Q：`lmms_status` 报 `lmmsFound: false`？**
A：发现只认显式配置与 PATH（不猜任何默认安装位置）。先确认 `where lmms` 能查到；查不到就装 [LMMS](https://lmms.io/download) 并加入 PATH，或配置 `lmmsExecutable` 指向 `lmms.exe`。不影响纯工程编辑，但渲染/试听不可用。

**Q：`editEngine` 报 python 相关错误？**
A：通用编辑引擎需要 Python 3.8+ 标准库（不需要 pip install）。装 Python 或配置 `python` 指向解释器；没有 Python 时 `mcp__lmms-game__*` 照常可用。

**Q：能在一个会话里先 `/lmms` 再关掉省 token 吗？**
A：目前按设计"开一次管整个会话"（用户可控、模型无权）；会话结束自动归零。需要会话内手动关闭可在配置里提需求。

**Q：两个引擎能混着编辑同一个工程吗？**
A：不建议双写同一文件。分工见[双引擎与命名空间](#双引擎与命名空间)。

**Q：与手动配置 `@deepseek-ai/dsh-mcp-client` 有何区别？**
A：手动配置是常驻（工具永远在清单里）；本插件是手势按需挂载 + 会话作用域 + 自带引擎与 skill。
