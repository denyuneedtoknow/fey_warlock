#!/bin/sh
set -eu

project_root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
local_node="$project_root/engine/.toolchain/node-v24.24.0-darwin-arm64/bin"

if [ -x "$local_node/node" ] && [ -x "$local_node/npm" ]; then
  PATH="$local_node:$PATH"
  export PATH
fi

if ! command -v npm >/dev/null 2>&1; then
  echo 'Не знайдено npm. Встановіть Node.js 24 або підключіть його через nvm.' >&2
  exit 1
fi

exec npm --prefix "$project_root/engine" run dev -- --open "$@"
