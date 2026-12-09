#!/bin/bash
# 从仓库根目录执行。先构建当前分支的 @h-ai/cli 及其依赖。
set -euo pipefail
base="${1:?Provide the local Codex podman image ID}"
image="${2:?Provide the test image tag}"
variant="${3:-podman}"
[[ "$variant" = podman || "$variant" = compose ]]
root="$(pwd)"
fixtures="$root/packages/ai/tests/fixtures/acp-podman"
cli="$root/packages/cli/dist/index.js"
test -f "$cli"
podman image exists "$base"

temporary="$(mktemp -d)"
trap 'rm -rf -- "$temporary"' EXIT
context="$temporary/context"
mkdir -p "$context/bin" "$context/cli" "$temporary/workspace"
node "$cli" --cwd "$temporary/workspace" create pip-acceptance --type api --defaults --no-install --no-git --no-deploy
project="$temporary/workspace/pip-acceptance"
node "$root/packages/cli/tests/helpers/prepare-local-fixture.mjs" "$project" "$context/fixture-project"
export XDG_CACHE_HOME="$context/pnpm-cache"
pnpm --dir "$project" install --store-dir "$context/pnpm-store"
pnpm --dir "$project" install --frozen-lockfile --store-dir "$context/pnpm-store"
cp "$project/pnpm-lock.yaml" "$context/pnpm-lock.yaml"
if [[ "$variant" = compose ]]; then
  cli_version="$(node -p 'require("./packages/cli/package.json").version')"
  npm install --prefix "$context/cli" --prefer-offline --no-audit --no-fund --ignore-scripts \
    "$project/.hai-fixture-packages/h-ai-cli-$cli_version.tgz" "$project/.hai-fixture-packages/h-ai-core-$cli_version.tgz"
  # Podman 的 keep-id 无需为离线依赖处理数万个镜像条目。
  for directory in pnpm-cache pnpm-store; do
    tar -C "$context/$directory" -cf - . | gzip -1 >"$context/$directory.tgz"
    rm -rf -- "$context/$directory"
  done
else
  cp -R "$project/node_modules" "$context/cli/"
fi

arch="$(node -p 'process.arch')"
pnpm_version="$(pnpm --version)"
pnpm_archive="$(npm pack --silent --pack-destination "$temporary" "@pnpm/exe.linux-$arch@$pnpm_version")"
tar -xOzf "$temporary/$pnpm_archive" package/pnpm >"$context/bin/pnpm"
chmod 0755 "$context/bin/pnpm"

postgres='docker.io/library/postgres@sha256:3540c0362c809df084ffac0ae69fe794515f9de92692f02178bcdce0ef0302ac'
redis='docker.io/library/redis@sha256:8be847644e195abc4c10c8d9936cfa45332eccc6b714fa7b186ff43f1f4d5579'
podman pull --policy=missing --platform linux/amd64 "$postgres"
podman pull --policy=missing --platform linux/amd64 "$redis"
test "$(podman image inspect --format '{{.Id}}' "$postgres" | sed 's/^sha256://')" = aac5ed9e090c8b3e134bf1dcf3f9fe0787a29cecdf7867de8b53b5d8abc3eef2
test "$(podman image inspect --format '{{.Id}}' "$redis" | sed 's/^sha256://')" = 4df5c34dc41256fc4ed293482cb34281e17d133077e9aa3c6a87fda60a356c65
podman save "$postgres" | gzip -1 >"$context/postgres.tgz"
podman save "$redis" | gzip -1 >"$context/redis.tgz"

cp "$fixtures/"{application.sh,configure-test.mjs,check-application.mjs} "$context/"
if [[ "$variant" = compose ]]; then
  node_image='docker.io/library/node:24.22.1-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c'
  podman pull --policy=missing --platform linux/amd64 "$node_image"
  podman save "$node_image" | gzip -1 >"$context/node.tgz"
  cp "$fixtures/compose/"{compose.yaml,compose-acceptance.sh,run-code-tests.sh} "$context/"
fi
chmod -R a+rX "$context"
cat >"$context/Dockerfile" <<'CONTAINER'
ARG BASE
FROM ${BASE}
USER root
COPY . /opt/hai-acceptance/
RUN ln -s /opt/hai-acceptance/bin/pnpm /usr/local/bin/pnpm \
 && ln -s /opt/hai-acceptance/cli/node_modules/@h-ai/cli/dist/index.js /usr/local/bin/hai
USER node
CONTAINER
printf '%s\n' Dockerfile >"$context/.containerignore"
podman build --pull=never --network=none --build-arg "BASE=$base" --tag "$image" "$context"
