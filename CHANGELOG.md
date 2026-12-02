# Changelog

## 1.0.2 — 2026-06

- **修复 `lmmsFound: false` 假阴性**：LMMS 发现原先写死了「默认安装位置」（`C:/Program Files/LMMS/lmms.exe`），
  装在别处（如 D 盘）即使在 PATH 上（`where lmms` 可查）也被误报未安装。现发现**只认显式配置与 PATH**
  （与 `where lmms` 同语义），**不猜任何默认安装位置**；解析结果同时通过 `LMMS_EXECUTABLE` 显式传给
  两个引擎，探测目标与引擎执行目标不再漂移。见 `lib/lmms-path.js` 与 `test/lmms-path.test.mjs`。

## 1.0.1 — 2026-06

- **修复 `/lmms` 后整轮请求失败**：`z.tuple` 转出 draft-07 元组写法的 JSON Schema（`items: [...]`），被
  OpenAI 系 function calling 的 JSON Schema 2020-12 元校验拒绝。vendored 引擎 3 处 tuple 全部改为
  `z.array(X).length(2)`（`melody.mjs` 的逐位约束由 `.refine` 保留），补丁记录见
  `vendor/lmms-mcp-server/PATCHES.md`。
- 新增 `test/schema-portability.test.mjs` + `test/schema-lint.mjs`：对两个引擎的 `tools/list` 做
  schema 可移植性 lint（items 不得为数组等），升级 vendored 引擎后的第一道防线。

## 1.0.0 — 2026-06

首个版本。

- **`/lmms` 手势门**：常态零工具；用户在会话里发出 `/lmms` 后，两套引擎的完整工具清单挂载到该会话（Agent）作用域，会话结束自动卸载。skill 为 user-invocable-only，模型不可自行触发。
- **双引擎 vendored**：
  - `vendor/lmms-mcp-server`（SarutobiSasuke8/lmms-mcp 核心）：作曲/游戏循环/LUFS·频谱自测/游戏导出，76 工具（`mcp__lmms-game__*`）；
  - `vendor/lmms-mcp-py`（ZipseLu/lmms-mcp 核心，零修改）+ 自研纯标准库 `mcp` shim：通用编辑任意 `.mmp`/`.mmpz`（LMMS 1.0–1.3），48 工具（`mcp__lmms__*`），不需要 pip install。
- **`lmms_status` 诊断工具**：LMMS 安装/数据目录/Python/双引擎挂载状态，激活后可用。
- **零配置**：LMMS 与工程目录自动探测（默认 `<会话工作目录>/lmms-projects`），全部可配置项见 README。
- 回归测试：手势规则、插件契约、双引擎 stdio 端到端；`scripts/smoke.mjs` 不依赖 DSH 的真实握手自检。
