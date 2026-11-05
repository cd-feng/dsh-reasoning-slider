/**
 * dsh-reasoning-slider Host 端到端测试
 * ----------------------------------------------------------------------------
 * 用假的 settings 服务跑通 apply() 的真实调用路径：
 *   describe() -> buildReasoningOps() -> mutate(ns, ops, revision)
 * 并验证启动重试与 `settings/document-updated` 事件触发。
 *
 *   node test/host.mjs
 */

import assert from 'node:assert/strict'

import { apply } from '../index.js'

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function setAtPath(target, path, value) {
  let node = target
  for (const key of path.slice(0, -1)) {
    if (typeof node[key] !== 'object' || node[key] === null) node[key] = {}
    node = node[key]
  }
  node[path[path.length - 1]] = value
}

/**
 * Fake Settings service: keeps one llm-pi-ai descriptor, applies mutate ops to
 * its value, and records every call.
 */
function createFakeSettings(initial, { ready = true } = {}) {
  const state = {
    ready,
    revision: 3,
    descriptors: ready ? [{ ns: 'llm-pi-ai', value: clone(initial), revision: 3 }] : [],
    writes: [],
  }
  return {
    state,
    describe() {
      return clone(state.descriptors)
    },
    async mutate(ns, ops, revision) {
      if (!state.ready) throw new Error('not ready')
      assert.equal(ns, 'llm-pi-ai')
      assert.equal(revision, state.revision)
      const descriptor = state.descriptors.find((row) => row.ns === 'llm-pi-ai')
      for (const op of ops) {
        assert.equal(op.op, 'set')
        setAtPath(descriptor.value, op.path, clone(op.value))
      }
      state.revision += 1
      state.writes.push({ ops, revision })
    },
  }
}

function createFakeContext(settings) {
  const listeners = new Map()
  const warnings = []
  return {
    settings,
    warnings,
    listeners,
    logger: {
      info() {},
      warn(message) {
        warnings.push(String(message))
      },
    },
    on(name, listener) {
      listeners.set(name, listener)
      return () => listeners.delete(name)
    },
  }
}

const PROVIDERS = {
  providers: {
    meapi: {
      api: 'openai-completions',
      models: [{ id: 'gpt-x' }],
    },
  },
}

const passed = []
function record(label) {
  passed.push(label)
  console.log(`  ok  ${label}`)
}

/* 1. 启动同步：读取表单、按 revision 写回，且只写一次。 */
{
  const settings = createFakeSettings(PROVIDERS)
  const ctx = createFakeContext(settings)
  apply(ctx, {})
  await sleep(30)

  assert.equal(settings.state.writes.length, 1, '首次同步应写入一次')
  const ops = settings.state.writes[0].ops
  assert.equal(ops.length, 1)
  assert.deepEqual(ops[0].path, ['providers', 'meapi', 'models'])
  assert.deepEqual(ops[0].value[0].reasoningEfforts, {
    low: 'low',
    medium: 'medium',
    high: 'high',
    xhigh: 'xhigh',
    max: 'max',
  })
  assert.equal(settings.state.writes[0].revision, 3, 'mutate 必须带上表单 revision')
  assert.ok(ctx.listeners.has('settings/document-updated'), '必须监听 settings/document-updated')
  record('apply() 经 describe/mutate 补齐一次，并监听 settings/document-updated')
}

/* 2. 其他 namespace 的 settings 变更不触发重写。 */
{
  const settings = createFakeSettings(PROVIDERS)
  const ctx = createFakeContext(settings)
  apply(ctx, {})
  await sleep(30)
  settings.state.writes.length = 0

  ctx.listeners.get('settings/document-updated')('ui-theme', 1)
  await sleep(30)
  assert.equal(settings.state.writes.length, 0, '其他 namespace 不应触发写回')

  ctx.listeners.get('settings/document-updated')('llm-pi-ai', 4)
  await sleep(30)
  assert.equal(settings.state.writes.length, 0, 'llm-pi-ai 的变更已无缺失项时不应重复写回')
  record('settings/document-updated 只跟随 llm-pi-ai，且增量不重复写')
}

/* 3. settings 尚未可配置时继续重试，就绪后补上。 */
{
  const settings = createFakeSettings(PROVIDERS, { ready: false })
  const ctx = createFakeContext(settings)
  apply(ctx, {})
  await sleep(160)
  assert.equal(settings.state.writes.length, 0, '未就绪时不应写入')

  settings.state.ready = true
  settings.state.descriptors = [{ ns: 'llm-pi-ai', value: clone(PROVIDERS), revision: settings.state.revision }]
  await sleep(120)
  assert.equal(settings.state.writes.length, 1, '就绪后应重试成功')
  record('settings 未就绪时重试，就绪后补齐')
}

/* 4. 冲突（服务拒绝）只告警，不抛到调用方。 */
{
  const settings = createFakeSettings(PROVIDERS)
  settings.mutate = async () => {
    throw new Error('settings/conflict')
  }
  const ctx = createFakeContext(settings)
  apply(ctx, {})
  await sleep(30)
  assert.ok(ctx.warnings.length > 0, '失败必须走 logger.warn')
  record('写入冲突只告警，不抛异常')
}

console.log(`\n${passed.length} 项 Host 断言通过`)
