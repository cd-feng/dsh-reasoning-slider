/**
 * 纯函数：为 llm-pi-ai settings 生成「增量」reasoningEfforts 补丁。
 *
 * 不依赖 schemastery，可在 Node 里直接单测。
 * 只补模型缺少的声明，永不覆盖已有值（包括 false）。
 */

/** Harness 支持的推理等级。 */
export const REASONING_LEVELS = [
  'off',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
]

const FIVE_LEVEL_EFFORTS = {
  low: 'low',
  medium: 'medium',
  high: 'high',
  xhigh: 'xhigh',
  max: 'max',
}

/** Harness pi-ai 适配器支持的协议默认映射。 */
const DEFAULT_EFFORTS_BY_API = {
  'openai-completions': FIVE_LEVEL_EFFORTS,
  'openai-responses': FIVE_LEVEL_EFFORTS,
  deepseek: FIVE_LEVEL_EFFORTS,
  openrouter: FIVE_LEVEL_EFFORTS,
  together: FIVE_LEVEL_EFFORTS,
  zai: FIVE_LEVEL_EFFORTS,
  qwen: FIVE_LEVEL_EFFORTS,
  'string-thinking': FIVE_LEVEL_EFFORTS,
  'ant-ling': FIVE_LEVEL_EFFORTS,
  anthropic: FIVE_LEVEL_EFFORTS,
}

/** 未声明或未知协议时的回退映射。 */
const DEFAULT_EFFORTS = { ...FIVE_LEVEL_EFFORTS }

function defaultEffortsFor(api) {
  if (api !== undefined) {
    const found = DEFAULT_EFFORTS_BY_API[api]
    if (found !== undefined) return { ...found }
  }
  return { ...DEFAULT_EFFORTS }
}

/** 把用户覆盖合并到协议默认值上。 */
function mergeEfforts(base, override) {
  return override === undefined
    ? { ...base }
    : { ...base, ...override }
}

function atPath(source, path) {
  let current = source
  for (const key of path) {
    if (typeof current !== 'object' || current === null || Array.isArray(current)) return undefined
    current = current[key]
  }
  return current
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringAt(value) {
  return typeof value === 'string' ? value : undefined
}

function effectiveEfforts(api, providerEfforts, modelEfforts) {
  return mergeEfforts(mergeEfforts(defaultEffortsFor(api), providerEfforts), modelEfforts)
}

function mergeProviderConfig(defaults, override) {
  const defaultEfforts = defaults?.efforts
  const overrideEfforts = override?.efforts
  const efforts = defaultEfforts === undefined && overrideEfforts === undefined
    ? undefined
    : mergeEfforts(defaultEfforts ?? {}, overrideEfforts)
  return {
    api: override?.api ?? defaults?.api,
    reasoning: override?.reasoning ?? defaults?.reasoning,
    efforts,
    disabled: override?.disabled,
    models: override?.models,
  }
}

function buildProviderOps(provider, providerConfig, profile) {
  if (providerConfig.disabled === true) return []
  const ops = []
  const api = providerConfig.api ?? stringAt(profile.api)

  if (providerConfig.reasoning !== undefined && profile.reasoning === undefined) {
    ops.push({
      op: 'set',
      path: ['providers', provider, 'reasoning'],
      value: providerConfig.reasoning,
    })
  }

  const models = profile.models
  if (Array.isArray(models)) {
    let modelsChanged = false
    const nextModels = models.map((entry) => {
      if (!isRecord(entry)) return entry
      const modelId = entry.id
      if (typeof modelId !== 'string' || modelId.length === 0) return entry
      const modelConfig = providerConfig.models?.[modelId]

      if (modelConfig?.disabled === true) {
        if (entry.reasoningEfforts === undefined) {
          modelsChanged = true
          return { ...entry, reasoningEfforts: false }
        }
        return entry
      }
      if (entry.reasoningEfforts !== undefined) return entry
      modelsChanged = true
      return {
        ...entry,
        reasoningEfforts: effectiveEfforts(api, providerConfig.efforts, modelConfig?.efforts),
      }
    })
    if (modelsChanged) {
      ops.push({ op: 'set', path: ['providers', provider, 'models'], value: nextModels })
    }
  }

  const overrides = profile.modelOverrides
  if (isRecord(overrides)) {
    for (const [modelId, modelOverride] of Object.entries(overrides)) {
      if (!isRecord(modelOverride)) continue
      const modelConfig = providerConfig.models?.[modelId]
      if (modelConfig?.disabled === true) {
        if (modelOverride.reasoningEfforts === undefined) {
          ops.push({
            op: 'set',
            path: ['providers', provider, 'modelOverrides', modelId, 'reasoningEfforts'],
            value: false,
          })
        }
        continue
      }
      if (modelOverride.reasoningEfforts !== undefined) continue
      ops.push({
        op: 'set',
        path: ['providers', provider, 'modelOverrides', modelId, 'reasoningEfforts'],
        value: effectiveEfforts(api, providerConfig.efforts, modelConfig?.efforts),
      })
    }
  }

  return ops
}

/**
 * 从 Settings descriptors 中取出某个 profile entry 的实时表单值与 revision。
 *
 * settings 服务没有 `get(ns)`；表单是唯一公开的读取面。`providers` 是
 * volatile 字段，表单 value 因此携带完整的 Provider 配置。
 *
 * @param descriptors Settings.describe() 的返回值
 * @param namespace profile entry id（这里固定是 `llm-pi-ai`）
 * @returns {undefined | { value: unknown, revision: number }}
 */
export function pickSettingsForm(descriptors, namespace) {
  if (!Array.isArray(descriptors)) return undefined
  const descriptor = descriptors.find((row) => isRecord(row) && row.ns === namespace)
  if (descriptor === undefined) return undefined
  return { value: descriptor.value, revision: descriptor.revision }
}

/** 为 llm-pi-ai 中已经存在的全部 Provider 生成增量更新。 */
export function buildReasoningOps(current, config = {}) {
  const providers = atPath(current, ['providers'])
  if (!isRecord(providers)) return []
  const ops = []
  const configuredProviders = config.providers ?? {}
  const auto = config.auto !== false
  for (const [provider, profile] of Object.entries(providers)) {
    if (!isRecord(profile)) continue
    const override = configuredProviders[provider]
    if (!auto && override === undefined) continue
    ops.push(...buildProviderOps(provider, mergeProviderConfig(config.defaults, override), profile))
  }
  return ops
}
