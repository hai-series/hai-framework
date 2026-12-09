#!/bin/bash
set -euo pipefail
support=/opt/hai-acceptance
export PATH="$support/bin:$PATH"
export XDG_CACHE_HOME=/tmp/hai-pnpm-cache
mkdir -p "$XDG_CACHE_HOME" /tmp/hai-pnpm-store
tar -xzf "$support/pnpm-cache.tgz" -C "$XDG_CACHE_HOME"
tar -xzf "$support/pnpm-store.tgz" -C /tmp/hai-pnpm-store
chmod -R u+rwX /tmp/hai-pnpm-store "$XDG_CACHE_HOME"
cp -R "$support/fixture-project/." .
cp "$support/pnpm-lock.yaml" .
pnpm install --offline --frozen-lockfile --store-dir /tmp/hai-pnpm-store
node "$support/configure-test.mjs" "$PWD"
pnpm test
pnpm compile
export HAI_SERV_SERVER_HOST=127.0.0.1 HAI_SERV_SERVER_PORT=23000 HAI_CORE_LOGGING_LEVEL=warn
(
  cd apps/pip-acceptance-serv
  exec node ../../scripts/run-node.mjs dev . dist/index.js
) >/tmp/hai-compose-app.log 2>&1 &
app_pid=$!
trap 'kill "$app_pid" 2>/dev/null || true; wait "$app_pid" 2>/dev/null || true' EXIT
node "$support/check-application.mjs" /workspace/acceptance.json || {
  cat /tmp/hai-compose-app.log
  exit 1
}
