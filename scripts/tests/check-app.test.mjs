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
