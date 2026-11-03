/**
 * dsh-reasoning-slider — Host 半侧
 * ----------------------------------------------------------------------------
 * 向 llm-pi-ai settings 增量补齐模型的推理强度声明；启动时短暂重试，
 * 等待 settings 服务就绪。不托管静态资源，也不写任何用户凭据。
 */

import { buildReasoningOps } from './reasoning-ops.js'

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

async function syncReasoningSettings(ctx, config) {
  const current = ctx.settings.get(PI_AI_NAMESPACE)
  if (current === undefined) return false
  const ops = buildReasoningOps(current, config)
  if (ops.length === 0) return true
  try {
    await ctx.settings.mutate(PI_AI_NAMESPACE, ops)
    ctx.logger.info('[dsh-reasoning-slider] wrote %d reasoning-effort setting(s)', ops.length)
  } catch (error) {
    ctx.logger.warn('[dsh-reasoning-slider] could not update llm-pi-ai settings')
    ctx.logger.warn(error)
  }
  return true
}

function applyReasoningEffort(ctx, config = {}) {
  let startupAttempts = 0
  const sync = () => {
    syncReasoningSettings(ctx, config)
      .then((ready) => {
        if (ready || startupAttempts >= STARTUP_RETRY_LIMIT) return
        startupAttempts += 1
        setTimeout(sync, STARTUP_RETRY_DELAY_MS)
      })
      .catch((error) => {
        ctx.logger.warn('[dsh-reasoning-slider] reasoning-effort sync failed')
        ctx.logger.warn(error)
      })
  }
  // llm-pi-ai 可能稍后才注册 settings namespace，短暂重试。
  setTimeout(sync, 0)
  ctx.on('settings/updated', (namespace) => {
    if (namespace === PI_AI_NAMESPACE) sync()
  })
}

export function apply(ctx, config = {}) {
  applyReasoningEffort(ctx, config)
}
