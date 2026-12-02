"""Shim for ``mcp.server`` — exposes MCPServer (the mcp>=2 import path)."""

from .fastmcp import FastMCP as MCPServer  # noqa: F401
