"""Entry point: run the vendored lmms_mcp server on the stdlib shim.

Usage: python lmms_mcp_server.py
Speaks the MCP stdio transport on stdin/stdout. Requires nothing but a Python
3.8+ standard library: the `mcp` SDK is replaced by the local `mcp/` shim, and
`lmms_mcp/` is the upstream project core vendored unmodified.
"""

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from lmms_mcp.server import main  # noqa: E402

if __name__ == "__main__":
    main()
