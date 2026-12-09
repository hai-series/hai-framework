#!/bin/bash
set -euo pipefail

support=/opt/hai-acceptance
app=/workspace/pip-acceptance
store=/workspace/.pip-dependencies
export PATH="/opt/hai-acceptance/bin:$PATH"
export XDG_CACHE_HOME="$app/.pnpm-cache"
test -f "$app/package.json"
test "$(awk '/^NoNewPrivs:/ {print $2}' /proc/self/status)" = 1
test "$(awk '/^CapEff:/ {print $2}' /proc/self/status)" = 0000000000000000
test ! -S /run/podman/podman.sock && test ! -S /var/run/docker.sock

mkdir -m 700 "$app/.podman-tmp"
p() { TMPDIR="$app/.podman-tmp" /usr/bin/podman --remote --url "$PODMAN_TASK_URL" "$@"; }
app_pid=''
cleanup() {
  if [[ -n $app_pid ]]; then
    kill "$app_pid" 2>/dev/null || true
    wait "$app_pid" 2>/dev/null || true
  fi
  p rm -f postgres redis >/dev/null 2>&1 || true
  p network rm dependencies >/dev/null 2>&1 || true
  rm -rf -- "$store" "$XDG_CACHE_HOME" "$app/.podman-tmp" "$app/node_modules" "$app/apps/pip-acceptance-serv/node_modules" \
    "$app/apps/pip-acceptance-contract/node_modules" "$app/apps/pip-acceptance-serv/dist" "$app/apps/pip-acceptance-contract/dist"
}
trap cleanup EXIT

test "$(p info --format '{{.Host.Security.Rootless}}')" = true
gzip -dc "$support/postgres.tgz" | p load
gzip -dc "$support/redis.tgz" | p load
postgres=sha256:aac5ed9e090c8b3e134bf1dcf3f9fe0787a29cecdf7867de8b53b5d8abc3eef2
redis=sha256:4df5c34dc41256fc4ed293482cb34281e17d133077e9aa3c6a87fda60a356c65
p network create dependencies
export HAI_DB_TYPE=postgresql HAI_DB_HOST=127.0.0.1 HAI_DB_PORT=15432 HAI_DB_DATABASE=hai_acceptance HAI_DB_USER=postgres
export HAI_DB_PASSWORD
HAI_DB_PASSWORD="$(node -p 'require("node:crypto").randomBytes(24).toString("hex")')"
export POSTGRES_PASSWORD="$HAI_DB_PASSWORD"
p run --detach --name postgres --network dependencies --pull never --publish 127.0.0.1:15432:5432 \
  --env POSTGRES_DB=hai_acceptance --env POSTGRES_PASSWORD "$postgres"
unset POSTGRES_PASSWORD
p run --detach --name redis --network dependencies --pull never --publish 127.0.0.1:16379:6379 "$redis"
export HAI_CACHE_TYPE=redis HAI_CACHE_HOST=127.0.0.1 HAI_CACHE_PORT=16379
for ((waited = 0; waited < 60; waited++)); do
  if p exec postgres pg_isready -q -h 127.0.0.1 && [[ "$(p exec redis redis-cli ping)" == PONG ]]; then
    break
  fi
  sleep 1
done
p exec postgres pg_isready -q -h 127.0.0.1
test "$(p run --rm --network dependencies --pull never --entrypoint redis-cli "$redis" -h redis ping)" = PONG
printf '%s\n' 'PostgreSQL ready and Redis DNS/PING verified'

cp -a "$support/pnpm-cache" "$XDG_CACHE_HOME"
chmod -R u+rwX "$XDG_CACHE_HOME"
cp -a "$support/pnpm-store" "$store"
chmod -R u+rwX "$store"
cp -R "$support/fixture-project/." "$app/"
cp "$support/pnpm-lock.yaml" "$app/pnpm-lock.yaml"
cd "$app"
pnpm install --offline --frozen-lockfile --store-dir "$store"
node "$support/configure-test.mjs" "$app"
pnpm test
pnpm compile
export HAI_SERV_SERVER_HOST=127.0.0.1 HAI_SERV_SERVER_PORT=23000 HAI_CORE_LOGGING_LEVEL=warn
(
  cd apps/pip-acceptance-serv
  exec node ../../scripts/run-node.mjs dev . dist/index.js
) >/tmp/hai-acceptance-app.log 2>&1 &
app_pid=$!
node "$support/check-application.mjs" /workspace/acceptance.json
cleanup
trap - EXIT
printf '%s\n' HAI_PODMAN_APPLICATION_VERIFIED
