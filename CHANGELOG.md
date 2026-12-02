# Changelog

## 1.0.5 — 2026-06

- **shim 传输收尾确定性**：会话结束/插件重载掐断 stdio 管道时，服务端曾在 `for line in stdin`
  抛 `ValueError`/`KeyboardInterrupt` 打出崩溃 traceback。现读/写两端的「对端消失」被定义为
  stdio 服务端的生命周期终点：**静默收尾、exit 0**；垃圾输入照旧返回 JSON-RPC `parse error`。
  回归用例见 `test/py-shim.test.mjs`（stdin 关闭 → 静默零退出码）。

## 1.0.4 — 2026-06

- **子 Agent 继承（subagent / fork）**：直接父会话已挂载时，`agent/created` 在创建解析前把
  双引擎 + `lmms_status` 挂载到子 Agent 作用域（serial 监听，确定性），孙链沿血缘递归继承。
  **触发权仍严格在人**：挂载只能由用户 `/lmms` 手势开启（委派 prompt 非 user 来源，无法伪造触发）；
  父未挂载 / 根 Agent 一律不挂载；`agent/disposed` 清理簿记防 id 复用误继承。
  背景：实测子代理不继承 Agent 作用域工具（root 常驻的 unity 工具可见、agent 作用域的 lmms 不可见）。

## 1.0.3 — 2026-06

确定性化（fixed behavior，去除静默 fallback）：

- **挂载时序**：去掉 30 秒超时兜底竞态——挂载完成才放行手势当步，`lmms_status` 与双引擎工具
  **必然在 `/lmms` 当拍可见**，不再有"晚一拍"。
- **`LMMS_EXECUTABLE` 传确定值**：找到给真实路径；未找到给空串（渲染类工具明确失败），
  不再兜底成裸 `lmms` 命令名。
- **显式配置不做 cwd 相对路径猜测**：绝对路径只查存在性，非绝对值一律按命令名走 PATH。
- **shim 确定性化**（`vendor/lmms-mcp-py/mcp/`）：协议版本固定 `2025-06-18`（不回显、不降级）；
  未知/缺失注解在注册期硬错（不再静默给空 schema）；非 JSON 默认值硬错；坏数字参数明确报错
  （不静默穿透）；JSON 解析失败按 JSON-RPC `parse error` 确定性应答；版本号取真实值不兜底 `"0"`。
- **Python 3.8 兼容补丁**（`vendor/lmms-mcp-py/PATCHES.md`）：`lmms_env.py` 两处
  `str.removeprefix`（3.9+ API）改为等价 helper——修复"LMMS 被找到后"
  `add_instrument_track` 等调用在 3.8 上抛 `AttributeError` 的崩溃。
- 回归测试：协议固定版本、坏参数类型、假 LMMS 目录树下的插件清单路径、PATH-only 显式解析。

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
