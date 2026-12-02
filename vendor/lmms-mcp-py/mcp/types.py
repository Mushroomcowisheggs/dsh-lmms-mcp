"""Shim for ``mcp.types`` — only ToolAnnotations is used by the vendored server."""


class ToolAnnotations:
    """MCP tool annotations (spec fields kept verbatim)."""

    def __init__(
        self,
        title=None,
        readOnlyHint=None,
        destructiveHint=None,
        idempotentHint=None,
        openWorldHint=None,
    ):
        self.title = title
        self.readOnlyHint = readOnlyHint
        self.destructiveHint = destructiveHint
        self.idempotentHint = idempotentHint
        self.openWorldHint = openWorldHint

    def to_json(self):
        out = {}
        for key in (
            "title",
            "readOnlyHint",
            "destructiveHint",
            "idempotentHint",
            "openWorldHint",
        ):
            value = getattr(self, key)
            if value is not None:
                out[key] = value
        return out
