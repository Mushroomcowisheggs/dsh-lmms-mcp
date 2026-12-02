"""Minimal stdlib-only stand-in for the `mcp` Python SDK.

Only the surface used by ``lmms_mcp/server.py`` is implemented:

- ``mcp.server.MCPServer`` / ``mcp.server.fastmcp.FastMCP``
- ``mcp.server.mcpserver.exceptions.ToolError`` / ``mcp.server.fastmcp.exceptions.ToolError``
- ``mcp.types.ToolAnnotations``

The FastMCP façade collects tools/resources/prompts from the upstream module
unchanged and serves them over the MCP stdio transport (newline-delimited
JSON-RPC 2.0). See ../README.md for provenance and scope.
"""

__all__ = ["types", "server"]
