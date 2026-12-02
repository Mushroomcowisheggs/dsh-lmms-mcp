# vendored 补丁记录（升级时必须重新应用）

本目录 vendored 自 [SarutobiSasuke8/lmms-mcp](https://github.com/SarutobiSasuke8/lmms-mcp)。
**整体覆盖会丢以下补丁**，升级后请逐条重新应用并跑 `node --test test/schema-portability.test.mjs`。

## 2026-06：z.tuple → length-2 数组（工具 schema 可移植性）

**问题**：zod `z.tuple` 经 MCP SDK 转出 draft-07 元组写法的 JSON Schema（`items: [{...}, {...}]`）。
OpenAI 系 function calling API 按 JSON Schema 2020-12 元校验拒绝（`items` 只能是 schema 对象/布尔），
且**一个工具 schema 非法会炸掉整轮请求**。

**补丁**（3 处，全部改为 `z.array(X).length(2)`，语义不变）：

| 文件 | 原定义 | 用途 |
|---|---|---|
| `server.mjs` | `noteRange: z.tuple([int 0-127, int 0-127])` | 轨道音域 [低, 高] |
| `tools/audition.mjs` | `timeSignature: z.tuple([int 1-32, int 1-32])` | 拍号 [拍数, 拍值] |
| `tools/melody.mjs` | `cell = z.array(z.tuple([tick 0-191, length 6-192]))` | 动机节奏格 [tick, length]，逐位约束由 `.refine` 保留 |

**回归防线**：`test/schema-portability.test.mjs` 对两个引擎的 `tools/list` 做可移植性 lint
（items 不得为数组、无 additionalItems 等），升级 vendored 引擎后跑一次即可确认。
