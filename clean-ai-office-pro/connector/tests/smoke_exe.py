"""Rooktest voor de gebouwde CleanAIConnector(.exe): start de MCP-server via stdio en doet de MCP-handshake.
Gebruik: python smoke_exe.py <pad-naar-exe>"""
import asyncio
import sys

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main(exe: str) -> None:
    async with stdio_client(StdioServerParameters(command=exe, args=["mcp", "serve"])) as (r, w):
        async with ClientSession(r, w) as s:
            init = await s.initialize()
            assert init.server_info.name == "Clean Business MCP Server", init.server_info
            print("MCP-handshake OK:", init.server_info.name, init.server_info.version)


asyncio.run(main(sys.argv[1]))
