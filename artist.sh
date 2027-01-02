#!/bin/sh
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
node="$root/engine/.toolchain/node-v24.24.0-darwin-arm64/bin/node"
if [ ! -x "$node" ]; then node=node; fi
exec "$node" "$root/tools/gemini-artist/agent/run.mjs" "$@"
