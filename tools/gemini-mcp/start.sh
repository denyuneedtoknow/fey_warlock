#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
node=engine/.toolchain/node-v24.24.0-darwin-arm64/bin/node
if [ ! -x "$node" ]; then node=node; fi
exec "$node" --disable-warning=ExperimentalWarning tools/gemini-mcp/server.mjs
