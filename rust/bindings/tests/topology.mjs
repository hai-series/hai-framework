/** 单个临时容器内运行三主节点及独立 Sentinel，所有 Redis 连接只使用本次生成的密码。 */
import { execFileSync } from 'node:child_process'
import { randomBytes, randomInt } from 'node:crypto'
import process from 'node:process'
import { GenericContainer, Wait } from 'testcontainers'

async function main() {
  // 客户端和集群总线在各自网络看到相同的回环地址及端口。
  const base = randomInt(18000, 24500)
  const ports = Array.from({ length: 5 }, (_, i) => base + i)
  const password = randomBytes(24).toString('hex')
  const script = `set -eu
for port in $P0 $P1 $P2; do
  mkdir -p /tmp/$port
  redis-server --bind 0.0.0.0 --port "$port" --dir "/tmp/$port" --cluster-enabled yes --cluster-announce-ip 127.0.0.1 --cluster-node-timeout 2000 --requirepass "$REDISCLI_AUTH" --daemonize yes
done
redis-server --port "$P3" --bind 0.0.0.0 --requirepass "$REDISCLI_AUTH" --daemonize yes
cat >/tmp/sentinel.conf <<CFG
port $P4
bind 0.0.0.0
requirepass $REDISCLI_AUTH
sentinel monitor pilot 127.0.0.1 $P3 1
sentinel auth-pass pilot $REDISCLI_AUTH
CFG
redis-cli --cluster create "127.0.0.1:$P0" "127.0.0.1:$P1" "127.0.0.1:$P2" --cluster-yes >/dev/null
until redis-cli -p "$P0" cluster info | grep -q 'cluster_state:ok'; do sleep 0.2; done
exec redis-server /tmp/sentinel.conf --sentinel`
  const container = await new GenericContainer('docker.io/library/redis:7.4.11-alpine')
    .withExposedPorts(...ports.map(port => ({ host: port, container: port })))
    .withEnvironment({
      REDISCLI_AUTH: password,
      ...Object.fromEntries(ports.map((v, i) => [
        `P${i}`,
        String(v),
      ])),
    })
    .withCommand(['sh', '-c', script])
    .withWaitStrategy(Wait.forLogMessage(/\+monitor master pilot/))
    .start()
  try {
    execFileSync('cargo', [
      'test',
      '--locked',
      '--manifest-path',
      'rust/Cargo.toml',
      '-p',
      'hai-cache',
      '--all-features',
      '--test',
      'topology',
      '--',
      '--ignored',
    ], {
      env: {
        ...process.env,
        HAI_TEST_DB_PASSWORD: password,
        HAI_TEST_REDIS_BASE: String(base),
      },
      stdio: 'inherit',
    })
  }
  finally {
    await container.stop()
  }
}
void main()
