"""FastMCP façade: collects tools/resources/prompts, serves MCP over stdio.

The upstream ``lmms_mcp/server.py`` is vendored **unmodified**; this module
stands in for the ``mcp`` SDK so the server runs on a bare Python stdlib.
Python 3.8+ (tested on 3.8.6).

Protocol scope: newline-delimited JSON-RPC 2.0 (MCP stdio transport) with
``initialize``/``ping``/``tools``/``resources``/``prompts`` methods at a pinned
protocol version (no negotiation, no downgrade). One request is dispatched at a
time (upstream is stateful and single-threaded).

Fixed behavior throughout: unknown annotations, non-JSON defaults and bad
argument types are hard errors with explicit messages — no silent fallbacks.
"""

import inspect
import json
import re
import sys

from .exceptions import ToolError  # re-exported for callers that want it here

__all__ = ["FastMCP", "ToolError"]

_PROTOCOL_VERSION = "2025-06-18"

_PRIMITIVES = {
    "str": {"type": "string"},
    "string": {"type": "string"},
    "int": {"type": "integer"},
    "float": {"type": "number"},
    "bool": {"type": "boolean"},
    "list": {"type": "array"},
    "dict": {"type": "object"},
}


def _split_unions(text):
    """Split an annotation string on top-level `|` (bracket-aware)."""
    parts, depth, current = [], 0, []
    for ch in text:
        if ch in "[(":
            depth += 1
        elif ch in "])":
            depth -= 1
        if ch == "|" and depth == 0:
            parts.append("".join(current).strip())
            current = []
        else:
            current.append(ch)
    tail = "".join(current).strip()
    if tail:
        parts.append(tail)
    return [p for p in parts if p]


def _annotation_to_schema(annotation):
    """JSON Schema for one parameter annotation (string or class).

    Unknown or missing annotations are a hard error at registration (fixed
    behavior): no silent empty-schema fallback that would hide upstream drift.
    """
    if annotation is inspect.Parameter.empty:
        raise ValueError("parameter has no annotation; annotate it explicitly")
    if not isinstance(annotation, str):
        name = getattr(annotation, "__name__", None)
        if name in _PRIMITIVES:
            return dict(_PRIMITIVES[name])
        raise ValueError("unhandled annotation class: %r" % (annotation,))
    parts = _split_unions(annotation)
    schemas = []
    for part in parts:
        if part in ("None", "NoneType", "type(None)"):
            continue
        schemas.append(_part_schema(part))
    if not schemas:
        raise ValueError("annotation has no value type: %r" % annotation)
    if len(schemas) == 1:
        return schemas[0]
    return {"anyOf": schemas}


def _part_schema(part):
    part = part.strip()
    if part in _PRIMITIVES:
        return dict(_PRIMITIVES[part])
    match = re.match(r"^list\[(.+)\]$", part)
    if match:
        return {"type": "array", "items": _annotation_to_schema(match.group(1))}
    match = re.match(r"^dict\[[^,]+,\s*(.+)\]$", part)
    if match:
        return {
            "type": "object",
            "additionalProperties": _annotation_to_schema(match.group(1)),
        }
    raise ValueError("unhandled annotation: %r" % part)


def _docstring_params(doc):
    """Google-style `Args:` section -> {param: description} (best effort)."""
    if not doc:
        return {}
    lines = doc.splitlines()
    descriptions, collecting, current = {}, False, None
    for line in lines:
        stripped = line.strip()
        if not collecting:
            if stripped in ("Args:", "Arguments:", "Parameters:"):
                collecting = True
            continue
        if re.match(r"^(Returns|Yields|Raises|Examples?|Note|Notes):", stripped):
            break
        match = re.match(r"^(\w+):\s*(.*)$", stripped)
        if match and len(line) - len(line.lstrip()) >= 4:
            current = match.group(1)
            descriptions[current] = match.group(2).strip()
        elif current is not None and stripped:
            descriptions[current] = (descriptions[current] + " " + stripped).strip()
    return descriptions


def _jsonable(value):
    """Defaults must be JSON values (tuple -> list). Anything else is a hard
    error at registration: fixed values only, no string-coercion fallback."""
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, (list, tuple)):
        return [_jsonable(item) for item in value]
    if isinstance(value, dict):
        return {str(key): _jsonable(item) for key, item in value.items()}
    raise TypeError("non-JSON default value: %r" % (value,))


def _build_input_schema(fn):
    signature = inspect.signature(fn)  # let failures propagate: fixed behavior
    doc_params = _docstring_params(inspect.getdoc(fn))
    properties, required = {}, []
    for name, param in signature.parameters.items():
        if param.kind in (param.VAR_POSITIONAL, param.VAR_KEYWORD):
            continue
        schema = dict(_annotation_to_schema(param.annotation))
        if name in doc_params:
            schema["description"] = doc_params[name]
        if param.default is not inspect.Parameter.empty:
            schema["default"] = _jsonable(param.default)
        else:
            required.append(name)
        properties[name] = schema
    schema = {
        "type": "object",
        "properties": properties,
        "additionalProperties": False,
    }
    if required:
        schema["required"] = required
    return schema


def _coerce(name, value, schema):
    """Declared-type enforcement: numeric strings convert to the declared
    number type; anything unconvertible is an explicit error (no pass-through)."""
    kind = schema.get("type") if isinstance(schema, dict) else None
    if kind == "integer" and isinstance(value, str):
        try:
            return int(value)
        except ValueError:
            raise ValueError("argument %r must be an integer, got %r" % (name, value))
    if kind == "number" and isinstance(value, str):
        try:
            return float(value)
        except ValueError:
            raise ValueError("argument %r must be a number, got %r" % (name, value))
    return value


class FastMCP:
    def __init__(self, name, instructions=None):
        self.name = name
        self.instructions = instructions
        self._tools = {}
        self._resources = {}
        self._prompts = {}

    # ---- registration API (the subset server.py uses) --------------------

    def tool(self, *, name=None, description=None, annotations=None):
        def decorator(fn):
            tool_name = name or fn.__name__
            self._tools[tool_name] = {
                "fn": fn,
                "name": tool_name,
                "description": (description or inspect.getdoc(fn) or "").strip(),
                "inputSchema": _build_input_schema(fn),
                "annotations": annotations.to_json() if annotations is not None else None,
            }
            return fn

        return decorator

    def resource(self, uri, *, name=None, mime_type=None, description=None):
        def decorator(fn):
            self._resources[uri] = {
                "fn": fn,
                "uri": uri,
                "name": name or fn.__name__,
                "mimeType": mime_type or "text/plain",
                "description": (description or inspect.getdoc(fn) or "").strip(),
            }
            return fn

        return decorator

    def prompt(self, *, name=None, description=None):
        def decorator(fn):
            prompt_name = name or fn.__name__
            arguments = []
            try:
                signature = inspect.signature(fn)
            except (TypeError, ValueError):
                signature = None
            if signature is not None:
                doc_params = _docstring_params(inspect.getdoc(fn))
                for pname, param in signature.parameters.items():
                    arguments.append(
                        {
                            "name": pname,
                            "required": param.default is inspect.Parameter.empty,
                            **(
                                {"description": doc_params[pname]}
                                if pname in doc_params
                                else {}
                            ),
                        }
                    )
            self._prompts[prompt_name] = {
                "fn": fn,
                "name": prompt_name,
                "description": (description or inspect.getdoc(fn) or "").strip(),
                "arguments": arguments,
            }
            return fn

        return decorator

    # ---- stdio serving ---------------------------------------------------

    def run(self, transport="stdio"):
        if transport != "stdio":
            raise ValueError("the shim only implements the stdio transport")
        stdin = sys.stdin.buffer
        stdout = sys.stdout.buffer
        while True:
            try:
                line = stdin.readline()
            except (OSError, ValueError, KeyboardInterrupt):
                # 传输被对端收走（会话结束/插件重载/进程回收/ctrl 事件）= stdio 服务端
                # 的生命周期终点。固定语义：静默收尾、零退出码，绝不打崩溃 traceback。
                break
            if not line:
                break  # EOF：对端正常关闭，同上。
            line = line.strip()
            if not line:
                continue
            try:
                message = json.loads(line.decode("utf-8"))
            except ValueError:
                # 解析失败确定性应答（JSON-RPC parse error），不静默丢弃。
                if not _write(stdout, _error(None, -32700, "parse error")):
                    break
                continue
            batch = message if isinstance(message, list) else [message]
            responses = []
            for item in batch:
                response = self._handle(item)
                if response is not None:
                    responses.append(response)
            if not responses:
                continue
            payload = responses if isinstance(message, list) else responses[0]
            if not _write(stdout, payload):
                break

    def _handle(self, message):
        if not isinstance(message, dict):
            return None
        method = message.get("method")
        request_id = message.get("id")
        is_request = "id" in message
        try:
            result = self._dispatch(method, message.get("params") or {})
        except _MethodNotFound as exc:
            return (
                _error(request_id, -32601, str(exc)) if is_request else None
            )
        except Exception as exc:  # noqa: BLE001 - report, never crash the loop
            return (
                _error(request_id, -32603, "internal error: %s: %s" % (type(exc).__name__, exc))
                if is_request
                else None
            )
        if not is_request:
            return None
        return {"jsonrpc": "2.0", "id": request_id, "result": result}

    def _dispatch(self, method, params):
        if method == "initialize":
            result = {
                # 固定协议版本：不协商、不回显、不降级（fixed behavior）。
                # 客户端请求的版本与此不符时按 MCP 规范自行选择是否继续。
                "protocolVersion": _PROTOCOL_VERSION,
                "capabilities": {
                    "tools": {"listChanged": False},
                    "resources": {"subscribe": False, "listChanged": False},
                    "prompts": {"listChanged": False},
                },
                "serverInfo": {"name": self.name, "version": _server_version()},
            }
            if self.instructions:
                result["instructions"] = self.instructions
            return result
        if method in (
            "notifications/initialized",
            "notifications/cancelled",
            "notifications/progress",
            "notifications/roots/list_changed",
        ):
            return {}
        if method == "ping":
            return {}
        if method == "tools/list":
            tools = []
            for entry in self._tools.values():
                tool = {
                    "name": entry["name"],
                    "description": entry["description"],
                    "inputSchema": entry["inputSchema"],
                }
                if entry["annotations"]:
                    tool["annotations"] = entry["annotations"]
                tools.append(tool)
            return {"tools": tools}
        if method == "tools/call":
            return self._call_tool(params)
        if method == "resources/list":
            return {
                "resources": [
                    {
                        "uri": entry["uri"],
                        "name": entry["name"],
                        "mimeType": entry["mimeType"],
                        **(
                            {"description": entry["description"]}
                            if entry["description"]
                            else {}
                        ),
                    }
                    for entry in self._resources.values()
                ]
            }
        if method == "resources/templates/list":
            return {"resourceTemplates": []}
        if method == "resources/read":
            uri = params.get("uri")
            entry = self._resources.get(uri)
            if entry is None:
                raise _MethodNotFound("resource not found: %s" % uri)
            text = entry["fn"]()
            return {
                "contents": [
                    {
                        "uri": uri,
                        "mimeType": entry["mimeType"],
                        "text": text if isinstance(text, str) else json.dumps(text),
                    }
                ]
            }
        if method == "prompts/list":
            return {
                "prompts": [
                    {
                        "name": entry["name"],
                        **(
                            {"description": entry["description"]}
                            if entry["description"]
                            else {}
                        ),
                        "arguments": entry["arguments"],
                    }
                    for entry in self._prompts.values()
                ]
            }
        if method == "prompts/get":
            entry = self._prompts.get(params.get("name"))
            if entry is None:
                raise _MethodNotFound("prompt not found: %s" % params.get("name"))
            arguments = params.get("arguments") or {}
            text = entry["fn"](**arguments)
            return {
                **({"description": entry["description"]} if entry["description"] else {}),
                "messages": [
                    {
                        "role": "user",
                        "content": {
                            "type": "text",
                            "text": text if isinstance(text, str) else json.dumps(text),
                        },
                    }
                ],
            }
        if method == "logging/setLevel":
            return {}
        raise _MethodNotFound("method not found: %s" % method)

    def _call_tool(self, params):
        name = params.get("name")
        entry = self._tools.get(name)
        arguments = params.get("arguments") or {}
        if entry is None:
            return _tool_error("unknown tool: %s" % name)
        properties = entry["inputSchema"].get("properties", {})
        required = entry["inputSchema"].get("required", [])
        unknown = [key for key in arguments if key not in properties]
        if unknown:
            return _tool_error(
                "unexpected argument(s) for %s: %s" % (name, ", ".join(sorted(unknown)))
            )
        missing = [key for key in required if key not in arguments]
        if missing:
            return _tool_error(
                "missing required argument(s) for %s: %s" % (name, ", ".join(missing))
            )
        try:
            coerced = {
                key: _coerce(key, value, properties.get(key, {}))
                for key, value in arguments.items()
            }
        except ValueError as exc:
            return _tool_error(str(exc))
        try:
            result = entry["fn"](**coerced)
        except ToolError as exc:
            return _tool_error(str(exc))
        except Exception as exc:  # noqa: BLE001 - surface to the model, keep serving
            return _tool_error("internal error (%s: %s)" % (type(exc).__name__, exc))
        text = result if isinstance(result, str) else json.dumps(result, ensure_ascii=False)
        return {"content": [{"type": "text", "text": text}]}


class _MethodNotFound(Exception):
    pass


def _write(stdout, payload):
    """写一行 JSON-RPC 应答。对端消失（管道断开）= 传输终点：返回 False 让 run() 收尾。"""
    try:
        stdout.write((json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8"))
        stdout.flush()
        return True
    except (OSError, ValueError):
        return False


def _tool_error(message):
    return {"content": [{"type": "text", "text": message}], "isError": True}


def _error(request_id, code, message):
    return {
        "jsonrpc": "2.0",
        "id": request_id,
        "error": {"code": code, "message": message},
    }


def _server_version():
    # 固定取上游真实版本；导入失败是明确故障，不做 "0" 兜底。
    from lmms_mcp import __version__  # noqa: WPS433 (late import by design)

    return __version__
