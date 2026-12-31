# Changelog

## 0.3.3

- 从输入框或 `/model` 切换模型时，目标模型支持 `high` 就默认选中 High。保留手动调档、恢复 Default 和不支持 High 时的官方行为。

## 0.3.2

- 修复切换模型后输入框显示 Default、滑杆却选中中间档的问题。未声明默认档的多档模型在最左侧显示 Default，选回时清除显式档位；有默认档的模型按其声明显示。

## 0.3.1

- 将 `engines.dsh` 从 `^0.3.0-rc.4` 改为 `>=0.3.0-rc.1`，避免 DSH `0.4.0-rc.1`
  因原版本范围跳过插件。滑杆交互与推理设置同步逻辑不变。

## 0.3.0

把重复的「推理强度滑杆」入口合并回官方「推理等级」的位置。

- 不再注册 `conversation.input.model.pane`，也不再在根菜单追加第二个滑杆入口。
- 在 `conversation.input.model.options` 根层（`order: -10`）直接渲染「推理等级」标题与
  厚滑轨；模型行下方就是滑杆，不用点进去。
- 按官方 `menu.effort` 本地化文案识别并隐藏官方根菜单的「推理等级」行
  （`hidden` + `disabled` + `data-reasoning-slider-row-hidden`），不再并排出现两个入口。
- 键盘：标题按钮进入官方方向键导航，Enter 聚焦滑杆，←/→、Home/End 调档；滑杆的
  keydown 阻止冒泡，避免被官方菜单的 Arrow 导航抢走。
- 提交仍共享 `modelDirectories.select`，失败走官方 `reportFailure` Toast。

## 0.2.0

适配 DeepSeek Harness 0.3.0-rc.4，并修复对官方模型菜单的遮挡。

- 不再以 `priority: -1` 覆盖 `conversation.input.model`：官方模型座及其
  `conversation.input.model.label` / `.options` / `.pane` 子槽恢复可用，
  `dsh-client-ui-agent-team` 的「智能体团队协作」入口不再被挡住。
- 推理滑杆改为注册官方 `conversation.input.model.options` 入口与
  `conversation.input.model.pane` 面板；模型选择、搜索、子代理可用性判断和模型徽标都交还
  `ui-model-selection`。
- 滑轨面板复用官方菜单的焦点、Escape 和错误 Toast；提交失败不再静默吞掉 `RemoteResult`。
- 滑杆入口只在当前模型至少有两档推理强度时显示；只有一个档位时使用官方模型菜单自带的
  「推理强度」行。
- 版本要求移到顶层 `engines.dsh: ^0.3.0-rc.4`，移除无效的 `dsh.engines.dsh` 声明。
- 补充针对官方子槽、菜单接线和提交失败路径的结构回归断言。
