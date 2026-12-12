# GUI operation request

English | [中文](README.zh.md)

Repository: [github.com/lin1526615/dsh-plugin-gui-approval](https://github.com/lin1526615/dsh-plugin-gui-approval)

A DSH Web bundle that lets the AI ask the human to perform one concrete GUI
action. The human sees a card and either **完成操作** after doing it, reports
**操作失败** (optionally typing the failure reason), or clicks **拒绝执行** to
refuse.

This is a request for the **user** to operate the GUI. The AI does not perform
the operation itself.

### Credits

Made by [Zero_linofe](https://github.com/lin1526615) with DSH vibe coding.

## What it adds

- The model-facing tool **`request_gui_operation`** with three arguments:
  `operation` (required), `purpose` (required), and `target` (optional). The
  `operation` argument holds only the steps the user should perform; `purpose`
  is a short explanation of why the operation is needed. The tool description
  tells the AI to split a multi-step UI task into separate calls, one concrete
  action per call.
- A blocking request in the Web composer. This bundle renders its own card so
  the failure flow can offer a free-text reason; it no longer delegates to the
  shared approval card, because the `approval` intent only admits allow/reject.
- A model-facing result with `status: "completed"`, `"failed"`, or `"rejected"`,
  plus `reason` when the user reported a failure with a reason, and a short
  instruction for what to do next.

The tool never touches the GUI. It only asks the human and waits for their
decision; after completion the AI continues from the human's confirmation.

## Flow

1. The AI needs a GUI action that the human should perform.
2. It calls `request_gui_operation` with the operation steps, the purpose of
   the operation, and the target.
3. The Host asks `ctx.userQuestions` with a plain, blocking question carrying
   three fixed answers: `完成操作`, `操作失败`, `拒绝执行`.
4. The Web client elects its composer presentation and renders the card.
5. The human performs the action and clicks **完成操作**; the tool returns
   `completed`, and the AI continues without repeating the action.
6. Or the human clicks **操作失败**, types the failure reason, and submits. The
   reason travels back as the answer's free-text `custom` field and the tool
   returns `failed` with `reason`, so the AI can adjust or diagnose.
7. Or the human clicks **拒绝执行** (or closes the card); the tool returns
   `rejected` and the AI must not perform or retry the action by itself.

### Card sections

The card presents the request in separate sections:

- **操作** — only the steps from `operation`, preserving line breaks.
- **说明** — the short explanation from `purpose`.
- **目标** — the optional `target`, shown as metadata when provided.

### Complex UI operations

One call covers one concrete human action. For a multi-step workflow, the AI
must make multiple sequential calls and wait for each result before requesting
the next step. For example, instead of asking the human to "登录并打开设置":

1. `request_gui_operation` — 在用户名输入框中输入 `alice`
2. wait for `completed`
3. `request_gui_operation` — 在密码输入框中输入密码并点击“登录”
4. wait for `completed`
5. `request_gui_operation` — 点击左侧的“设置”

This keeps each card small, lets the human report a failure at the exact step
that failed, and prevents a bundled instruction from hiding an unexpected action.

### Failure-reason drafts

While a request is waiting, the failure view and its text are saved in the
browser's `localStorage` for that request. Switching to another Session or page
and returning restores the failure view and the typed reason. Submitting the
answer or closing the request clears the draft; drafts older than seven days are
discarded.

## Example call

```json
{
  "operation": "在搜索框中输入 DSH 并按下 Enter",
  "purpose": "查找当前 DSH 版本的发布说明",
  "target": "浏览器搜索页"
}
```

## Example results

```json
{
  "status": "failed",
  "operation": "点击页面右上角的 Save 按钮",
  "target": "编辑器窗口",
  "reason": "Save 按钮是灰色的，看起来没有可保存的改动",
  "message": "用户尝试执行该 GUI 操作，但报告失败。失败原因：Save 按钮是灰色的……"
}
```

## Install

Clone the repository:

```bash
git clone https://github.com/lin1526615/dsh-plugin-gui-approval.git
```

Then use `plugin_manager` `install_bundle` with the cloned directory. The Host
half loads immediately; reload the Web page once so the Client half is fetched.
Changes affect every Session in the profile.

## Files

| File | Role |
|---|---|
| `index.js` | Host half: registers `request_gui_operation`, asks the human, and maps the answer to `completed` / `failed` / `rejected`. |
| `client.js` | Client half: selects the fixed question and renders the three-outcome card with the failure-reason input. |
| `cordis.patch.yml` | Loader row for the bundle. |
| `locale/en.json`, `locale/zh.json` | Plugin Manager title and description. |
| `icon.svg` | Inventory artwork. |
| `README.md`, `README.zh.md` | English and Chinese documentation. |
| `LICENSE` | MIT license text. |

## License

Released under the [MIT License](LICENSE).

## Limits

- The request is one-shot. It asks for only the described GUI action, not a
  persistent permission or a batch of later actions.
- This bundle does not execute GUI actions, capture screenshots, or inspect the
  desktop; it only asks the human to act.
- Without an available human answerer, the question service fails closed and the
  tool reports that failure instead of silently proceeding.
- The failure reason is free text supplied by the user and is returned verbatim
  (trimmed and length-capped) to the model; it is not verified or interpreted as
  an error code.
- If this bundle's Client half is not loaded, the generic question UI still shows
  the three options and a custom-answer field; a bare custom answer is treated
  as a failure without a selected option.
