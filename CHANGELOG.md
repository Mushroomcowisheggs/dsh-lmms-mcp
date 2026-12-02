# Changelog

## 1.0.0 — 2026-06

首个版本。

- **`/lmms` 手势门**：常态零工具；用户在会话里发出 `/lmms` 后，两套引擎的完整工具清单挂载到该会话（Agent）作用域，会话结束自动卸载。skill 为 user-invocable-only，模型不可自行触发。
- **双引擎 vendored**：
  - `vendor/lmms-mcp-server`（SarutobiSasuke8/lmms-mcp 核心）：作曲/游戏循环/LUFS·频谱自测/游戏导出，76 工具（`mcp__lmms-game__*`）；
  - `vendor/lmms-mcp-py`（ZipseLu/lmms-mcp 核心，零修改）+ 自研纯标准库 `mcp` shim：通用编辑任意 `.mmp`/`.mmpz`（LMMS 1.0–1.3），48 工具（`mcp__lmms__*`），不需要 pip install。
- **`lmms_status` 诊断工具**：LMMS 安装/数据目录/Python/双引擎挂载状态，激活后可用。
- **零配置**：LMMS 与工程目录自动探测（默认 `<会话工作目录>/lmms-projects`），全部可配置项见 README。
- 回归测试：手势规则、插件契约、双引擎 stdio 端到端；`scripts/smoke.mjs` 不依赖 DSH 的真实握手自检。
