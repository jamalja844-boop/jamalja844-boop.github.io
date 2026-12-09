"""stdio entry point for local MCP clients (Claude Code, Codex, Claude Desktop).

    AVS_MCP_TOKEN=avs_xxx python -m app.mcp.stdio
"""

from app.bootstrap import init_app_state
from app.mcp.server import mcp


def main() -> None:
    init_app_state(run_migrations=False)
    mcp.run("stdio")


if __name__ == "__main__":
    main()
