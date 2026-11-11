/**
 * GUI operation request — Host half.
 *
 * Registers one model-facing tool, `request_gui_operation`. The tool asks the
 * human to perform exactly one concrete GUI action and blocks until the human
 * either marks it complete or rejects it. The AI does not perform the operation
 * itself; it receives the human's decision and continues from there.
 *
 * The presentation intent is the shipped `approval` intent, so the Web client
 * can reuse the shared approval card.
 */

export const name = 'gui-approval'

export const inject = ['tools', 'userQuestions']

/** Model-facing tool name. */
const TOOL_NAME = 'request_gui_operation'
/** Question id echoed by the answer and matched by the Client card. */
const QUESTION_ID = 'gui-approval'
/** Option label meaning the human finished the requested operation. */
const COMPLETE_LABEL = '完成操作'
/** Option label meaning the human will not perform it. */
const REJECT_LABEL = '拒绝执行'
const MAX_OPERATION_CHARS = 2_000
const MAX_TARGET_CHARS = 200
const MAX_DETAIL_CHARS = 4_000

/** Normalize one optional string argument. */
function optionalText(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** Clamp long model text so a card cannot grow without bound. */
function clamp(text, max) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** Build both locale variants of the card copy. */
function displayFor(operation, target, details) {
  const zhLines = [`目标：${target}`, `操作：${operation}`]
  const enLines = [`Target: ${target}`, `Operation: ${operation}`]
  if (details.length > 0) {
    zhLines.push(`说明：${details}`)
    enLines.push(`Details: ${details}`)
  }
  return {
    question: {
      en: 'Please perform this GUI operation',
      zh: '请完成这次 GUI 操作',
    },
    detail: {
      en: enLines.join('\n'),
      zh: zhLines.join('\n'),
    },
    approve: {
      en: 'Mark as complete',
      zh: COMPLETE_LABEL,
    },
  }
}

/** Build the single fixed-approval question for one requested operation. */
function questionFor(args) {
  const operation = clamp(optionalText(args.operation), MAX_OPERATION_CHARS)
  const target = clamp(optionalText(args.target) || 'GUI', MAX_TARGET_CHARS)
  const details = clamp(optionalText(args.details), MAX_DETAIL_CHARS)
  const fallbackDetail = [target, operation, details].filter((part) => part.length > 0).join('\n')
  return {
    id: QUESTION_ID,
    question: '请完成这次 GUI 操作',
    detail: fallbackDetail,
    options: [
      { label: COMPLETE_LABEL, description: '我已按上述要求完成操作' },
      { label: REJECT_LABEL, description: '我不执行这次操作' },
    ],
    intent: {
      kind: 'approval',
      approve: COMPLETE_LABEL,
      reject: REJECT_LABEL,
      subject: { name: target },
      display: displayFor(operation, target, details),
    },
  }
}

/** Read the chosen label out of an answer batch. */
function chosenLabel(answer) {
  const item = Array.isArray(answer?.answers)
    ? answer.answers.find((entry) => entry !== null && typeof entry === 'object' && entry.id === QUESTION_ID)
    : undefined
  if (item === undefined || !Array.isArray(item.selected) || item.selected.length !== 1) return undefined
  return item.selected[0]
}

/** Build the model-facing outcome. */
function outcome(status, operation, target, message) {
  return { status, operation, target, message }
}

/** Install the tool on the Host context. */
export function apply(ctx) {
  const unregister = ctx.tools.register({
    name: TOOL_NAME,
    description:
      'Ask the user to perform one concrete GUI operation. ' +
      'The call blocks until the user clicks "完成操作" to confirm the user finished it, or "拒绝执行" to refuse. ' +
      'Use it when the human, not you, must act in a visible browser or application UI—for example, click a button, type into a field, submit a form, or approve a dialog. ' +
      'Describe the exact action and target. Do not perform the operation yourself. ' +
      'After "完成操作", continue from the user\'s confirmation without repeating the action. After "拒绝执行", stop and do not retry the same operation unless the user explicitly asks again.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        operation: {
          type: 'string',
          description: 'The exact GUI operation the user should perform, such as "点击页面右上角的 Save 按钮" or "在搜索框中输入 DSH".',
        },
        target: {
          type: 'string',
          description: 'The visible target: application, window, page, or widget name.',
        },
        details: {
          type: 'string',
          description: 'Optional supporting detail that helps the user perform the operation, such as expected effect, constraints, or data involved.',
        },
      },
      required: ['operation'],
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          status: {
            type: 'string',
            enum: ['completed', 'rejected'],
            description: 'Whether the user reported the operation complete or refused it.',
          },
          operation: {
            type: 'string',
            description: 'The operation text that was requested.',
          },
          target: {
            type: 'string',
            description: 'The target text that was requested.',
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
      if (operation.length === 0) {
        throw new Error('request_gui_operation requires a non-empty operation')
      }

      const request = {
        questions: [questionFor(args)],
        signal: exec.signal,
      }
      if (exec.agent !== undefined) request.agent = exec.agent

      let answer
      try {
        // The approval intent is blocking by contract: it must not carry `wait`.
        answer = await ctx.userQuestions.ask(request)
      } catch (error) {
        if (error !== null && typeof error === 'object' && error.code === 'ASK_CANCELLED') {
          return outcome('rejected', operation, target, '用户取消了本次 GUI 操作请求。不要自行执行它；如仍需要，先说明情况并等待用户明确指示。')
        }
        throw error
      }

      if (chosenLabel(answer) === COMPLETE_LABEL) {
        return outcome(
          'completed',
          operation,
          target,
          '用户已确认完成该 GUI 操作。可以继续下一步；不要重复执行该操作。',
        )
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
