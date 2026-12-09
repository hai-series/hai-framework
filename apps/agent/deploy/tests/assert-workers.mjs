import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'

async function main(directory) {
  const { turns } = JSON.parse(await readFile(join(directory, 'workbench-receipts.json'), 'utf8'))
  const rows = JSON.parse(await readFile(join(directory, 'runner-rows.json'), 'utf8'))
  const owners = turns.map((turn) => {
    const row = rows.find(item => item.id === turn.receipt)
    assert.equal(row?.kind, 'hai.acp.control.v1')
    assert.equal(row.state, 'succeeded')
    const parent = rows.find(item => item.id === row.parent)
    assert.equal(parent?.owner, row.owner)
    assert.ok(['succeeded', 'cancelled'].includes(parent.state))
    return { task: turn.id, receipt: turn.receipt, node: row.owner }
  })
  assert.deepEqual(owners.map(turn => turn.node).sort(), ['worker-c', 'worker-d'])
  const logs = await readFile(join(directory, 'model-fixture.log'), 'utf8')
  for (const turn of [1, 2]) {
    // 完成标记和进程退出可能来自同一命令的两次终端读取。
    assert.match(logs, new RegExp(`turn=${turn} phase=[12] .*HAI_COMPOSE_APPLICATION_VERIFIED`, 'u'))
    assert.match(logs, new RegExp(`turn=${turn} phase=2 `, 'u'))
  }
  process.stdout.write(`${JSON.stringify(owners, null, 2)}\n`)
}

void main(process.argv[2]).catch((error) => {
  process.stderr.write(`${error.stack}\n`)
  process.exitCode = 1
})
