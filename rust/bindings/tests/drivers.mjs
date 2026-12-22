/** 为原生驱动测试创建临时数据库，命令行和断言不输出连接凭据。 */
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import process from 'node:process'
import { GenericContainer, Wait } from 'testcontainers'

async function main() {
  const password = randomBytes(24).toString('hex')
  const databases = [
    [
      'HAI_TEST_REDIS',
      6379,
      new GenericContainer('docker.io/library/redis:7.4.11-alpine').withCommand(['redis-server', '--requirepass', password]).withWaitStrategy(Wait.forLogMessage(/Ready to accept connections/)),
    ],
    [
      'HAI_TEST_PG',
      5432,
      new GenericContainer('docker.io/library/postgres:16.15-alpine')
        .withEnvironment({ POSTGRES_USER: 'pilot', POSTGRES_PASSWORD: password, POSTGRES_DB: 'pilot' })
        .withWaitStrategy(Wait.forLogMessage('database system is ready to accept connections', 2)),
    ],
    [
      'HAI_TEST_MYSQL',
      3306,
      new GenericContainer('docker.io/library/mysql:8.4.11')
        .withEnvironment({
          MYSQL_USER: 'pilot',
          MYSQL_PASSWORD: password,
          MYSQL_ROOT_PASSWORD: randomBytes(24).toString('hex'),
          MYSQL_DATABASE: 'pilot',
        })
        .withWaitStrategy(Wait.forLogMessage(/ready for connections\..*port: 3306/)),
    ],
  ]
  const containers = []
  const env = { ...process.env, HAI_TEST_DB_PASSWORD: password }
  try {
    for (const [name, port, image] of databases) {
      const db = await image.withExposedPorts(port).start()
      containers.push(db)
      env[name] = String(db.getMappedPort(port))
    }
    execFileSync('cargo', [
      'test',
      '--locked',
      '--manifest-path',
      'rust/Cargo.toml',
      '-p',
      'hai-reldb',
      '-p',
      'hai-cache',
      '--all-features',
      '--test',
      'remote',
      '--',
      '--ignored',
    ], { env, stdio: 'inherit' })
  }
  finally {
    await Promise.all(containers.map(db => db.stop()))
  }
}
void main()
