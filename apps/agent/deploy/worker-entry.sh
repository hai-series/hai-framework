#!/bin/bash
set -euo pipefail

cgroup=/sys/fs/cgroup
if [[ "$#" = 0 || "$1" != --delegated ]]; then
  test "$(stat -f -c %T "$cgroup")" = cgroup2fs
  mkdir -p "$cgroup/worker"
  while IFS= read -r pid; do
    printf '%s\n' "$pid" >"$cgroup/worker/cgroup.procs"
  done <"$cgroup/cgroup.procs"
  printf '+cpu +memory +pids\n' >"$cgroup/cgroup.subtree_control"
  exec unshare --mount --cgroup --propagation private "$0" --delegated "$@"
fi
shift
mount --bind "$cgroup/worker" "$cgroup"
mkdir -p "$cgroup/services"
while IFS= read -r pid; do
  printf '%s\n' "$pid" >"$cgroup/services/cgroup.procs"
done <"$cgroup/cgroup.procs"
printf '+cpu +memory +pids\n' >"$cgroup/cgroup.subtree_control"
# 只向本 Worker 委托自己的 cgroup 子树。
chown 1000:1000 "$cgroup" "$cgroup"/{cgroup.procs,cgroup.threads,cgroup.subtree_control}
chown 1000:1000 "$cgroup/services" "$cgroup/services"/{cgroup.procs,cgroup.threads,cgroup.subtree_control}

: "$HAI_RUNNER_NODEID" "$HAI_WORKER_SUBID_START" "$HAI_CODEX_IMAGE"
[[ "$HAI_RUNNER_NODEID" =~ ^[a-z][a-z0-9-]{0,63}$ ]]
[[ "$HAI_WORKER_SUBID_START" =~ ^[1-9][0-9]{5,8}$ ]]
[[ "$HAI_CODEX_IMAGE" =~ ^sha256:[0-9a-f]{64}$ ]]
state="/var/lib/hai-slots/$HAI_RUNNER_NODEID"
mkdir -m 0700 -p "$state" /task-slot
exec 9>"$state/owner.lock"
flock -n 9
printf 'node:%s:65536\n' "$HAI_WORKER_SUBID_START" >/etc/subuid
cp /etc/subuid /etc/subgid

export HOME=/home/node USER=node LOGNAME=node XDG_RUNTIME_DIR=/run/user/1000
export TMPDIR=/home/node/.local/share/containers/tmp
install -d -o node -g node -m 0700 "$XDG_RUNTIME_DIR" "$HOME/.config/containers" "$HOME/.local/share/containers" "$TMPDIR"
cat >"$HOME/.config/containers/containers.conf" <<'CONFIG'
[engine]
cgroup_manager = "cgroupfs"
runtime = "crun"
lock_type = "file"
events_logger = "file"

[network]
network_backend = "netavark"
CONFIG
chown node:node "$HOME/.config/containers/containers.conf"
if [[ ! -s "$state/machine-id" ]]; then
  tr -d '-' </proc/sys/kernel/random/uuid >"$state/machine-id"
fi
cp "$state/machine-id" /etc/machine-id

as_node() { setpriv --reuid=1000 --regid=1000 --init-groups "$@"; }
app_pid=
relay=
mounted=0
cleanup() {
  local status=$?
  trap - EXIT TERM INT
  if [[ -n "$app_pid" ]]; then
    kill -TERM "$app_pid" 2>/dev/null || true
    wait "$app_pid" || [[ "$status" != 0 ]] || status=$?
  fi
  if [[ -n "$relay" ]]; then
    as_node podman rm -f --ignore --time=2 "$relay" || status=1
  fi
  if [[ "$mounted" = 1 ]]; then
    umount /task-slot || status=1
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

if [[ ! -f "$state/slot.ext4" ]]; then
  temporary="$(mktemp "$state/slot.XXXXXXXX")"
  truncate -s 6G "$temporary"
  mkfs.ext4 -q -F -m 0 "$temporary"
  mv "$temporary" "$state/slot.ext4"
fi
# Rootless Podman 的 pause 进程须从第一次启动起就能看到磁盘挂载。
flock /var/lib/hai-slots/loop.lock mount -o loop,nodev,nosuid "$state/slot.ext4" /task-slot
mounted=1
chown node:node /task-slot
chmod 0700 /task-slot
if ! as_node podman image exists "$HAI_CODEX_IMAGE"; then
  as_node podman load -i /opt/hai-agent/codex.tar
  as_node podman image exists "$HAI_CODEX_IMAGE"
fi
if ! as_node podman network exists hai-acp; then
  as_node podman network create --internal --subnet 10.94.0.0/24 hai-acp
fi
test "$(as_node podman network inspect --format '{{.Internal}} {{.Driver}}' hai-acp)" = 'true bridge'

# 中继使用两个网络。Agent 只加入 hai-acp，模型上游凭据只注入中继。
# 由外层 Worker 解析上游域名，保留模型请求的 HTTP Host 与 TLS 服务名。
upstream_host="$(as_node node --input-type=module -e '
  import { lookup } from "node:dns/promises";
  const host = new URL(process.env.HAI_CODEX_UPSTREAM_URL).hostname;
  const { address } = await lookup(host, { family: 4 });
  process.stdout.write(`${host}:${address}`);
')"
as_node podman rm -f --ignore --time=2 hai-model-relay
relay="$(as_node podman run --detach --pull=never --name hai-model-relay \
  --network hai-acp:ip=10.94.0.10 --network podman --cgroups=disabled \
  --add-host "$upstream_host" \
  --user=1000:1000 --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  --env HAI_CODEX_UPSTREAM_URL --env HAI_CODEX_UPSTREAM_KEY --env HAI_CODEX_RELAY_TOKEN \
  --mount type=bind,source=/opt/hai-agent/model-relay.mjs,target=/opt/hai-relay.mjs,readonly \
  --entrypoint node "$HAI_CODEX_IMAGE" /opt/hai-relay.mjs)"
unset HAI_CODEX_UPSTREAM_KEY
setpriv --reuid=1000 --regid=1000 --init-groups "$@" &
app_pid=$!
wait "$app_pid"
app_pid=
