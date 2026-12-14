#!/usr/bin/env bash
# Turns Adobe CEP PlayerDebugMode off again (undo of the optional installer step).
for v in 9 10 11 12 13 14 15; do defaults delete "com.adobe.CSXS.$v" PlayerDebugMode 2>/dev/null || true; done
echo "CEP PlayerDebugMode removed. The Premiere MCP Bridge (CEP) panel will no longer load."
