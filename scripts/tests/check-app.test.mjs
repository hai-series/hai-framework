import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { checkApp } from '../../packages/cli/templates/shared/check-app.mjs'

let root
function put(file, value) {
  const name = join(root, file)
  mkdirSync(join(name, '..'), { recursive: true })
  writeFileSync(name, value)
}
function resources(value) {
  for (const locale of ['zh-CN', 'en-US', 'ja-JP'])
    put(`messages/${locale}.json`, JSON.stringify(value))
}
function rules(base) {
  return checkApp(root, base).map(item => item.code)
}
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'hai-check-app-'))
  put('package.json', '{}')
  resources({ save: 'Save {user}' })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

it('同删三语键、空文案和插值丢失都会失败，代码示例字符串不触发', () => {
  put('src/page.svelte', `<script lang="ts">import * as m from '#lib/paraglide/messages.js'
const demo = "<table><Pagination />"</script><Button>{m.save({user:'a'})}</Button>`)
  expect(rules()).toEqual([])
  put('messages/ja-JP.json', '{"save":"保存"}')
  expect(rules()).toContain('I18N003')
  resources({})
  expect(rules()).toContain('I18N004')
  resources({ save: '' })
  expect(rules()).toContain('I18N003')
})

it.each([
  ['<Button>保存</Button>', 'I18N001'],
  ['<Input placeholder="Enter name"/>', 'I18N001'],
  ['<script>const labels = {"zh-CN":"保存","en-US":"Save"}</script>', 'I18N002'],
  ['<script>import { removed as text } from "./paraglide/messages.js"</script>', 'I18N004'],
  ['<script>ui.toast.add({ message, position })</script>', 'UI002'],
  ['<Button>{"保存"}</Button>', 'I18N001'],
  ['<script>core.err(code, "保存失败")</script>', 'I18N001'],
  ['<script>import { desktopM as label } from "./messages.svelte"</script><span>{label("missing")}</span>', 'I18N004'],
  ['<script>ui.toast.add({message:m.save(),position:custom})</script>', 'UI002'],
  ['<script>ui.toast.error("Request failed")</script>', 'I18N001'],
  ['<script>const t = {"zh-CN": {ok:"好"},"en-US":{ok:"ok"}}</script>', 'I18N002'],
  ['<script>ui.toast.add({message:m.save(),position:"top-left"})</script>', 'UI001'],
  ['<FilterBar/><DataTable/><Pagination/>', 'CRUD001'],
  ['<table/><button onclick={nextPage}>›</button>', 'CRUD001'],
  ['<CrudPage/><Pagination/>', 'CRUD002'],
  ['<CrudPage/><Drawer><form/></Drawer>', 'CRUD003'],
])('定位真实标签或调用 %s', (code, rule) => {
  put('src/page.svelte', code)
  expect(rules()).toContain(rule)
})

it('仅相邻且有依据的复用例外生效，不能豁免错误或另一张表', () => {
  put('src/page.svelte', `<!-- hai-allow CRUD001 -- CrudPage 不支持独立分页的嵌套子表 -->
<DataTable/><Pagination/>
<table/>
<!-- hai-allow I18N001 -- 不应允许绕过文案检查 -->
<Button>保存</Button>`)
  expect(checkApp(root).map(x => x.level)).toEqual(['ALLOWED', 'REVIEW', 'ERROR'])
})

it('客户端不加载服务器代码，跨业务不能导入 repository，服务禁止依赖组件', () => {
  put('src/lib/server/modules/a/service.ts', 'import { find } from \'../b/b-repository.js\'')
  put('src/lib/services/x.ts', 'import Form from \'./Form.svelte\'')
  put('src/views/X.svelte', '<script>import data from \'#lib/server/db.js\'</script>')
  expect(rules().filter(c => c.startsWith('ARCH'))).toHaveLength(3)
})

it('契约的导入、转出和字面量懒加载遵守同一依赖方向', () => {
  const file = 'packages/demo-contract/src/index.ts'
  put(file, `import { run } from 'demo-serv'
export * from 'demo-serv'
export { store } from 'demo-shared/state'
const load = () => import('demo-serv')
const preview = () => import(\`demo-shared\`)
type Internal = import('demo-serv').Internal
export { run }
export * from '@h-ai/api-contract'
const plugin = () => import(name)`)
  expect(checkApp(root).map(item => [item.code, item.line])).toEqual(
    [1, 2, 3, 4, 5, 6].map(line => ['ARCH001', line]),
  )
})

it('页面和服务不能通过字面量懒加载或转出绕过分层', () => {
  put('src/lib/services/order.ts', 'export { default as Form } from "./Form.svelte"')
  put('src/views/X.svelte', '<script>const load = () => import("#lib/server/orders.js")</script>')
  put('src/views/Y.svelte', '<button onclick={() => import("#lib/server/orders.js")}></button>')
  put('src/lib/server/modules/a/service.ts', 'export * from "../b/b-repository.js"')
  expect(checkApp(root).filter(item => item.code === 'ARCH001').map(item => item.file)).toEqual([
    'src/lib/server/modules/a/service.ts',
    'src/lib/services/order.ts',
    'src/views/X.svelte',
    'src/views/Y.svelte',
  ])
})

it('按本包 JSON 绑定的 getter 校验静态键，区分同名参数、动态键和其他字典', () => {
  put('src/messages.ts', `import { core as hai } from '@h-ai/core'
import zhCN from '../messages/zh-CN.json'
import enUS from '../messages/en-US.json'
import jaJP from '../messages/ja-JP.json'
const message = hai.i18n.createMessageGetter({ 'zh-CN': zhCN, 'en-US': enUS, 'ja-JP': jaJP })
const other = hai.i18n.createMessageGetter(externalMessages)
message('save')
message('missing')
message(dynamicKey)
other('external')
function send(message) { message('custom') }`)
  expect(checkApp(root)).toEqual([
    expect.objectContaining({
      line: 8,
      level: 'ERROR',
      code: 'I18N004',
      message: expect.stringContaining('missing'),
    }),
  ])
  resources({})
  expect(checkApp(root).map(item => item.line)).toEqual([7, 8])
})

it('同包其他文件使用导出的 getter 别名时，按调用位置报告缺键', () => {
  put('src/common/text.ts', `import { core } from '@h-ai/core'
import zhCN from '../../messages/zh-CN.json'
import enUS from '../../messages/en-US.json'
import jaJP from '../../messages/ja-JP.json'
const dictionaries = { 'zh-CN': zhCN, 'en-US': enUS, 'ja-JP': jaJP }
export const translate = core.i18n.createMessageGetter(dictionaries)`)
  put('src/service.ts', `import { translate as text } from './common/text.js'
text('save')
text('missing')`)
  expect(checkApp(root)).toEqual([
    expect.objectContaining({ file: 'src/service.ts', line: 3, code: 'I18N004' }),
  ])
})

it('本地数组切片不误报，未分页查询再切片需复核', () => {
  put('src/server/orders.ts', 'const rows = await repo.findAll(); return rows.slice(offset,offset+pageSize)')
  expect(rules()).toContain('DATA001')
  put('src/server/orders.ts', 'return options.slice(0,3)')
  expect(rules()).toEqual([])
})

it('增量检查包含未跟踪文件、资源删除及未修改调用者，无效基线报错', () => {
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' })
  git('init', '-q')
  put('src/a.ts', 'import * as m from \'./paraglide/messages.js\'; m.save()')
  git('add', '.')
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=.git/empty', 'commit', '-qm', 'base')
  expect(rules('HEAD')).toEqual([])
  resources({})
  put('src/b.svelte', '<Button>保存</Button>')
  expect(rules('HEAD')).toEqual(expect.arrayContaining(['I18N001', 'I18N004']))
  expect(() => rules('missing-ref')).toThrow()
})
