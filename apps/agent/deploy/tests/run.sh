#!/bin/bash
# 拉起真实工作台及两个执行节点，保留实际 Runner 回执和页面截图。
set -euo pipefail
root="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
cd "$root"
deploy=apps/agent/deploy
fixture=packages/ai/tests/fixtures/acp-podman
mkdir -p "$root/tmp"
export HAI_COMPOSE_EVIDENCE="$(mktemp -d "$root/tmp/agent-compose-e2e.XXXXXXXX")"
database="${HAI_AGENT_TEST_DB:-postgresql}"
case "$database" in
  postgresql) overlays=() ;;
  mysql) overlays=(-f "$deploy/compose.mysql.yaml") ;;
  *) printf 'Unsupported test database: %s\n' "$database" >&2; exit 2 ;;
esac
project="hai-agent-e2e-$(openssl rand -hex 5)"
export HAI_COMPOSE_PROJECT="$project"
export HAI_COMPOSE_FILE_LIST="$root/$deploy/compose.yaml:$root/$deploy/tests/compose.fixture.yaml"
if [[ "$database" = mysql ]]; then
  HAI_COMPOSE_FILE_LIST+=":$root/$deploy/compose.mysql.yaml"
fi
printf '验收目录 %s\n' "$HAI_COMPOSE_EVIDENCE"
export HAI_AGENT_APP_IMAGE="$project:app" HAI_AGENT_WORKER_IMAGE="$project:worker"
compose() { docker compose -p "$project" -f "$deploy/compose.yaml" "${overlays[@]}" -f "$deploy/tests/compose.fixture.yaml" "$@"; }
started=0
fixture_image=
capture_rows() {
  compose exec -T runner-api node --input-type=module - receipts <"$deploy/tests/read-db.mjs" >"$HAI_COMPOSE_EVIDENCE/runner-rows.json"
}
cleanup() {
  local result=$?
  trap - EXIT INT TERM
  if [[ "$started" = 1 ]]; then
    if [[ "$result" != 0 ]]; then
      capture_rows 2>"$HAI_COMPOSE_EVIDENCE/rows-error.log" || true
    fi
    compose logs --no-color >"$HAI_COMPOSE_EVIDENCE/compose.log" 2>&1 || true
    compose down -v --remove-orphans >"$HAI_COMPOSE_EVIDENCE/cleanup.log" 2>&1 || result=1
  fi
  docker image rm "$HAI_AGENT_WORKER_IMAGE" "$HAI_AGENT_APP_IMAGE" >>"$HAI_COMPOSE_EVIDENCE/cleanup.log" 2>&1 || true
  if [[ -n "$fixture_image" ]]; then
    podman image rm "$fixture_image" >>"$HAI_COMPOSE_EVIDENCE/cleanup.log" 2>&1 || true
    rm -f -- "$HAI_CODEX_ARCHIVE"
  fi
  printf '验收目录 %s\n' "$HAI_COMPOSE_EVIDENCE"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ -z "${HAI_CODEX_IMAGE:-}" && -z "${HAI_CODEX_ARCHIVE:-}" ]]; then
  pnpm exec turbo run build --filter=@h-ai/cli --filter=@h-ai/ai --filter=@h-ai/serv \
    --filter=@h-ai/audit --filter=@h-ai/feedback --filter=@h-ai/reach --continue=dependencies-successful >"$HAI_COMPOSE_EVIDENCE/framework-build.log" 2>&1
  pnpm --filter @h-ai/ai agent:build codex-acp --engine=podman --variant=podman \
    >"$HAI_COMPOSE_EVIDENCE/agent-image.json" 2>"$HAI_COMPOSE_EVIDENCE/agent-build.log"
  base="$(node -p 'require(process.argv[1]).imageId' "$HAI_COMPOSE_EVIDENCE/agent-image.json")"
  fixture_image="localhost/$project:codex"
  export HAI_CODEX_ARCHIVE="$HAI_COMPOSE_EVIDENCE/codex.tar"
  bash "$fixture/prepare.sh" "$base" "$fixture_image" compose >"$HAI_COMPOSE_EVIDENCE/fixture-build.log" 2>&1
  export HAI_CODEX_IMAGE
  HAI_CODEX_IMAGE="$(podman image inspect --format '{{.Id}}' "$fixture_image" | sed 's/^sha256://; s/^/sha256:/')"
  podman save --format docker-archive "$fixture_image" >"$HAI_CODEX_ARCHIVE"
else
  : "$HAI_CODEX_IMAGE" "$HAI_CODEX_ARCHIVE"
  test -s "$HAI_CODEX_ARCHIVE"
fi

port() {
  node -e 'const s=require("node:net").createServer();s.listen(0,"127.0.0.1",()=>{process.stdout.write(String(s.address().port));s.close()})'
}
export HAI_AGENT_PORT HAI_AGENT_ORIGIN HAI_AGENT_BROWSER_PORT HAI_AGENT_LOCALE=en-US
HAI_AGENT_PORT="$(port)"
HAI_AGENT_BROWSER_PORT="$(port)"
HAI_AGENT_ORIGIN="http://127.0.0.1:$HAI_AGENT_BROWSER_PORT"
export HAI_AGENT_COMPOSE_WEB="http://127.0.0.1:$HAI_AGENT_PORT"
export HAI_RUNNER_API_TOKEN="$(openssl rand -hex 32)"
export HAI_ADMIN_DEFAULT_PASSWORD="Aa9-$(openssl rand -hex 16)"
export HAI_AGENT_DB_PASSWORD="$(openssl rand -hex 24)"
export HAI_AGENT_MYSQL_ROOT_PASSWORD="$(openssl rand -hex 24)"
export HAI_AGENT_CACHE_PASSWORD="$(openssl rand -hex 24)"
export HAI_AGENT_VECDB_KEY="$(openssl rand -hex 24)"
export HAI_AGENT_S3_ACCESS_KEY="$(openssl rand -hex 12)"
export HAI_AGENT_S3_SECRET_KEY="$(openssl rand -hex 24)"
export HAI_CODEX_RELAY_TOKEN="$(openssl rand -hex 32)"
export HAI_CODEX_MODEL=hai-compose-fixture
export HAI_CODEX_UPSTREAM_URL=http://model-fixture:19877/v1
export HAI_CODEX_UPSTREAM_KEY="$(openssl rand -hex 24)"
export HAI_AGENT_COMPOSE_URL="$HAI_AGENT_ORIGIN"

compose config --quiet
started=1
compose up -d --build --wait --wait-timeout 480 >"$HAI_COMPOSE_EVIDENCE/compose-start.log" 2>&1
export HAI_AGENT_COMPOSE_API="http://$(compose port runner-api 3000)"
pnpm --filter agent exec playwright test -c deploy/tests/playwright.config.ts | tee "$HAI_COMPOSE_EVIDENCE/playwright.log"
compose logs --no-color model-fixture >"$HAI_COMPOSE_EVIDENCE/model-fixture.log"
for attempt in $(seq 1 60); do
  capture_rows
  if node "$deploy/tests/assert-workers.mjs" "$HAI_COMPOSE_EVIDENCE" >"$HAI_COMPOSE_EVIDENCE/owners.json" 2>"$HAI_COMPOSE_EVIDENCE/ownership.log"; then
    cat "$HAI_COMPOSE_EVIDENCE/owners.json"
    exit 0
  fi
  sleep 1
done
cat "$HAI_COMPOSE_EVIDENCE/ownership.log" >&2
exit 1
