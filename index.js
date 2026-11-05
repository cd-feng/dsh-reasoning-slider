/**
 * dsh-reasoning-slider — Host 半侧
 * ----------------------------------------------------------------------------
 * 向 llm-pi-ai 的 settings 表单增量补齐模型的推理强度声明。
 *
 * settings 服务只暴露表单读写（describe / mutate），没有按 namespace 取配置的
 * 快捷方法；llm-pi-ai 的 `providers` 在 Config 里声明为 volatile，因此
 * `describe()` 返回的表单 value 就是完整的 Provider 配置。启动时短暂重试等待
 * 服务就绪，之后跟随 `settings/document-updated` 重新同步。不托管静态资源，
 * 也不写任何用户凭据。
 */

import { buildReasoningOps, pickSettingsForm } from './reasoning-ops.js'

export const name = 'dsh-reasoning-slider'
export const inject = ['settings']

/*
 * 刻意不声明 schemastery 的 Config：本插件以本地目录（link:）安装，
 * 无法从 workspace 解析 Harness 私有的 @deepseek-ai/schemastery。
 * config 仍可正常传入（见 cordis.patch.yml 注释），buildReasoningOps 对缺省字段
 * 已做防御式处理；代价是 patch 里的 config 不再有 schema 级校验。
 */

const PI_AI_NAMESPACE = 'llm-pi-ai'
const STARTUP_RETRY_DELAY_MS = 50
const STARTUP_RETRY_LIMIT = 40

/**
 * Read the live llm-pi-ai form value and its revision.
 * @returns {undefined | { value: unknown, revision: number }}
 *   undefined while the entry is not configurable yet (startup ordering).
 */
function describePiAi(settings) {
  try {
    return pickSettingsForm(settings.describe(), PI_AI_NAMESPACE)
  } catch {
    return undefined
  }
}

async function syncReasoningSettings(ctx, config) {
  const form = describePiAi(ctx.settings)
  if (form === undefined) return false
  const ops = buildReasoningOps(form.value, config)
  if (ops.length === 0) return true
  try {
    // 带上 revision：并发编辑时宁可冲突失败，也不要拿旧表单覆盖用户刚改的内容。
    await ctx.settings.mutate(PI_AI_NAMESPACE, ops, form.revision)
    ctx.logger.info('[dsh-reasoning-slider] wrote %d reasoning-effort setting(s)', ops.length)
  } catch (error) {
    ctx.logger.warn('[dsh-reasoning-slider] could not update llm-pi-ai settings')
    ctx.logger.warn(error)
  }
  return true
}

function applyReasoningEffort(ctx, config = {}) {
  let startupAttempts = 0
  let scheduled = false

  const sync = () => {
    syncReasoningSettings(ctx, config)
      .then((ready) => {
        if (ready) return
        if (startupAttempts >= STARTUP_RETRY_LIMIT) {
          if (startupAttempts === STARTUP_RETRY_LIMIT) {
            startupAttempts += 1
            ctx.logger.warn(
              '[dsh-reasoning-slider] llm-pi-ai settings are not configurable yet; waiting for the next settings change',
            )
          }
          return
        }
        startupAttempts += 1
        setTimeout(sync, STARTUP_RETRY_DELAY_MS)
      })
      .catch((error) => {
        ctx.logger.warn('[dsh-reasoning-slider] reasoning-effort sync failed')
        ctx.logger.warn(error)
      })
  }

  // `settings/document-updated` 是 settings.describe() 内部 emit 的，直接在回调里
  // 再调 describe() 会重入同一个遍历；延后一拍，并合并同一轮的多条通知。
  const schedule = () => {
    if (scheduled) return
    scheduled = true
    setTimeout(() => {
      scheduled = false
      sync()
    }, 0)
  }

  // llm-pi-ai 可能稍后才注册 settings namespace，短暂重试。
  schedule()
  ctx.on('settings/document-updated', (namespace) => {
    if (namespace === PI_AI_NAMESPACE) schedule()
  })
}

export function apply(ctx, config = {}) {
  applyReasoningEffort(ctx, config)
}
