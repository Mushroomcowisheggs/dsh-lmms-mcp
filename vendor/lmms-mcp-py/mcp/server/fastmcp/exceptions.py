"""Shim for ``mcp.server.fastmcp.exceptions``."""


class ToolError(Exception):
    """A tool call failed with a user-facing message (model can fix the call)."""
