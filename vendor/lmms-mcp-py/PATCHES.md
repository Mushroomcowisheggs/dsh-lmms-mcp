# vendored 补丁记录（升级时必须重新应用）

`lmms_mcp/` vendored 自 [ZipseLu/lmms-mcp](https://github.com/ZipseLu/lmms-mcp)（MIT）。
**整体覆盖会丢以下补丁**，升级后请重新应用并跑 `npm test` + `node scripts/smoke.mjs py`。

## 2026-06：Python 3.8 兼容——str.removeprefix（3.9+ API）

**问题**：`lmms_env.py` 两处调用 `str.removeprefix("lib")`（3.9+ API）。当 LMMS 数据树被找到、
插件清单扫描实际执行时（如挂载已传 `LMMS_EXECUTABLE`），Python 3.8 上抛
`AttributeError: 'str' object has no attribute 'removeprefix'`，`add_instrument_track` 等
配置音色的调用全部失败。此前未暴露是因为「LMMS 未找到」分支跳过了扫描。

**补丁**：新增 `_strip_lib_prefix()` helper（等价实现），替换两处调用：

| 位置 | 原调用 | 用途 |
|---|---|---|
| `lmms_env.py` `version()` | `f.stem.lower().removeprefix("lib")` | 按插件名嗅探 LMMS 版本（1.2/1.3） |
| `lmms_env.py` 插件清单扫描 | `Path(entry.name).stem.lower().removeprefix("lib")` | 插件可用性清单（`lib` 前缀剥离） |

## 2026-06：Python 3.8 兼容——ET.indent（3.9+ API）

**问题**：`fileio.py` 的 `serialize()` 调用 `ET.indent()`（3.9+ API），Python 3.8 上
`save_project`/任何落盘操作抛 `AttributeError: module 'xml.etree.ElementTree' has no attribute 'indent'`。

**补丁**：`fileio.py` 新增 `_indent()` 自实现并**统一使用**（不按 Python 版本分叉）——
各版本缩进输出完全一致（fixed behavior）。

**回归防线**：`test/py-shim.test.mjs` 的「LMMS 数据树存在时的插件清单路径」用例构造假 LMMS
目录树（含 `plugins/lib*.dll`）并带 `LMMS_EXECUTABLE` 启动 shim，覆盖插件扫描路径；
「真实编辑调用」用例覆盖 save_project 落盘路径。
