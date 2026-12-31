import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { parse } from 'yaml'

function topology(role: 'worker' | 'node') {
  const config: {
    services: Record<string, {
      privileged?: boolean
      container_name?: string
      ports?: string[]
      environment: Record<string, string>
      volumes?: Array<string | { target: string, read_only: boolean }>
      cpus?: number
      mem_limit?: string
      pids_limit?: number
    }>
  } = parse(readFileSync(new URL(`../../../examples/deployment/ha/compose.${role}.yaml`, import.meta.url), 'utf8'))
  return config.services
}

it('多机应用节点不携带本地后端、特权、固定容器名或执行槽位', () => {
  const services = topology('node')
  expect(Object.keys(services)).toEqual(['app'])
  const app = services.app!
  expect(app.privileged).toBeFalsy()
  expect(app.container_name).toBeUndefined()
  expect(app.environment.HAI_RUNNER_EXECUTOR).toBe('false')
  expect(app.environment.HAI_RUNNER_NODEID).toContain('HAI_INSTANCE_ID:?')
  expect(app.ports?.[0]).toContain('HAI_PRIVATE_IP:?')
})

it('专用执行虚拟机只含一个受限 Worker，任务镜像只读，禁止挂载宿主套接字', () => {
  const services = topology('worker')
  expect(Object.keys(services)).toEqual(['worker'])
  const worker = services.worker!
  expect(worker.ports).toBeUndefined()
  expect(worker.environment.HAI_RUNNER_NODEID).toContain('HAI_WORKER_VM_ID:?')
  expect(worker.environment.HAI_RUNNER_MAXRUNNING).toBe('1')
  expect(worker.cpus).toBeGreaterThan(0)
  expect(worker.mem_limit).toBeDefined()
  expect(worker.pids_limit).toBeGreaterThan(0)
  expect(JSON.stringify(worker.volumes)).not.toContain('.sock')
  expect(worker.volumes).toContainEqual(expect.objectContaining({ target: '/opt/hai-agent/codex.tar', read_only: true }))
})
