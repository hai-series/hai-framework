#!/bin/bash
# 从仓库根目录执行。先构建当前分支的 @h-ai/cli 及其依赖。
set -euo pipefail
base="${1:?Provide the local Codex podman image ID}"
image="${2:?Provide the test image tag}"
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
export XDG_CACHE_HOME="$context/pnpm-cache"
pnpm --dir "$project" install --store-dir "$context/pnpm-store"
pnpm --dir "$project" install --frozen-lockfile --store-dir "$context/pnpm-store"
cp "$project/pnpm-lock.yaml" "$context/pnpm-lock.yaml"
cp -R "$project/node_modules" "$context/cli/"
cp -R "$root/packages/cli/dist/." "$context/cli/node_modules/@h-ai/cli/dist/"
cp -R "$root/packages/core/dist/." "$context/cli/node_modules/@h-ai/core/dist/"

arch="$(node -p 'process.arch')"
pnpm_version="$(pnpm --version)"
pnpm_archive="$(npm pack --silent --pack-destination "$temporary" "@pnpm/exe.linux-$arch@$pnpm_version")"
tar -xOzf "$temporary/$pnpm_archive" package/pnpm >"$context/bin/pnpm"
chmod 0755 "$context/bin/pnpm"

postgres='docker.io/library/postgres@sha256:3540c0362c809df084ffac0ae69fe794515f9de92692f02178bcdce0ef0302ac'
redis='docker.io/library/redis@sha256:8be847644e195abc4c10c8d9936cfa45332eccc6b714fa7b186ff43f1f4d5579'
podman pull --platform linux/amd64 "$postgres"
podman pull --platform linux/amd64 "$redis"
test "$(podman image inspect --format '{{.Id}}' "$postgres" | sed 's/^sha256://')" = aac5ed9e090c8b3e134bf1dcf3f9fe0787a29cecdf7867de8b53b5d8abc3eef2
test "$(podman image inspect --format '{{.Id}}' "$redis" | sed 's/^sha256://')" = 4df5c34dc41256fc4ed293482cb34281e17d133077e9aa3c6a87fda60a356c65
podman save "$postgres" | gzip -1 >"$context/postgres.tgz"
podman save "$redis" | gzip -1 >"$context/redis.tgz"

cp "$fixtures/"{application.sh,configure-test.mjs,check-application.mjs} "$context/"
cat >"$context/Dockerfile" <<'CONTAINER'
ARG BASE
FROM ${BASE}
USER root
COPY . /opt/hai-acceptance/
RUN ln -s /opt/hai-acceptance/bin/pnpm /usr/local/bin/pnpm \
 && ln -s /opt/hai-acceptance/cli/node_modules/@h-ai/cli/dist/index.js /usr/local/bin/hai \
 && chmod -R a+rX /opt/hai-acceptance
USER node
CONTAINER
printf '%s\n' Dockerfile >"$context/.containerignore"
podman build --pull=never --network=none --build-arg "BASE=$base" --tag "$image" "$context"
