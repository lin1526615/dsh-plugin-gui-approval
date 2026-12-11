/**
 * GUI operation request — Host half.
 *
 * Registers one model-facing tool, `request_gui_operation`. The tool asks the
 * human to perform exactly one concrete GUI action and blocks until the human
 * reports it complete, reports that it failed (optionally with a reason), or
 * rejects it. The AI does not perform the operation itself; it receives the
 * human's decision and continues from there.
 */

export const name = 'gui-approval'

export const inject = ['tools', 'userQuestions']

/** Model-facing tool name. */
const TOOL_NAME = 'request_gui_operation'
/** Question id echoed by the answer and matched by the Client card. */
const QUESTION_ID = 'gui-approval'
/** Option label meaning the human finished the requested operation. */
const COMPLETE_LABEL = '完成操作'
/** Option label meaning the human tried but the operation did not succeed. */
const FAIL_LABEL = '操作失败'
/** Option label meaning the human will not perform it. */
const REJECT_LABEL = '拒绝执行'
const MAX_OPERATION_CHARS = 2_000
const MAX_TARGET_CHARS = 200
const MAX_PURPOSE_CHARS = 1_000
const MAX_REASON_CHARS = 2_000

/** Normalize one optional string argument. */
function optionalText(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** Clamp long model text so a card cannot grow without bound. */
function clamp(text, max) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** Build the single fixed question for one requested operation. */
function questionFor(args) {
  const operation = clamp(optionalText(args.operation), MAX_OPERATION_CHARS)
  const target = clamp(optionalText(args.target), MAX_TARGET_CHARS)
  const purpose = clamp(optionalText(args.purpose), MAX_PURPOSE_CHARS)
  const sections = [
    '【操作】',
    operation,
    '',
    '【说明】',
    purpose,
  ]
  if (target.length > 0) sections.push('', '【目标】', target)
  return {
    id: QUESTION_ID,
    question: '请完成这次 GUI 操作',
    detail: sections.join('\n'),
    operation,
    purpose,
    ...(target.length === 0 ? {} : { target }),
    options: [
      { label: COMPLETE_LABEL, description: '我已按上述要求完成操作' },
      { label: FAIL_LABEL, description: '我尝试了，但操作没有成功（可填写失败原因）' },
      { label: REJECT_LABEL, description: '我不执行这次操作' },
    ],
  }
}

/** Read the selected labels and free-text answer out of an answer batch. */
function chosenAnswer(answer) {
  const item = Array.isArray(answer?.answers)
    ? answer.answers.find((entry) => entry !== null && typeof entry === 'object' && entry.id === QUESTION_ID)
    : undefined
  if (item === undefined || item === null || typeof item !== 'object') return undefined
  return {
    selected: Array.isArray(item.selected)
      ? item.selected.filter((label) => typeof label === 'string')
      : [],
    custom: clamp(typeof item.custom === 'string' ? item.custom.trim() : '', MAX_REASON_CHARS),
  }
}

/** Build the model-facing outcome. */
function outcome(status, operation, target, message, reason) {
  return {
    status,
    operation,
    target,
    ...(reason === undefined ? {} : { reason }),
    message,
  }
}

/** Install the tool on the Host context. */
export function apply(ctx) {
  const unregister = ctx.tools.register({
    name: TOOL_NAME,
    description:
      'Ask the user to perform one concrete GUI operation. ' +
      'The call blocks until the user clicks "完成操作" to confirm the user finished it, ' +
      '"操作失败" to report that the attempt did not succeed (with an optional reason in `reason`), ' +
      'or "拒绝执行" to refuse. ' +
      'Use it when the human, not you, must act in a visible browser or application UI—for example, click a button, type into a field, submit a form, or approve a dialog. ' +
      'Describe the exact operation steps in `operation` and a one-sentence explanation of why the operation is needed in `purpose`; the card shows them as separate "操作" and "说明" sections. ' +
      'Use `target` for the visible application, window, page, or widget. Do not perform the operation yourself. ' +
      'If the overall task needs several UI steps, split it into multiple sequential calls: one concrete user action per call (for example, open a menu, then choose an item, then fill a field, then submit). ' +
      'Do not bundle a multi-step workflow into one operation. Wait for each call\'s result before requesting the next step. ' +
      'After "完成操作", continue from the user\'s confirmation without repeating the action. ' +
      'After "操作失败", read the failure `reason` and adapt the instruction or diagnose the problem; do not repeat the same operation verbatim unless the user asks. ' +
      'After "拒绝执行", stop and do not retry the same operation unless the user explicitly asks again.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        operation: {
          type: 'string',
          description: 'The GUI steps the user should perform. Put only the steps here, with no purpose or background, such as "点击页面右上角的 Save 按钮" or "在搜索框中输入 DSH". For a multi-step task, make separate calls with one action each.',
        },
        purpose: {
          type: 'string',
          description: 'A short sentence explaining why this GUI operation is needed. Keep it brief; the card shows it separately in the explanation section.',
        },
        target: {
          type: 'string',
          description: 'The visible target: application, window, page, or widget name.',
        },
      },
      required: ['operation', 'purpose'],
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          status: {
            type: 'string',
            enum: ['completed', 'failed', 'rejected'],
            description: 'Whether the user reported the operation complete, reported that it failed, or refused it.',
          },
          operation: {
            type: 'string',
            description: 'The operation text that was requested.',
          },
          target: {
            type: 'string',
            description: 'The target text that was requested.',
          },
          reason: {
            type: 'string',
            description: 'When status is "failed", the failure reason the user entered; absent when the user gave none.',
          },
          message: {
            type: 'string',
            description: 'What the model should do next.',
          },
        },
        required: ['status', 'operation', 'target', 'message'],
      },
      render(_args, value) {
        return [{ type: 'text', text: JSON.stringify(value) }]
      },
    },
    async execute(args, exec) {
      const operation = clamp(optionalText(args.operation), MAX_OPERATION_CHARS)
      const target = clamp(optionalText(args.target) || 'GUI', MAX_TARGET_CHARS)
      const purpose = clamp(optionalText(args.purpose), MAX_PURPOSE_CHARS)
      if (operation.length === 0) {
        throw new Error('request_gui_operation requires a non-empty operation')
      }
      if (purpose.length === 0) {
        throw new Error('request_gui_operation requires a non-empty purpose')
      }

      const request = {
        questions: [questionFor(args)],
        signal: exec.signal,
      }
      if (exec.agent !== undefined) request.agent = exec.agent

      let answer
      try {
        // A blocking request must not carry `wait`.
        answer = await ctx.userQuestions.ask(request)
      } catch (error) {
        if (error !== null && typeof error === 'object' && error.code === 'ASK_CANCELLED') {
          return outcome('rejected', operation, target, '用户取消了本次 GUI 操作请求。不要自行执行它；如仍需要，先说明情况并等待用户明确指示。')
        }
        throw error
      }

      const chosen = chosenAnswer(answer)
      const selected = chosen?.selected ?? []
      const reason = chosen?.custom ?? ''

      if (selected.includes(COMPLETE_LABEL)) {
        return outcome(
          'completed',
          operation,
          target,
          '用户已确认完成该 GUI 操作。可以继续下一步；不要重复执行该操作。',
        )
      }
      if (selected.includes(FAIL_LABEL) || (selected.length === 0 && reason.length > 0)) {
        const message = reason.length > 0
          ? `用户尝试执行该 GUI 操作，但报告失败。失败原因：${reason}\n请根据失败原因调整操作说明或排查问题，不要直接重复同一操作；如仍需要，先征得用户同意。`
          : '用户尝试执行该 GUI 操作，但报告失败，且没有填写失败原因。请先询问用户具体情况，再决定下一步；不要直接重复同一操作。'
        return outcome('failed', operation, target, message, reason.length > 0 ? reason : undefined)
      }
      return outcome(
        'rejected',
        operation,
        target,
        '用户拒绝执行该 GUI 操作。不要自行执行它，也不要再次请求同一操作，除非用户明确改变决定。',
      )
    },
  })

  ctx.effect(() => unregister, 'gui-approval: tool')
}
