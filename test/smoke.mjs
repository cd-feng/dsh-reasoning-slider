/**
 * dsh-reasoning-slider 冒烟测试
 * ----------------------------------------------------------------------------
 * 不启动 Harness、不接触真实 profile：只验证纯逻辑与包结构。
 *
 *   node test/smoke.mjs
 */

import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildReasoningOps, pickSettingsForm } from '../reasoning-ops.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const pkgRoot = path.resolve(here, '..')

let passed = 0
function test(label, fn) {
  try {
    fn()
    passed += 1
    console.log(`  ok  ${label}`)
  } catch (error) {
    console.error(`  FAIL  ${label}`)
    console.error(error)
    process.exitCode = 1
  }
}

/* ── 1. reasoning-ops：增量语义 ─────────────────────────────────────────── */

test('没有 providers 时返回空操作', () => {
  assert.deepEqual(buildReasoningOps({}), [])
  assert.deepEqual(buildReasoningOps({ providers: null }), [])
})

test('缺少 reasoningEfforts 的模型按协议默认值补齐', () => {
  const ops = buildReasoningOps({
    providers: {
      meapi: {
        api: 'openai-completions',
        models: [{ id: 'gpt-x' }],
      },
    },
  })
  assert.equal(ops.length, 1)
  assert.deepEqual(ops[0].path, ['providers', 'meapi', 'models'])
  assert.deepEqual(ops[0].value[0].reasoningEfforts, {
    low: 'low',
    medium: 'medium',
    high: 'high',
    xhigh: 'xhigh',
    max: 'max',
  })
})

test('已有 reasoningEfforts 永不被覆盖（包括 false）', () => {
  const ops = buildReasoningOps({
    providers: {
      meapi: {
        api: 'openai-completions',
        models: [
          { id: 'a', reasoningEfforts: { low: 'low' } },
          { id: 'b', reasoningEfforts: false },
        ],
      },
    },
  })
  assert.deepEqual(ops, [])
})

test('provider 级 reasoning 默认值只在缺失时补', () => {
  const config = { defaults: { reasoning: 'medium' } }
  const missing = buildReasoningOps({
    providers: { meapi: { api: 'openai-completions', models: [] } },
  }, config)
  assert.deepEqual(missing, [
    { op: 'set', path: ['providers', 'meapi', 'reasoning'], value: 'medium' },
  ])

  const present = buildReasoningOps({
    providers: { meapi: { api: 'openai-completions', reasoning: 'high', models: [] } },
  }, config)
  assert.deepEqual(present, [])
})

test('模型级 disabled 显式写 false', () => {
  const ops = buildReasoningOps({
    providers: {
      meapi: {
        api: 'openai-completions',
        models: [{ id: 'plain' }],
      },
    },
  }, { providers: { meapi: { models: { plain: { disabled: true } } } } })
  assert.equal(ops.length, 1)
  assert.equal(ops[0].value[0].reasoningEfforts, false)
})

test('provider disabled 时完全不碰', () => {
  const ops = buildReasoningOps({
    providers: { meapi: { api: 'openai-completions', models: [{ id: 'x' }] } },
  }, { providers: { meapi: { disabled: true } } })
  assert.deepEqual(ops, [])
})

test('modelOverrides 也按增量补齐', () => {
  const ops = buildReasoningOps({
    providers: {
      meapi: {
        api: 'openai-completions',
        modelOverrides: { 'gpt-x': {} },
      },
    },
  })
  assert.equal(ops.length, 1)
  assert.deepEqual(ops[0].path, [
    'providers', 'meapi', 'modelOverrides', 'gpt-x', 'reasoningEfforts',
  ])
})

test('auto:false 只处理显式列出的 provider', () => {
  const current = {
    providers: {
      listed: { api: 'openai-completions', models: [{ id: 'a' }] },
      ignored: { api: 'openai-completions', models: [{ id: 'b' }] },
    },
  }
  const ops = buildReasoningOps(current, {
    auto: false,
    providers: { listed: {} },
  })
  assert.equal(ops.length, 1)
  assert.deepEqual(ops[0].path, ['providers', 'listed', 'models'])
})

test('defaults/all/provider/model 四级映射按层级覆盖', () => {
  const ops = buildReasoningOps({
    providers: {
      special: { api: 'openai-responses', models: [{ id: 'm' }] },
    },
  }, {
    defaults: { efforts: { low: 'd-low' } },
    providers: {
      special: {
        efforts: { medium: 'p-medium' },
        models: { m: { efforts: { high: 'm-high' } } },
      },
    },
  })
  assert.deepEqual(ops[0].value[0].reasoningEfforts, {
    low: 'd-low',
    medium: 'p-medium',
    high: 'm-high',
    xhigh: 'xhigh',
    max: 'max',
  })
})

/* ── 2. Settings 表单读取 ────────────────────────────────────────────────── */

test('从 settings descriptors 取 llm-pi-ai 的表单值与 revision', () => {
  const form = pickSettingsForm([
    { ns: 'other', value: {}, revision: 1 },
    { ns: 'llm-pi-ai', value: { providers: { meapi: { api: 'openai-completions' } } }, revision: 7 },
  ], 'llm-pi-ai')
  assert.deepEqual(form, {
    value: { providers: { meapi: { api: 'openai-completions' } } },
    revision: 7,
  })
  // settings 服务没有 get(ns)：entry 不在表单里时必须返回 undefined，由调用方重试。
  assert.equal(pickSettingsForm([], 'llm-pi-ai'), undefined)
  assert.equal(pickSettingsForm(undefined, 'llm-pi-ai'), undefined)
})

/* ── 3. 包结构 ──────────────────────────────────────────────────────────── */

const manifest = JSON.parse(readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'))
const clientSource = readFileSync(path.join(pkgRoot, 'client.js'), 'utf8')
const hostSource = readFileSync(path.join(pkgRoot, 'index.js'), 'utf8')

test('manifest 声明了 bundle patch 与 web 客户端', () => {
  assert.equal(manifest.name, 'dsh-reasoning-slider')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.ok(statSync(path.join(pkgRoot, 'cordis.patch.yml')).isFile())
  assert.deepEqual(manifest.dsh.client.inject, [
    '@deepseek-ai/dsh-api-remotes',
    '@deepseek-ai/dsh-api-session-controller',
    '@deepseek-ai/dsh-client-locale',
    '@deepseek-ai/dsh-client-ui-session',
    '@deepseek-ai/dsh-client-ui-conversation',
    '@deepseek-ai/dsh-client-ui-model-selection',
  ])
})

test('manifest 只声明存在且被用到的服务与版本闸门', () => {
  // @deepseek-ai/dsh-client-runtime 在 0.2.2 系列里已不存在，留着只会误导。
  assert.equal(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-runtime'), false)
  assert.equal(manifest.engines.node, '>=24.9')
  assert.equal(manifest.engines.dsh, '>=0.3.0-rc.1')
  assert.equal(manifest.dsh.engines, undefined)
})

test('Host 半侧经 settings 表单读写，并监听正确的事件', () => {
  assert.match(hostSource, /export const name = 'dsh-reasoning-slider'/)
  assert.match(hostSource, /export const inject = \['settings'\]/)
  assert.match(hostSource, /export function apply\(ctx, config = \{\}\)/)
  // settings 服务没有 get(ns)：旧实现调用 ctx.settings.get，整条同步从未跑起来。
  assert.match(hostSource, /settings\.describe\(\)/)
  assert.doesNotMatch(hostSource, /settings\.get\(/)
  assert.match(hostSource, /settings\.mutate\(PI_AI_NAMESPACE, ops, form\.revision\)/)
  // 真实事件是 settings/document-updated(ns, revision)，settings/updated 不会触发。
  assert.match(hostSource, /ctx\.on\('settings\/document-updated'/)
  assert.doesNotMatch(hostSource, /'settings\/updated'/)
  assert.doesNotMatch(hostSource, /webServer/)
  assert.doesNotMatch(hostSource, /createReadStream|statSync/)
})

test('client.js 身份与结构正确', () => {
  assert.match(clientSource, /id:\s*"dsh-reasoning-slider"/)
  assert.match(clientSource, /const STYLE_ID = "dsh-reasoning-slider-styles";/)
  assert.match(clientSource, /const PLUGIN_ID = "dsh-reasoning-slider";/)
  assert.match(clientSource, /const NS = "reasoning-slider";/)
  assert.match(clientSource, /function ReasoningInline\(/)
  assert.match(clientSource, /name: "conversation.input.model.options"/)
  assert.doesNotMatch(clientSource, /conversation\.input\.model\.pane/)
  // 不再覆盖官方模型座，也不能遮住它的 label/options 子槽。
  assert.doesNotMatch(clientSource, /name: "conversation\.input\.model",/)
  assert.doesNotMatch(clientSource, /priority:\s*-1/)
  assert.match(clientSource, /order: -10,/)
  // 模块级 inject 是 fiber 依赖表：不用的服务会让整个插件静默不激活。
  assert.match(clientSource, /const inject = \[\s*"slots",\s*"locale",\s*"modelDirectories",\s*"uiSession"\s*\];/)
  assert.doesNotMatch(clientSource, /"remote\.session"/)
  // 滑块交互与吸附提交。
  assert.match(clientSource, /function EffortSlider\(/)
  assert.match(clientSource, /const next = snap\(positionFor\(event\.clientX\)\);/)
  assert.match(clientSource, /onCommit\(next\);/)
})

test('根菜单直接内嵌滑杆，并隐藏官方推理等级行', () => {
  // 官方模型菜单负责菜单材质、焦点与 Escape；插件只往它的 options 子槽里内嵌。
  assert.match(clientSource, /className: "dsh-reasoning-inline"/)
  assert.match(clientSource, /className: "dsh-reasoning-inline__header"/)
  assert.doesNotMatch(clientSource, /dsh-reasoning-model__popover/)
  assert.doesNotMatch(clientSource, /dsh-reasoning-model__trigger/)

  // 用官方 model 命名空间的本地化文案定位 official effort 行；配置的自有行
  // 和带 data-model-menu-pane 的行都必须排除，绝不能误伤自己。
  assert.match(clientSource, /const MODEL_NS = "model";/)
  assert.match(clientSource, /const officialEffortLabel = tModel\("menu\.effort"\);/)
  assert.match(clientSource, /function findOfficialEffortRow\(menu, label\)/)
  assert.match(clientSource, /:scope > button\[role="menuitem"\]/)
  assert.match(clientSource, /row\.hidden = true;/)
  assert.match(clientSource, /row\.disabled = true;/)
  assert.match(clientSource, /row\.setAttribute\(HIDDEN_ATTR, ""\);/)
  assert.match(clientSource, /\[data-model-menu\] > button\[data-reasoning-slider-row-hidden\]\{display:none!important\}/)

  // 键盘：标题按钮承接菜单的上下移动，←/→/Home/End 调档并阻止冒泡；
  // 滑杆自身也停掉 keydown 冒泡，避免被官网菜单的 Arrow 导航抢走。
  assert.match(clientSource, /event\.stopPropagation\(\);/)
  assert.match(clientSource, /event\.key === "Home"/)
})

test('滑轨跟随明暗主题 token，不写死浅色', () => {
  const rail = clientSource.match(/\.dsh-reasoning-slider__rail\{[^}]*\}/)
  assert.ok(rail !== null, '缺少 .dsh-reasoning-slider__rail 规则')
  // 暗色主题下写死 #e7e7e9 会变成一条亮白轨道；必须取主题的 idle 色。
  assert.match(rail[0], /background:var\(--dsw-alias-state-idle-primary/)
  const tick = clientSource.match(/\.dsh-reasoning-slider__tick\{[^}]*\}/)
  assert.ok(tick !== null, '缺少 .dsh-reasoning-slider__tick 规则')
  assert.match(tick[0], /background:var\(--dsw-alias-label-caption/)
})

test('图标是合法 SVG 且不超过 256 KiB', () => {
  const iconPath = path.join(pkgRoot, 'icon.svg')
  const size = statSync(iconPath).size
  assert.ok(size > 0 && size < 256 * 1024)
  assert.match(readFileSync(iconPath, 'utf8'), /^<svg[^>]*viewBox="0 0 64 64"/)
})

test('locale 元数据齐备（中英）', () => {
  for (const locale of ['zh', 'en']) {
    const data = JSON.parse(readFileSync(path.join(pkgRoot, `locale/${locale}.json`), 'utf8'))
    assert.ok(data.meta.title.length > 0)
    assert.ok(data.meta.description.length > 0)
  }
})

console.log(`\n${passed} 项断言通过${process.exitCode === 1 ? '（有失败）' : ''}`)
