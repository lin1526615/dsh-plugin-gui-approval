# GUI 操作请求

[English](README.md) | 中文

仓库地址：[github.com/lin1526615/dsh-plugin-gui-approval](https://github.com/lin1526615/dsh-plugin-gui-approval)

一个 DSH Web 插件包：让 AI 请用户执行一次具体的 GUI 操作。用户看到卡片后，可以在完成后点击 **完成操作**，也可以点击 **操作失败**（可选填失败原因），或点击 **拒绝执行** 拒绝。

这是请**用户**操作 GUI，AI 不会自己执行该操作。

### 制作

由 [Zero_linofe](https://github.com/lin1526615) 使用 DSH vibe coding 制作。

## 插件提供什么

- 面向模型的工具 **`request_gui_operation`**，参数为 `operation`（必填）、`purpose`（必填）和 `target`（可选）。`operation` 只放用户需要执行的步骤，`purpose` 用一句话说明本次操作的目的。工具描述会提示 AI 将多步 UI 任务拆成多次顺序调用，每次只做一个具体动作。
- Web 输入区中的阻塞式请求。本插件自己渲染卡片，以便失败流程提供自由文本原因；不再复用共享审批卡，因为 `approval` 意图只支持允许/拒绝。
- 面向模型的结果：`status` 为 `completed`、`failed` 或 `rejected`；用户填写失败原因时附带 `reason`；另有下一步操作提示。

工具本身不操作 GUI，只负责请求并等待用户决定；完成后 AI 从用户的确认继续。

## 流程

1. AI 需要用户执行一个 GUI 动作。
2. 调用 `request_gui_operation`，给出操作步骤、操作目的和目标。
3. Host 通过 `ctx.userQuestions` 发起普通阻塞问题，带三个固定答案：`完成操作`、`操作失败`、`拒绝执行`。
4. Web 客户端接管输入区并渲染卡片。
5. 用户执行后点击 **完成操作**，工具返回 `completed`，AI 继续且不重复该操作。
6. 用户点击 **操作失败**，填写失败原因并提交。原因通过答案的自由文本 `custom` 字段回传，工具返回 `failed` 和 `reason`，供 AI 调整或排查。
7. 用户点击 **拒绝执行**（或关闭卡片），工具返回 `rejected`，AI 不得自行执行或重试该操作。

### 卡片分区

请求框把信息分成独立区域：

- **操作** —— 只显示 `operation` 中的步骤，保留换行。
- **说明** —— 显示 `purpose` 中的简短目的说明。
- **目标** —— 提供 `target` 时作为附加信息单独显示。

### 复杂 UI 操作

一次调用只对应一个具体的人工动作。多步流程必须拆成多次顺序调用，并在请求下一步前等待每次结果。例如，不要一次要求用户“登录并打开设置”，而应：

1. `request_gui_operation` — 在用户名输入框中输入 `alice`
2. 等待 `completed`
3. `request_gui_operation` — 在密码输入框中输入密码并点击“登录”
4. 等待 `completed`
5. `request_gui_operation` — 点击左侧的“设置”

这样每张卡片都保持聚焦，用户能在真正失败的那一步报告失败，也避免打包指令掩盖意外操作。

### 失败原因草稿

请求等待期间，失败输入界面和已输入的原因会保存在浏览器的 `localStorage` 中。切换到其它会话或页面再返回时，会恢复失败界面和已输入内容。提交回答或关闭请求后会清除草稿；超过 7 天的草稿会被丢弃。

## 调用示例

```json
{
  "operation": "在搜索框中输入 DSH 并按下 Enter",
  "purpose": "查找当前 DSH 版本的发布说明",
  "target": "浏览器搜索页"
}
```

## 结果示例

```json
{
  "status": "failed",
  "operation": "点击页面右上角的 Save 按钮",
  "target": "编辑器窗口",
  "reason": "Save 按钮是灰色的，看起来没有可保存的改动",
  "message": "用户尝试执行该 GUI 操作，但报告失败。失败原因：Save 按钮是灰色的……"
}
```

## 安装

先克隆仓库：

```bash
git clone https://github.com/lin1526615/dsh-plugin-gui-approval.git
```

然后用 `plugin_manager` 的 `install_bundle` 指向检出的目录。Host 半会立即加载；需要刷新一次 Web 页面以加载 Client 半。改动影响该 profile 下的所有 Session。

## 文件

| 文件 | 作用 |
|---|---|
| `index.js` | Host 半：注册 `request_gui_operation`，请求用户操作，并把回答映射为 `completed` / `failed` / `rejected`。 |
| `client.js` | Client 半：选择固定问题，渲染带失败原因输入的三结果卡片。 |
| `cordis.patch.yml` | 插件包的 Loader 行。 |
| `locale/en.json`、`locale/zh.json` | Plugin Manager 标题和描述。 |
| `icon.svg` | 插件清单图标。 |
| `README.md`、`README.zh.md` | 英文/中文说明。 |
| `LICENSE` | MIT 协议文本。 |

## 许可证

本项目使用 [MIT 协议](LICENSE)。

## 限制

- 请求是一次性的。它只请求描述的那个 GUI 动作，不提供持久权限，也不覆盖后续批量动作。
- 本插件不执行 GUI 操作、不截图、不读取桌面；只请求用户执行。
- 没有可用的人工回答器时，问题服务会失败关闭，工具会报告失败而不是静默继续。
- 失败原因是用户提供的自由文本，会按原文（去除首尾空白并限制长度）返回给模型；不会校验或解释为错误码。
- 如果 Client 半未加载，通用问题 UI 仍会显示三个选项和自定义回答框；只填自定义文本、不选选项时按“失败”处理。
