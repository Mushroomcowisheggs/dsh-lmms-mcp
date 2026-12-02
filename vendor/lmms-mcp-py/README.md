# lmms-mcp-py：ZipseLu/lmms-mcp 核心 + 纯标准库 MCP shim

## 组成

| 目录 | 来源 | 说明 |
|------|------|------|
| `lmms_mcp/` | [ZipseLu/lmms-mcp](https://github.com/ZipseLu/lmms-mcp)（MIT），`src/lmms_mcp/` 原样 vendored，**零修改** | LMMS 项目模型：读写 `.mmp`/`.mmpz`（LMMS 1.0–1.3，1.2/1.3 双方言）、音符/鼓/混音/自动化/资源库/渲染，52 个工具 |
| `mcp/` | 本仓库自研（MIT） | 纯标准库的 `mcp` SDK 替身：FastMCP 门面 + MCP stdio 协议循环 |
| `lmms_mcp_server.py` | 本仓库自研 | 入口：把两者接起来，`python lmms_mcp_server.py` 即为一个完整的 MCP stdio 服务端 |

## 为什么有 shim

上游 `lmms_mcp/server.py` 仅依赖 `mcp` SDK 的极小表面（`FastMCP` 构造、
`tool()/resource()/prompt()` 装饰器、`ToolError`、`ToolAnnotations`），其余模块
（`project.py`/`dialect.py`/`theory.py` 等）是纯标准库。shim 实现这层表面，
于是整个引擎**不需要 pip install 任何东西**，Python 3.8+ 标准库即可运行
（上游标称 3.10+，本 shim 路径已在 3.8.6 上验证）。

## 工具 schema 的来源

shim 在导入期用 `inspect` 从上游函数的真实签名与 Google 风格 docstring
生成 JSON Schema，与上游工具名一一对应，不维护第二份清单；升级 vendored
核心时无需同步任何东西。

## 协议范围

MCP stdio（换行分隔 JSON-RPC 2.0）：`initialize`（回显/降级协商协议版本）、
`ping`、`tools/list`、`tools/call`、`resources/list|read`、`prompts/list|get`。
单线程顺序派发（上游是有状态单线程模型）。工具调用失败以 `isError` 结果返回。

## 升级 vendored 核心

直接用上游 `src/lmms_mcp/` 覆盖 `lmms_mcp/` 即可；shim 只依赖其模块导入面
（`from mcp... import ...` 的语句集合），上游若扩大 SDK 使用面，需同步扩展 shim。
