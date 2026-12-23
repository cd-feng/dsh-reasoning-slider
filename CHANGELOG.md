# Changelog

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
