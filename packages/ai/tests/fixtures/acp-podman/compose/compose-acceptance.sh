#!/bin/bash
set -euo pipefail
support=/opt/hai-acceptance
app=/workspace/pip-acceptance
test -f "$app/package.json"
test "$DOCKER_HOST" = unix:///tmp/hai-podman.sock
test ! -S /var/run/docker.sock && test ! -S /run/podman/podman.sock
test "$(awk '/^NoNewPrivs:/ {print $2}' /proc/self/status)" = 1
test "$(awk '/^CapEff:/ {print $2}' /proc/self/status)" = 0000000000000000

scratch="$(mktemp -d "$app/.podman-tmp.XXXXXXXX")"
export HAI_DB_PASSWORD
HAI_DB_PASSWORD="$(node -p 'require("node:crypto").randomBytes(20).toString("hex")')"
podman_task() { TMPDIR="$scratch" /usr/bin/podman --remote --url "$PODMAN_TASK_URL" "$@"; }
compose() { docker compose -p hai-acceptance -f "$support/compose.yaml" "$@"; }
cleanup() {
  rm -rf -- "$scratch" "$app/node_modules" "$app/apps/pip-acceptance-serv/node_modules" \
    "$app/apps/pip-acceptance-contract/node_modules" "$app/apps/pip-acceptance-serv/dist" "$app/apps/pip-acceptance-contract/dist"
}
rollback() {
  local status=$?
  if ((status != 0)); then
    compose ps -a || true
    compose logs --no-color postgres redis || true
  fi
  compose down --volumes --remove-orphans || true
  cleanup
}
trap rollback EXIT

docker compose version
test "$(podman_task info --format '{{.Host.Security.Rootless}}')" = true
for image in postgres redis node; do
  gzip -dc "$support/$image.tgz" | podman_task load
done
podman_task tag aac5ed9e090c8b3e134bf1dcf3f9fe0787a29cecdf7867de8b53b5d8abc3eef2 docker.io/library/postgres:17-alpine
podman_task tag 4df5c34dc41256fc4ed293482cb34281e17d133077e9aa3c6a87fda60a356c65 docker.io/library/redis:7.4.11-alpine
podman_task tag 4d4657ef82b5cf8fd56373dbf8b145cdc6d1d7aabbaca1e6a361efedae04e052 docker.io/library/node:24.22.1-bookworm-slim
compose up -d postgres redis
deadline=$((SECONDS + 90))
while ((SECONDS < deadline)); do
  if compose exec -T postgres pg_isready -q -h 127.0.0.1 -U postgres -d hai_acceptance \
    && [[ "$(compose exec -T redis redis-cli ping)" == PONG ]]; then
    break
  fi
  sleep 0.5
done
compose exec -T postgres pg_isready -h 127.0.0.1 -U postgres -d hai_acceptance
test "$(compose exec -T redis redis-cli ping)" = PONG
compose run --rm --no-deps -T tests
test -s /workspace/acceptance.json
compose down --volumes --remove-orphans
test -z "$(compose ps -aq)"
cleanup
trap - EXIT
printf '%s\n' HAI_COMPOSE_APPLICATION_VERIFIED
