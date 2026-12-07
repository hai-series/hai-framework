/** 生成目标机部署根入口及各成功发布使用的容器运维脚本。 */
import { createComposeContainerLookupScript } from './deploy-compose-identity.js'
import { deploymentRuntimeFunctions, deploymentStoreHeader } from './deploy-runtime-selection.js'
import { shellArgument } from './deploy-shell.js'

/**
 * 为指定项目、环境和 Docker 模式生成容器管理脚本。在部署锁内预留入口名称，健康检查通过后再发布。
 * @param options - 部署选项。
 * @param options.projectName - 已归一化的项目名称。
 * @param options.environment - 部署环境标识。
 * @param options.dockerMode - 目标机的 Docker 连接模式。
 * @param options.backendState - 由部署模块生成的后端连接脚本。
 * @returns 嵌入 apply 脚本的 Shell 函数文本。
 * @example 模块内部上下文
 * ```ts
 * function managementScript(backendState: string) {
 *   return createDeploymentManagementScript({
 *     projectName: 'orders',
 *     environment: 'prod',
 *     dockerMode: 'rootless',
 *     backendState,
 *   })
 * }
 * ```
 */
export function createDeploymentManagementScript(options: {
  projectName: string
  environment: string
  dockerMode: 'default' | 'rootless'
  backendState: string
}): string {
  const values = {
    PROJECT: shellArgument(`hai-${options.projectName}`),
    ENVIRONMENT: shellArgument(options.environment),
    DOCKER_MODE: shellArgument(options.dockerMode),
    RUNTIME_FUNCTIONS: deploymentRuntimeFunctions,
    STORE_HEADER: deploymentStoreHeader,
    BACKEND_STATE: options.backendState,
    LOOKUP: createComposeContainerLookupScript(),
  }
  return String.raw`
management_actions='start stop restart status logs'
prepare_deployment_management() {
  management_entry="$metadata_work/management-entry"
  cat > "$management_entry" <<'HAI_MANAGEMENT_ENTRY'
#!/bin/sh
# 运维入口：从脚本所在目录定位部署根，始终使用 current 选定的成功发布。
set -eu
fail() { printf '%s\n' "$*" >&2; exit 1; }
root=$(CDPATH= cd -P -- "$(dirname -- "$0")" && pwd -P)
action=$(basename -- "$0" .sh)
case "$action" in
  start|stop|restart)
    test -f "$root/.deploy.lock" && test ! -L "$root/.deploy.lock" || fail 'Deployment lock is missing or invalid.'
    # 修改容器前先锁定，与发布、恢复及其他启停操作协调。
    exec 9<>"$root/.deploy.lock"
    if flock -n 9; then :; else
      lock_code=$?
      printf 'Cannot acquire the deployment lock (exit %s). Wait for any active deployment or management command to finish.\n' "$lock_code" >&2
      exit "$lock_code"
    fi
    ;;
  status|logs) ;;
  *) fail 'Unknown deployment management command.';;
esac
test -f "$root/current" && test ! -L "$root/current" || fail 'No successful deployment found.'
id=$(cat -- "$root/current")
case "$id" in ''|.|..|*[!A-Za-z0-9._-]*) fail 'Invalid current deployment ID.';; esac
release="$root/releases/$id"
for directory in "$root/releases" "$release" "$release/.hai"; do
  test -d "$directory" && test ! -L "$directory" || fail 'Invalid current release directory.'
done
manager="$release/.hai/manage.sh"
test -f "$manager" && test ! -L "$manager" || fail 'Current release has no management script. Apply a new deployment bundle first.'
case "$action" in status|logs) exec sh "$manager" "$root" "$id" "$action" "$@";; esac
# 中断时由仍在执行的子进程持锁，正常收尾显式释放可能被后台进程继承的锁。
trap 'exit 130' HUP INT TERM
code=0
sh "$manager" "$root" "$id" "$action" "$@" || code=$?
flock -u 9
exit "$code"
HAI_MANAGEMENT_ENTRY
  chmod 700 "$management_entry"
  for management_action in $management_actions; do
    management_path="$root/$management_action.sh"
    if [ -e "$management_path" ] || [ -L "$management_path" ]; then
      test -f "$management_path" && test ! -L "$management_path" && test -x "$management_path" &&
        cmp -s -- "$management_entry" "$management_path" || {
          printf 'Deployment management entry already exists: %s. Move it aside before applying this bundle.\n' "$management_path" >&2
          return 1
        }
      continue
    fi
    cp -- "$management_entry" "$metadata_work/$management_action.sh"
  done
}
install_deployment_management() {
  (set -C; cat > "$release/.hai/manage.sh") <<'HAI_MANAGEMENT_RELEASE'
#!/bin/sh
set -eu
umask 077
fail() { printf '%s\n' "$*" >&2; exit 1; }
root=$1
id=$2
action=$3
shift 3
release="$root/releases/$id"
project=@@PROJECT@@
export HAI_DEPLOY_ENVIRONMENT=@@ENVIRONMENT@@
@@RUNTIME_FUNCTIONS@@
@@STORE_HEADER@@
@@BACKEND_STATE@@
@@LOOKUP@@
if [ "$action" = logs ]; then
  log_tail=100
  log_follow=''
  while [ "$#" -gt 0 ]; do
    case "$1" in
      -f|--follow) log_follow=-f; shift;;
      --tail)
        shift
        case "\${1:-}" in ''|*[!0-9]*) fail '--tail requires a non-negative number of lines.';; esac
        log_tail=$1
        shift
        ;;
      *) break;;
    esac
  done
fi
for service do
  case "$service" in ''|[-.]*|*[!A-Za-z0-9._-]*) fail 'Invalid Compose service name.';; esac
done

compose_file="$release/.hai/compose.json"
test -f "$compose_file" && test ! -L "$compose_file" || fail 'Current Compose snapshot is missing or invalid.'
ledger="$root/persistent-backends"
test -f "$ledger" && test ! -L "$ledger" || fail 'Deployment container store identity is missing or invalid.'
# 使用已发布的真实引擎，避免 auto 在宿主新增另一引擎后重新选择。
configure_deployment_runtime "$(sed -n '2s/^RUNTIME //p' "$ledger")" @@DOCKER_MODE@@
header=$(deployment_store_header "$runtime" "$project")
test "$(head -n 5 -- "$ledger")" = "$header" || fail 'Deployment project, user or container store identity changed.'

# 固定 Compose 的工作目录与项目，避免调用目录的 .env 和清理选项影响本次操作。
cd "$release/.hai"
unset COMPOSE_REMOVE_ORPHANS
case "$action" in
  start)
    metadata_work=''
    resolve_backend_state "$root" "$release" "$runtime" "$id" check
    set -- up -d --no-build --pull never --no-recreate "$@"
    ;;
  stop|restart) set -- "$action" "$@";;
  status)
    services=$("$runtime" compose -p "$project" -f "$compose_file" config --services)
    if [ "$#" -eq 0 ]; then set -- $services; fi
    for service do
      printf '%s\n' "$services" | grep -Fxq -- "$service" || fail "Unknown deployed service: $service"
    done
    printf 'SERVICE CONTAINER STATUS\n'
    # 原生查询兼容两种 Compose 标签，并包含已停止的容器。
    for service do
      containers=$(compose_container_ids "$runtime" "$project" "$service" -aq)
      if [ -n "$containers" ]; then
        "$runtime" inspect --format "$service {{.Name}} {{.State.Status}}" $containers
      else
        printf '%s - missing\n' "$service"
      fi
    done
    exit 0
    ;;
  logs) set -- logs --tail "$log_tail" $log_follow "$@";;
  *) fail 'Unknown deployment management command.';;
esac
exec "$runtime" compose -p "$project" -f "$compose_file" "$@"
HAI_MANAGEMENT_RELEASE
  chmod 700 "$release/.hai/manage.sh"
  for management_action in $management_actions; do
    management_staged="$metadata_work/$management_action.sh"
    if [ -f "$management_staged" ]; then
      # 在同一文件系统内原子安装，保护预检之后新出现的文件。
      ln -T -- "$management_staged" "$root/$management_action.sh"
    fi
  done
}
`.replaceAll('\\${', '${').replace(/@@([A-Z_]+)@@/g, (_match, token: keyof typeof values) => values[token])
}
