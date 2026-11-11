# GUI operation request

A DSH Web bundle that lets the AI ask the human to perform one concrete GUI
action. The human sees a card and either **完成操作** after doing it, or
**拒绝执行** to refuse.

This is a request for the **user** to operate the GUI. The AI does not perform
the operation itself.

## What it adds

- The model-facing tool **`request_gui_operation`** with three arguments:
  `operation` (required), `target`, and optional `details`.
- A blocking request in the Web composer, rendered through the shared
  `conversation.approval.card` factory as a fixed approval card.
- A model-facing result with `status: "completed"` or `status: "rejected"` plus
  a short instruction for what to do next.

The tool never touches the GUI. It only asks the human and waits for their
decision; after completion the AI continues from the human's confirmation.

## Flow

1. The AI needs a GUI action that the human should perform.
2. It calls `request_gui_operation` with the exact operation and target.
3. The Host asks `ctx.userQuestions` with a blocking `approval` intent.
4. The Web client elects its higher-priority composer presentation, which reuses
   the shared approval card.
5. The human performs the action and clicks **完成操作**; the tool returns
   `completed`, and the AI continues without repeating the action.
6. Or the human clicks **拒绝执行** (or closes the card); the tool returns
   `rejected` and the AI must not perform or retry the action by itself.

## Example call

```json
{
  "operation": "在搜索框中输入 DSH 并按下 Enter",
  "target": "浏览器搜索页",
  "details": "请使用当前打开的页面，不要新建标签页"
}
```

## Install

Install with `plugin_manager` `install_bundle` from this directory. The Host half
loads immediately; reload the Web page once so the Client half is fetched.
Changes affect every Session in the profile.

## Files

| File | Role |
|---|---|
| `index.js` | Host half: registers `request_gui_operation` and asks the human to act. |
| `client.js` | Client half: selects the fixed question and renders the shared approval card. |
| `cordis.patch.yml` | Loader row for the bundle. |
| `locale/en.json`, `locale/zh.json` | Plugin Manager title and description. |
| `icon.svg` | Inventory artwork. |

## Limits

- The request is one-shot. It asks for only the described GUI action, not a
  persistent permission or a batch of later actions.
- This bundle does not execute GUI actions, capture screenshots, or inspect the
  desktop; it only asks the human to act.
- Without an available human answerer, the question service fails closed and the
  tool reports that failure instead of silently proceeding.
- The fixed approval card's reject button uses the shared approval UI's localized
  **拒绝** wording; the answer value is still the tool's `拒绝执行` option.
