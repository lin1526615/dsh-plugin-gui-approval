/**
 * GUI operation request — Client half.
 *
 * Elects a higher-priority composer presentation for the Host tool's fixed
 * `approval` question. The presentation is the shared approval card from
 * `@deepseek-ai/dsh-client-ui-approval`, with the operation's own copy and the
 * two caller-owned outcomes: the user reports it complete or rejects it.
 */
window.__ModuleLoader__.load({
  id: '@local/gui-approval',
  factory() {
    const NS = 'guiApproval';
    const QUESTION_ID = 'gui-approval';

    const zh = {
      approve: '完成操作',
      reject: '拒绝执行',
    };
    const en = {
      approve: 'Mark as complete',
      reject: 'Reject',
    };

    /**
     * Select only the fixed question this bundle's tool emits. Other pending
     * questions, plan reviews, and approval requests keep their own renderers.
     */
    function selectGuiApproval(pending) {
      if (pending === null || pending === undefined || pending.kind !== 'question') return null;
      if (!Array.isArray(pending.questions) || pending.questions.length !== 1) return null;
      const item = pending.questions[0];
      if (item === null || typeof item !== 'object' || item.id !== QUESTION_ID) return null;
      if (item.intent === null || typeof item.intent !== 'object' || item.intent.kind !== 'approval') return null;
      return { pending, item, intent: item.intent };
    }

    /**
     * Render the shared approval card. Answer labels come from the intent and
     * stay stable answer values; the buttons show localized display copy. The
     * card reports that the human finished the operation, or that they refuse.
     */
    function GuiApproval(props) {
      const { pending, item, intent } = props.matched;
      const display = intent.display;
      const t = props.t;

      const answer = (label) => pending.answer({
        answers: [{ id: item.id, selected: [label] }],
      });

      const title = display?.question === undefined
        ? item.question
        : props.resolveText(display.question);
      const description = display?.detail === undefined
        ? item.detail
        : props.resolveText(display.detail);
      const allowLabel = display?.approve === undefined
        ? t('approve')
        : props.resolveText(display.approve);

      return props.renderFactorySlot('conversation.approval.card', {
        requestKey: pending.key,
        title,
        ...(description === undefined ? {} : { description }),
        ...(intent.subject === undefined ? {} : { subject: intent.subject }),
        allowLabel,
        canAnswer: () => pending.snapshot().channel !== 'none' && !pending.snapshot().closed,
        onAllow: () => answer(intent.approve),
        onReject: () => answer(intent.reject),
      });
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'gui-approval: copy');

        ctx.slots.inject('conversation.composer', () => ctx.slots.register(
          {
            name: 'conversation.composer',
            priority: -1,
            locale: NS,
            select: ({ pendingInteraction }) => selectGuiApproval(pendingInteraction),
            inject: () => ({ resolveText: (text) => ctx.locale.resolveText(text) }),
          },
          GuiApproval,
        ));
      },
    };
  },
});
