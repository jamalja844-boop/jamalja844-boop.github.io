"""CleanAIConnector: verbindt CLEAN BUSINESS PRO met de AI op uw eigen pc
(Codex met uw ChatGPT-account, Claude Desktop / Claude Code via MCP, of lokaal Ollama)."""
import sys

VERSION = "1.0.0"
# --test: koppeling met de testomgeving, met eigen sleutel, instellingen en MCP-naam naast de gewone koppeling.
TEST = "--test" in sys.argv
MCP_NAME = "clean_business_test" if TEST else "clean_business"
