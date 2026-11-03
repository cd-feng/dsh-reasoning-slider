# dsh-reasoning-slider

DeepSeek Harness 插件：把输入框里的模型座换成一个厚实滑轨 —— 拖动滑块即可切换模型的
推理强度（reasoning effort），当前模型与档位一眼可见。

## 功能

- **接管模型座**：`conversation.input.model` 槽位渲染为 `⚡ 模型名 · 推理强度 档位`。
- **厚滑轨滑块**：指针拖动、点击档位圆点、键盘方向键都能切换；拖动时吸附到离散档位，
  松手才提交。
- **模型弹层**：按 Provider 折叠列出全部模型，并标出每个模型支持的推理档位。
- **最高档特效**：滑到最高档时滑轨出现紫色辉光、闪烁与拖尾。
- **零配置发现**：Host 半侧自动为各 Provider 补齐推理强度声明，默认不用写任何配置。
- **失败回落**：提交失败时界面回落到已提交档位，不会停在半路。

## 安装

通过 Harness 的 `plugin_manager` 安装，不要手改 profile：

```text
plugin_manager(action=install_bundle, target=github:cd-feng/dsh-reasoning-slider)
```

安装后完全退出并重开一次 Desktop 生效。更新同样走这条命令（profile 的锁文件会钉在
具体提交上，不会自己跟随远端漂移）。

本地调试时也可以把 `target` 直接指向本地目录（`link:` 安装），改完代码刷新即生效。

## 使用

- 输入框右侧的模型座就是入口，点开弹层可以切换模型。
- 拖动滑轨、点击圆点或按方向键切换档位，松手提交。
- 模型没有推理元数据时不显示滑块。
- 卸载：`plugin_manager(action=remove_bundle, target=dsh-reasoning-slider)`。

## 配置

Host 半侧会向 `llm-pi-ai` settings **增量**补齐缺失的 `reasoningEfforts`：已有声明永不
覆盖（包括 `false`），默认自动发现全部 Provider。需要特殊 wire 映射时，在 profile 的
patch 里覆盖本插件的 config：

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
client.js            浏览器半侧：模型座 + 推理强度滑块
test/smoke.mjs       14 项冒烟断言
cordis.patch.yml     bundle patch
locale/{zh,en}.json  插件管理器展示文案
icon.svg             图标
```

## 开发

```bash
npm test   # node --check index.js && node --check client.js && 冒烟断言
```

测试覆盖：推理声明增量语义（不覆盖已有值、`disabled`、`modelOverrides`、`auto:false`、
四级映射合并）、包结构、Host 只依赖 `settings`、客户端身份与结构、图标与文案元数据。

## 已知限制

- 客户端服务注入是硬依赖（`slots`、`locale`、`modelDirectories`、`sessions`、
  `remote`、`remote.session`），Harness 若改名任一服务，插件将无法激活。
- 没有 Config schema（见上），patch 里拼错不会报错。
- 滑块样式与弹层结构跟随 Harness 前端版本，升级后需要复验。

## 许可

MIT
