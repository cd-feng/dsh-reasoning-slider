# dsh-reasoning-slider

DeepSeek Harness 插件：把**官方模型菜单**里那条「推理等级」列表入口，换成同一位置的直接滑杆。
打开输入框右侧的模型座，模型行下面就是滑轨，拖动、点击刻度或按方向键即可切换当前模型的
推理等级（reasoning effort）；不用再点进列表选档。模型选择、搜索与其它子槽扩展仍归
`ui-model-selection` 等官方插件。

## 功能

- **切换模型优先 High**：通过输入框模型菜单或 `/model` 切换模型时，如果目标模型提供
  `high`，就随模型一起提交该档位；不支持时保留官方选择。切换会话、刷新页面不会重设
  已有档位。同一模型内仍可手动调档，未声明默认档的模型也可以滑回 `Default`。
- **根菜单内嵌滑杆**：只注册 `conversation.input.model.options`（`order: -10`，排在
  agent-team 之前），在模型行下方直接渲染「推理等级」标题与厚滑轨。
- **隐藏官方重复入口**：识别并隐藏官方根菜单的「推理等级」行，同一设置不再并排出现两个
  入口；官方模型座、模型选择、搜索和其它 options 不受影响。
- **厚滑轨滑块**：拖动、点击刻度、键盘方向键都能切换；拖动时吸附到离散档位，
  松手才提交。`Home` / `End` 也可直接到首尾档。
- **最高档特效**：滑到最高档时滑轨出现紫色辉光、闪烁与拖尾。
- **明暗主题跟随**：滑轨轨道、刻度与滑杆区域全部取 Harness 主题 token，暗色下不再出现
  亮白轨道。
- **零配置发现**：Host 半侧通过 `settings` 表单自动为各 Provider 补齐推理强度声明，
  默认不用写任何配置。
- **失败回落**：提交失败时由官方模型菜单的 Toast 报错，并回落到已提交档位。

## 安装

通过 Harness 的 `plugin_manager` 安装，不要手改 profile：

```text
plugin_manager(action=install_bundle, target=github:cd-feng/dsh-reasoning-slider)
```

安装后完全退出并重开一次 Desktop 生效。更新同样走这条命令（profile 的锁文件会钉在
具体提交上，不会自己跟随远端漂移）。

本地调试时也可以把 `target` 直接指向本地目录（`link:` 安装），改完代码刷新即生效。

## 使用

- 打开输入框右侧的模型座 → 模型行下方的「推理等级」滑杆 → 拖动滑轨、点击刻度或按方向键
  切换档位，松手提交。官方自带的「推理等级」列表入口会隐藏，不再出现两个入口。
- 键盘：用方向键把菜单焦点移到「推理等级」标题，按 Enter 聚焦滑杆，再用 ←/→、Home/End 调档。
- 模型没有推理元数据或只有一档时不渲染滑杆（官方「推理等级」行保持原样）。
- 卸载：`plugin_manager(action=remove_bundle, target=dsh-reasoning-slider)`。

## 配置

Host 半侧会向 `llm-pi-ai` settings **增量**补齐缺失的 `reasoningEfforts`：已有声明永不
覆盖（包括 `false`），默认自动发现全部 Provider。`settings` 服务只提供表单读写，Host 用
`describe()` 读取 `llm-pi-ai` 的 volatile 表单值、用 `mutate(ns, ops, revision)` 写回；
并发改动时宁可冲突失败，也不会用旧表单覆盖用户刚改的内容。需要特殊 wire 映射时，在
profile 的 patch 里覆盖本插件的 config：

```yaml
- id: dsh-reasoning-slider
  name: dsh-reasoning-slider
  config:
    auto: true
    defaults:
      reasoning: medium
    providers:
      special-provider:
        api: openai-responses
        efforts:
          high: reasoning_high
        models:
          non-reasoning-model:
            disabled: true
```

以本地目录（`link:`）方式调试时无法解析 Harness 私有的 `@deepseek-ai/schemastery`，
因此本插件没有声明 Config schema：config 按纯对象读取，缺省字段有防御式默认值，但拼写
错误不会被校验。

## 目录结构

```text
index.js             Host：llm-pi-ai 推理强度增量同步
reasoning-ops.js     纯函数：增量 ops 生成（可单测）
client.js            浏览器半侧：官方模型菜单根层内嵌的推理等级滑杆
test/smoke.mjs       18 项冒烟断言
test/client-slots.mjs 根菜单 options 内嵌滑杆与隐藏官方行断言
test/host.mjs        4 项 Host 端到端断言（用假 settings 跑 apply 全路径）
cordis.patch.yml     bundle patch
locale/{zh,en}.json  插件管理器展示文案
icon.svg             图标
```

## 开发

```bash
npm test   # node --check + 冒烟断言 + 槽位接线断言 + Host 端到端断言
```

测试覆盖：推理声明增量语义（不覆盖已有值、`disabled`、`modelOverrides`、`auto:false`、
四级映射合并）、settings 表单读取与 `describe`/`mutate`/`settings/document-updated`
契约、Host apply 的启动重试与冲突告警、明暗主题 token、客户端身份与结构、图标与文案
元数据，以及根菜单 `conversation.input.model.options` 内嵌滑杆、隐藏官方推理等级行的
定位 helper 与提交失败路径。

## 兼容性

| 项 | 要求 |
| --- | --- |
| DeepSeek Harness | `>=0.3.0-rc.1`（含 `0.4.0-rc.1`） |
| Node.js | `>=24.9`（DSH 自 0.2.1-rc.2 起不再支持 Node 22） |

升级到 DSH `0.4.0-rc.1` 后，若 pi-ai 报告模型或推理档位不可用，请检查 `modelOverrides`
和已保存的模型选择。pi-ai 1.11.0 移除了部分模型和档位，插件不会自动迁移这些设置。

## 已知限制

- 客户端依赖 `slots`、`locale`、`modelDirectories` 和 `uiSession`。切换默认值通过会话级
  `ModelDirectory.select` 包装实现，会话释放或插件卸载时还原。DSH 升级后需要复核两个选择入口
  是否仍使用这份目录。
- 依赖官方 `ui-model-selection` 声明的 `conversation.input.model.options` 子槽；若官方模型座
  未加载或子槽改名，扩展会等待而不是崩。
- 隐藏官方「推理等级」行依赖官方根菜单的未公开 DOM 契约：`[data-model-menu]` 的直接
  子按钮 `role="menuitem"`，首格文案来自官方 locale 的 `menu.effort`。DSH 升级若改这些，
  插件会找不到该行（安全降级为官方行仍在、滑杆也显示），需要复验并跟进。
- 没有 Config schema（见上），patch 里拼错不会报错。
- Host 同步依赖 `llm-pi-ai` 把 `providers` 保持为 volatile 表单字段；Harness 若改变
  表单化方式，需要复验读取面。
- 滑轨样式与菜单子槽结构跟随 Harness 前端版本，升级后需要复验。

## 许可

MIT
