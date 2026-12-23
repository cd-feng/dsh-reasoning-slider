/**
 * 客户端插槽接线冒烟：不启动 Harness，只执行 ModuleLoader 工厂并调用 apply，
 * 验证只注册官方模型菜单的 options / pane 扩展，不去覆盖 conversation.input.model。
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
    return { type, props: { ...(props ?? {}), children: children.length <= 1 ? children[0] : children } }
  },
  useEffect() {},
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
const directory = {
  store: {
    subscribe() { return () => {} },
    getSnapshot() { return snapshot }
  },
  select: async (selection) => {
    selectCalls.push(selection)
    return { ok: true, value: undefined }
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
const ctx = {
  effect(run) {
    const dispose = run()
    return typeof dispose === 'function' ? dispose : () => {}
  },
  locale: {
    register() { return () => {} },
    bind() {
      return (key, values) => values === undefined ? key : `${key}:${JSON.stringify(values)}`
    }
  },
  inject(services, callback) {
    injectedServices = services
    callback({
      slots,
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

assert.deepEqual(Array.from(injectedServices), ['slots', 'modelDirectories'])
assert.equal(registrations.length, 2, '只应注册 options 与 pane 两个扩展')
const option = registrations.find(({ config }) => config.name === 'conversation.input.model.options')
const pane = registrations.find(({ config }) => config.name === 'conversation.input.model.pane')
assert.ok(option, '缺少 conversation.input.model.options 入口')
assert.ok(pane, '缺少 conversation.input.model.pane 面板')
assert.equal(registrations.some(({ config }) => config.name === 'conversation.input.model'), false)
assert.equal('priority' in option.config, false, '不能抢官方模型座')
assert.equal(option.config.id, 'reasoning-slider')
assert.equal(option.config.order, 20)
assert.equal(pane.config.key, 'reasoning-slider')
assert.equal(typeof option.config.inject, 'function')
assert.equal(typeof pane.config.inject, 'function')

const face = option.config.inject('session-test')
assert.equal(sessionSeen, 'session-test')
assert.equal(face.directory, directory.store)
assert.equal(typeof face.select, 'function')
assert.equal((await face.select({ provider: 'p', model: 'm', reasoningEffort: 'high' })).ok, true)

const t = (key, values) => values === undefined ? key : `${key}:${JSON.stringify(values)}`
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

const opened = []
const optionTree = option.component({ locked: false, openPane: (pane) => opened.push(pane), directory: directory.store, t })
assert.equal(optionTree.type, 'button')
assert.equal(optionTree.props.role, 'menuitem')
assert.equal(optionTree.props['data-model-menu-pane'], 'reasoning-slider')
optionTree.props.onClick()
assert.equal(JSON.stringify(opened), JSON.stringify([{ key: 'reasoning-slider', title: 'sliderTitle' }]))

const paneTree = pane.component({ locked: false, reportFailure() {}, directory: directory.store, select: face.select, t })
const commit = paneTree.props.children.find((child) => child?.props?.onCommit !== undefined)
assert.ok(commit, '滑轨面板里应渲染带 onCommit 的 EffortSlider')
await commit.props.onCommit(0)
assert.equal(JSON.stringify(selectCalls[selectCalls.length - 1]), JSON.stringify({ provider: 'p', model: 'm', reasoningEffort: 'low' }))

const failures = []
const failingPane = pane.component({
  locked: false,
  reportFailure: (message) => failures.push(message),
  directory: directory.store,
  select: async () => ({ ok: false, error: { message: 'boom' } }),
  t
})
const failingCommit = failingPane.props.children.find((child) => child?.props?.onCommit !== undefined)
await failingCommit.props.onCommit(0)
assert.equal(failures.length, 1)
assert.match(failures[0], /boom/)

snapshot = { current: null, groups: [], status: 'ready', error: null, failures: [] }
assert.equal(option.component({ locked: false, openPane() {}, directory: directory.store, t }), null)

console.log('客户端插槽接线断言通过：options / pane 已注册，官方模型座未被覆盖，提交成功与失败路径均可用')
