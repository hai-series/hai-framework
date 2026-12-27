/** 三个真实 Qdrant 进程。演练通过管理接口准备副本，业务数据由 vecdb 读写。 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { core } from '@h-ai/core'
import { vecdb } from '@h-ai/vecdb'
import { eventually, json, network, route, value } from './cluster-fixture.mjs'

const name = 'ha_vectors'
const endpoint = node => `${node.url}/collections/${name}`
const cluster = async node => (await json(`${node.url}/cluster`)).result
function body(data) {
  return {
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  }
}

async function waitForLeader(nodes, previous) {
  let index
  await eventually(async () => {
    const states = await Promise.all(nodes.map(cluster)).catch(() => [])
    const leader = states[0]?.raft_info?.leader
    index = states.findIndex(state => state.peer_id === leader)
    return index >= 0 && leader !== previous && states.every(state =>
      state.raft_info.leader === leader && Object.keys(state.peers).length === 3)
  }, 'Qdrant leader')
  return nodes[index]
}

async function waitForReplicas(nodes, count) {
  await eventually(async () => {
    const states = await Promise.all(nodes.map(node => json(`${endpoint(node)}/cluster`))).catch(() => [])
    return states.length === nodes.length && states.every(({ result }) =>
      result.local_shards.length === 1 && result.local_shards[0].state === 'Active'
      && result.local_shards[0].points_count === count && result.shard_transfers.length === 0)
  }, 'active local shards with matching point counts', 90000)
}

test('向量集群选出新主后仍可检索与写入，重启节点补齐故障窗口内的数据', { timeout: 220000 }, async (t) => {
  core.init({
    logging: { level: 'fatal' },
  })
  const create = await network(t)
  const nodes = []
  for (let i = 1; i <= 3; i++) {
    const alias = `vec${i}`
    const node = await create(alias, 'qdrant/qdrant:v1.20.0', {
      port: 6333,
      env: { QDRANT__CLUSTER__ENABLED: 'true', QDRANT__TELEMETRY_DISABLED: 'true' },
      command: [
        './qdrant',
        '--uri',
        `http://${alias}:6335`,
        ...(i > 1
          ? ['--bootstrap', 'http://vec1:6335']
          : []),
      ],
    })
    nodes.push(node)
    await eventually(async () => (await cluster(node).catch(() => null))?.status === 'enabled', alias)
  }
  const leader = await waitForLeader(nodes)
  const oldId = (await cluster(leader)).peer_id
  const entry = await route(t, leader)
  const created = await json(endpoint(leader), {
    method: 'PUT',
    ...body({
      vectors: { size: 2, distance: 'Cosine' },
      shard_number: 1,
      replication_factor: 3,
      write_consistency_factor: 2,
    }),
  })
  assert.equal(created.result, true)
  await waitForReplicas(nodes, 0)
  const write = async (id, vector) => value(await vecdb.vector.upsert(name, [
    { id, vector },
  ]))
  const read = async vector => value(await vecdb.vector.search(name, vector, { topK: 2 })).map(point => point.id)
  try {
    value(await vecdb.init({ type: 'qdrant', url: entry.url }))
    await write('confirmed', [1, 0])
    await waitForReplicas(nodes, 1)
    const start = Date.now()
    await leader.crash()
    const survivors = nodes.filter(node => node !== leader)
    const replacement = await waitForLeader(survivors, oldId)
    const elected = Date.now()
    entry.reset(replacement)
    assert.deepEqual(await read([1, 0]), ['confirmed'])
    await write('during', [0, 1])
    await waitForReplicas(survivors, 2)
    assert.deepEqual(await read([0, 1]), ['during', 'confirmed'])
    t.diagnostic(`选主 ${elected - start} ms，故障至新主读写核对 ${Date.now() - start} ms`)
    const restore = Date.now()
    await leader.start()
    await waitForReplicas(nodes, 2)
    for (const node of nodes) {
      value(await vecdb.close())
      value(await vecdb.init({ type: 'qdrant', url: node.url }))
      assert.deepEqual(await read([0, 1]), ['during', 'confirmed'])
      const scan = await json(`${endpoint(node)}/points/scroll?consistency=all`, {
        method: 'POST',
        ...body({ with_payload: true, limit: 3 }),
      })
      assert.deepEqual(scan.result.points.map(point => point.payload._id).sort(), ['confirmed', 'during'])
    }
    t.diagnostic(`旧节点重启至全副本一致 ${Date.now() - restore} ms`)
  }
  finally {
    await vecdb.close()
  }
})
