/**
 * 客户端插槽接线冒烟：不启动 Harness，只执行 ModuleLoader 工厂并调用 apply，
 * 验证只注册官方模型菜单的 options 子槽，在根菜单内嵌滑杆、隐藏官方推理
 * 等级行，并且不覆盖 conversation.input.model。
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const here = path.dirname(fileURLToPath(import.meta.url))
const source = readFileSync(path.resolve(here, '../client.js'), 'utf8')

let loaded
const sandbox = {
  window: {
    __ModuleLoader__: {
      load(registration) {
        loaded = registration
      }
    }
  }
}
vm.runInNewContext(source, sandbox, { filename: 'dsh-reasoning-slider/client.js' })

assert.equal(loaded.id, 'dsh-reasoning-slider')
const fakeReact = {
  createElement(type, props, ...children) {
    if (children.length === 0) return { type, props: { ...props } }
    return { type, props: { ...(props ?? {}), children: children.length === 1 ? children[0] : children } }
  },
  useEffect() {},
  useLayoutEffect() {},
  useRef(value) { return { current: value } },
  useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}] },
  useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot() }
}
const client = loaded.factory((name) => {
  if (name === 'react') return fakeReact
  throw new Error(`unexpected module require: ${name}`)
})

const registrations = []
let injectedServices
let sessionSeen
let snapshot = { current: null, groups: [], status: 'loading', error: null, failures: [] }
const selectCalls = []
let selectFailure
const directory = {
  store: {
    subscribe() { return () => {} },
    getSnapshot() { return snapshot }
  },
  async select(selection) {
    assert.equal(this, directory)
    selectCalls.push(selection)
    return selectFailure ?? { ok: true, value: undefined }
  }
}

const slots = {
  inject(_name, callback) {
    const dispose = callback()
    return typeof dispose === 'function' ? dispose : () => {}
  },
  register(config, component) {
    registrations.push({ config, component })
    return () => {}
  }
}
const boundNamespaces = []
const originalSelect = directory.select
const pluginDisposers = []
const sessionDisposers = []
const binding = { sessionId: 'session-test', ctx: { effect(run) {
  const dispose = run()
  sessionDisposers.push(dispose)
  return dispose
} } }
let sessionSource
const ctx = {
  effect(run) {
    const dispose = run()
    return typeof dispose === 'function' ? dispose : () => {}
  },
  locale: {
    register() { return () => {} },
    bind(namespace) {
      boundNamespaces.push(namespace)
      return (key, values) => values === undefined ? key : `${key}:${JSON.stringify(values)}`
    }
  },
  inject(services, callback) {
    injectedServices = services
    callback({
      slots,
      effect(run) { pluginDisposers.push(run()) },
      uiSession: { provide(source) {
        sessionSource = source
        source.resolve(binding)
        return () => { sessionSource = undefined }
      } },
      modelDirectories: {
        directoryFor(sessionId) {
          sessionSeen = sessionId
          return directory
        }
      }
    })
  }
}

client.apply(ctx)

assert.deepEqual(Array.from(injectedServices), ['slots', 'modelDirectories', 'uiSession'])
assert.equal(registrations.length, 1, '只应注册 conversation.input.model.options 一个扩展')
assert.equal(registrations[0].config.name, 'conversation.input.model.options')
assert.equal(registrations.some(({ config }) => config.name === 'conversation.input.model'), false)
assert.equal(registrations.some(({ config }) => config.name === 'conversation.input.model.pane'), false)
assert.equal('priority' in registrations[0].config, false, '不能抢官方模型座')
assert.equal(registrations[0].config.id, 'reasoning-slider')
assert.equal(registrations[0].config.order, -10, '必须排在 agent-team 之前，紧接模型行显示')
assert.equal(typeof registrations[0].config.inject, 'function')
assert.ok(boundNamespaces.includes('model'), '需要绑定官方 model 本地化命名空间来识别官方的 effort 行')

const face = registrations[0].config.inject('session-test')
assert.equal(sessionSeen, 'session-test')
assert.equal(face.directory, directory.store)
assert.equal(typeof face.select, 'function')
assert.equal(typeof face.tModel, 'function')
assert.equal((await face.select({ provider: 'p', model: 'm', reasoningEffort: 'high' })).ok, true)

const t = (key, values) => values === undefined ? key : `${key}:${JSON.stringify(values)}`
const tModel = (key) => ({ 'menu.effort': '推理等级', 'effort.providerDefault': 'Default' })[key] ?? key
const reasoning = {
  efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }],
  defaultEffort: 'low'
}
snapshot = {
  current: { provider: 'p', model: 'm', reasoningEffort: 'high' },
  groups: [{ id: 'p', name: 'Provider', models: [{ id: 'm', name: 'Model', reasoning }] }],
  status: 'ready',
  error: null,
  failures: []
}

const reportFailures = []
const inlineTree = registrations[0].component({
  locked: false,
  reportFailure: (message) => reportFailures.push(message),
  directory: directory.store,
  select: face.select,
  t,
  tModel
})
assert.equal(inlineTree.type, 'div')
assert.equal(inlineTree.props.className, 'dsh-reasoning-inline')
assert.equal(inlineTree.props.role, 'group')
assert.equal(inlineTree.props['data-reasoning-slider-inline'], '')
assert.equal(inlineTree.props['data-max'], 'true')

const header = inlineTree.props.children.find((child) => child?.props?.role === 'menuitem')
assert.ok(header, '应渲染与官方同文案的推理等级标题按钮')
assert.equal(header.type, 'button')
assert.equal(header.props.className, 'dsh-reasoning-inline__header')
assert.equal(header.props['data-reasoning-slider-inline'], '')
assert.equal(header.props['data-model-menu-pane'], undefined)

const commit = inlineTree.props.children.find((child) => child?.props?.onCommit !== undefined)
assert.ok(commit, '根菜单内应直接渲染带 onCommit 的 EffortSlider')
assert.equal(commit.type.name, 'EffortSlider')
await commit.props.onCommit(0)
assert.equal(JSON.stringify(selectCalls[selectCalls.length - 1]), JSON.stringify({ provider: 'p', model: 'm', reasoningEffort: 'low' }))

const failingInline = registrations[0].component({
  locked: false,
  reportFailure: (message) => reportFailures.push(message),
  directory: directory.store,
  select: async () => ({ ok: false, error: { message: 'boom' } }),
  t,
  tModel
})
const failingCommit = failingInline.props.children.find((child) => child?.props?.onCommit !== undefined)
await failingCommit.props.onCommit(0)
assert.equal(reportFailures.length, 1)
assert.match(reportFailures[0], /boom/)

function renderSelection() {
  const tree = registrations[0].component({ ...face, t, tModel, locked: false, reportFailure: assert.fail })
  const slider = tree.props.children.find((child) => child.type.name === 'EffortSlider')
  const track = slider.type(slider.props)
  assert.equal(tree.props.children[0].props.children[1].props.children, track.props['aria-valuetext'])
  return { ...slider.props, value: track.props['aria-valuetext'] }
}

snapshot.current = { provider: 'p', model: 'm' }
assert.equal(renderSelection().value, 'Low', '模型声明的默认档直接选中')
assert.equal(renderSelection().efforts.length, 2)
snapshot.groups[0].models.push({ id: 'other', reasoning: { efforts: reasoning.efforts } })
const switchCount = selectCalls.length
const target = Object.freeze({ provider: 'p', model: 'other' })
selectFailure = { ok: false, error: { code: 'session/writer-held', message: 'busy' } }
assert.equal(await directory.select(target), selectFailure, '失败结果交还官方入口，不重试')
assert.equal(selectCalls.length, switchCount + 1)
assert.equal(snapshot.current.model, 'm')
selectFailure = undefined
await directory.select(target)
assert.equal(selectCalls.length, switchCount + 2, '切换模型和推理等级只提交一次')
assert.deepEqual({ ...selectCalls.at(-1) }, { ...target, reasoningEffort: 'high' })
snapshot.current = selectCalls.at(-1)
assert.equal(renderSelection().value, 'High')
await directory.select({ provider: 'p', model: 'm', reasoningEffort: 'low' })
assert.equal(selectCalls.at(-1).reasoningEffort, 'high', '/model 自带的模型默认值也应被替换')
await directory.select({ provider: 'p', model: 'other', reasoningEffort: 'low' })
assert.equal(selectCalls.at(-1).reasoningEffort, 'low', '同一模型的手动调档不受影响')
snapshot.groups.push({ id: 'q', models: [
  { id: 'other', reasoning }, { id: 'limited', reasoning: { efforts: [{ id: 'low' }] } }, { id: 'plain' }
] })
await directory.select({ provider: 'q', model: 'other' })
assert.equal(selectCalls.at(-1).reasoningEffort, 'high', '跨提供方同名模型仍是切换')
for (const model of ['limited', 'plain', 'missing']) {
  const request = { provider: 'q', model }
  await directory.select(request)
  assert.equal(selectCalls.at(-1), request, '未提供 high 时保留原请求')
}
// 恢复历史会话或手动选回默认档时，不得靠渲染再次改成 High。
snapshot.current = { provider: 'p', model: 'other' }
const automatic = renderSelection()
assert.equal(automatic.value, 'Default', '切换模型后不能猜测中间档')
assert.equal(automatic.index, 0)
const count = selectCalls.length
await automatic.onCommit(0)
assert.equal(selectCalls.length, count, '当前已是 Default 时不提交')
await automatic.onCommit(1)
assert.deepEqual({ ...selectCalls.at(-1) }, { provider: 'p', model: 'other', reasoningEffort: 'low' })
snapshot.current.reasoningEffort = 'high'
const high = renderSelection()
assert.equal(high.index, 2)
assert.equal(high.value, 'High')
await high.onCommit(0)
assert.deepEqual({ ...selectCalls.at(-1) }, { provider: 'p', model: 'other' }, '恢复默认时省略推理等级')

/* ── 隐藏官方推理等级行的定位 helper ─────────────────────────────────────── */

const { findOfficialEffortRow } = client.__testing
function fakeRow(text, attributes = []) {
  return {
    hasAttribute(name) { return attributes.includes(name) },
    firstElementChild: { textContent: `  ${text}  ` }
  }
}
const officialRow = fakeRow('推理等级')
const inlineHeader = fakeRow('推理等级', ['data-reasoning-slider-inline'])
const pluginPane = fakeRow('推理等级', ['data-model-menu-pane'])
const otherRow = fakeRow('模型')
let queriedSelector
const menu = {
  querySelectorAll(selector) {
    queriedSelector = selector
    return [otherRow, inlineHeader, pluginPane, officialRow]
  }
}
assert.equal(findOfficialEffortRow(menu, '推理等级'), officialRow)
assert.equal(queriedSelector, ':scope > button[role="menuitem"]')
assert.equal(findOfficialEffortRow(menu, 'Effort'), null, '未命中时不能误伤其他菜单行')

snapshot = { current: null, groups: [], status: 'ready', error: null, failures: [] }
assert.equal(registrations[0].component({
  locked: false,
  reportFailure() {},
  directory: directory.store,
  select: face.select,
  t,
  tModel
}), null)
snapshot = {
  current: { provider: 'p', model: 'm' },
  groups: [{ id: 'p', name: 'Provider', models: [{ id: 'm', name: 'Model', reasoning: { efforts: [{ id: 'low', name: 'Low' }] } }] }],
  status: 'ready',
  error: null,
  failures: []
}
assert.equal(registrations[0].component({
  locked: false,
  reportFailure() {},
  directory: directory.store,
  select: face.select,
  t,
  tModel
}), null, '只有一档时留给官方的推理等级入口')

sessionSource.resolve(binding)
assert.equal(sessionDisposers.length, 1, '同一会话不重复包装')
sessionDisposers.pop()()
assert.equal(directory.select, originalSelect, '会话释放时还原选择方法')
sessionSource.resolve(binding)
assert.notEqual(directory.select, originalSelect)
for (const dispose of pluginDisposers) await dispose()
assert.equal(directory.select, originalSelect, '插件卸载时还原选择方法')
console.log('客户端测试通过：切换模型优先 High，保留手动调档、恢复默认、失败反馈和卸载清理')
