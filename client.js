/**
 * GUI operation request — Client half.
 *
 * Elects the composer seat for this bundle's fixed question and renders one
 * card with three outcomes: the user reports the operation complete, reports
 * that it failed (with an optional typed reason), or rejects it. The failure
 * reason travels back to the Host as the answer's free-text `custom` field.
 *
 * The card is self-contained: the approval intent cannot carry a third action
 * or free text, so the Host asks a plain question and this entry owns its
 * presentation instead of delegating to the shared approval card.
 */
window.__ModuleLoader__.load({
  id: '@local/gui-approval',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'guiApproval';
    const QUESTION_ID = 'gui-approval';
    /** Answer values; they must match the Host's option labels verbatim. */
    const COMPLETE_LABEL = '完成操作';
    const FAIL_LABEL = '操作失败';
    const REJECT_LABEL = '拒绝执行';

    const zh = {
      approve: '完成操作',
      fail: '操作失败',
      reject: '拒绝执行',
      waiting: '等待操作结果',
      reasonLabel: '失败原因',
      reasonPlaceholder: '请简述失败原因，例如：按钮不可点击、找不到控件、页面报错……',
      reasonHint: '原因会一并返回给 AI，便于它调整下一步操作。',
      submitFailure: '提交失败原因',
      cancelFailure: '取消',
    };
    const en = {
      approve: 'Mark as complete',
      fail: 'Report failure',
      reject: 'Reject',
      waiting: 'Waiting for the operation result',
      reasonLabel: 'Failure reason',
      reasonPlaceholder: 'Briefly describe the failure, such as a disabled button, a missing control, or an error page…',
      reasonHint: 'The reason is returned to the AI so it can adjust the next step.',
      submitFailure: 'Send failure reason',
      cancelFailure: 'Cancel',
    };

    const CSS_TAG_ID = '@local/gui-approval/ComposerCard.css';
    const CSS = `
.ga-root{display:flex;flex-direction:column;align-items:center;padding:8px calc(var(--dsh-composer-side-clearance) + 16px) 12px}
.ga-card{box-sizing:border-box;width:100%;max-width:var(--dsh-chat-content-width);max-height:min(70vh,560px);display:flex;flex-direction:column;overflow:hidden;border:1px solid var(--dsw-alias-state-warn-secondary);border-radius:var(--dsw-radius-xl);background:var(--dsw-specific-input-major);box-shadow:var(--dsw-shadow-lv2);color:var(--dsw-alias-label-primary)}
.ga-card *{box-sizing:border-box}
.ga-strip{flex:none;display:flex;align-items:center;gap:8px;padding:10px 16px;background:var(--dsw-alias-state-warn-tertiary);color:var(--dsw-alias-state-warn-primary);font-size:13px;line-height:18px}
.ga-dot{flex:none;width:8px;height:8px;border-radius:50%;background:currentColor}
.ga-body{min-height:0;display:flex;flex-direction:column;gap:6px;padding:12px 16px 0;overflow-y:auto;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2)}
.ga-title{font-size:15px;font-weight:500;line-height:24px}
.ga-desc{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;overflow-wrap:anywhere}
.ga-failure{display:flex;flex-direction:column;gap:6px;margin-top:6px}
.ga-label{font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.ga-textarea{width:100%;min-height:64px;resize:vertical;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px}
.ga-textarea::placeholder{color:var(--dsw-alias-label-tertiary)}
.ga-textarea:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-1px;border-color:transparent}
.ga-hint{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.ga-actions{flex:none;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;padding:14px 16px}
.ga-btn{height:32px;padding:0 14px;border:1px solid transparent;border-radius:var(--dsw-radius-md,8px);font:inherit;font-size:13px;line-height:20px;cursor:pointer;white-space:nowrap}
.ga-btn:disabled{opacity:.5;cursor:not-allowed}
.ga-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.ga-btn--primary{background:var(--dsw-alias-brand-primary);color:#fff}
.ga-btn--outline{background:transparent;border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.ga-btn--danger{background:transparent;border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-state-error-primary)}
@media (hover:hover){
.ga-btn--primary:hover:not(:disabled){filter:brightness(1.08)}
.ga-btn--outline:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.ga-btn--danger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger);border-color:transparent}
}`;

    if (typeof document !== 'undefined' && document.querySelector(`style[data-plugin-css=${JSON.stringify(CSS_TAG_ID)}]`) === null) {
      const tag = document.createElement('style');
      tag.dataset.plugin = '@local/gui-approval';
      tag.dataset.pluginCss = CSS_TAG_ID;
      tag.textContent = CSS;
      document.head.appendChild(tag);
    }

    /**
     * Select only the fixed question this bundle's tool emits. Other pending
     * questions, approvals, and plan reviews keep their own renderers.
     */
    function selectGuiApproval(pending) {
      if (pending === null || pending === undefined || pending.kind !== 'question') return null;
      if (!Array.isArray(pending.questions) || pending.questions.length !== 1) return null;
      const item = pending.questions[0];
      if (item === null || typeof item !== 'object' || item.id !== QUESTION_ID) return null;
      return { pending, item };
    }

    /**
     * Render the three-outcome card. The card reports the human finished the
     * operation, that the attempt failed with an optional reason, or that they
     * refuse it. The reason is sent as the answer's free-text `custom` field.
     */
    function GuiApproval(props) {
      const { pending, item } = props.matched;
      const t = props.t;
      const [phase, setPhase] = React.useState('idle');
      const [reason, setReason] = React.useState('');
      const [answered, setAnswered] = React.useState(false);
      const waiting = React.useRef(false);
      const active = React.useRef(true);
      const inputRef = React.useRef(null);

      React.useEffect(() => {
        active.current = true;
        return () => { active.current = false; };
      }, []);

      React.useEffect(() => {
        if (phase === 'failure' && inputRef.current !== null) inputRef.current.focus();
      }, [phase]);

      const canAnswer = () => {
        const snapshot = pending.snapshot();
        return snapshot.channel !== 'none' && !snapshot.closed;
      };

      const send = (answerItem) => {
        if (waiting.current || !canAnswer()) return;
        waiting.current = true;
        setAnswered(true);
        pending.answer({ answers: [{ id: item.id, ...answerItem }] }).catch(() => {
          if (!active.current || !canAnswer()) return;
          waiting.current = false;
          setAnswered(false);
        });
      };

      const complete = () => send({ selected: [COMPLETE_LABEL] });
      const reject = () => send({ selected: [REJECT_LABEL] });
      const failure = (text) => send({ selected: [FAIL_LABEL], custom: text });

      const reasonText = reason.trim();
      const submitFailure = () => {
        if (reasonText.length === 0) return;
        failure(reasonText);
      };

      const keydown = (event) => {
        if (!event.currentTarget.contains(document.activeElement)) return;
        if (phase === 'failure') {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setPhase('idle');
            return;
          }
          if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            submitFailure();
          }
          return;
        }
        if (event.defaultPrevented) return;
        const element = event.target;
        if (element.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]') !== null) return;
        if (event.key !== 'Enter' && event.key !== 'Escape') return;
        if (event.key === 'Enter' && element.closest('button, a[href], [role="button"]') !== null) return;
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Enter') complete();
        else reject();
      };

      const button = (label, variant, onClick, disabled) => h('button', {
        type: 'button',
        className: `ga-btn ga-btn--${variant}`,
        disabled: answered || disabled === true,
        onClick,
      }, label);

      return h('div', {
        className: 'ga-root',
        'data-gui-approval-key': pending.key,
        'aria-busy': answered,
        onKeyDown: keydown,
      }, h('div', {
        className: 'ga-card',
        role: 'group',
        'aria-label': item.question,
      }, [
        h('div', { className: 'ga-strip', key: 'strip' }, [
          h('span', { className: 'ga-dot', key: 'dot' }),
          t('waiting'),
        ]),
        h('div', { className: 'ga-body', key: 'body' }, [
          h('div', { className: 'ga-title', key: 'title' }, item.question),
          item.detail === undefined ? null : h('p', { className: 'ga-desc', key: 'desc' }, item.detail),
          phase === 'failure' ? h('div', { className: 'ga-failure', key: 'failure' }, [
            h('label', { className: 'ga-label', htmlFor: 'ga-failure-reason', key: 'label' }, t('reasonLabel')),
            h('textarea', {
              id: 'ga-failure-reason',
              key: 'input',
              ref: inputRef,
              className: 'ga-textarea',
              rows: 3,
              value: reason,
              placeholder: t('reasonPlaceholder'),
              disabled: answered,
              onChange: (event) => setReason(event.target.value),
            }),
            h('div', { className: 'ga-hint', key: 'hint' }, t('reasonHint')),
          ]) : null,
        ]),
        phase === 'failure'
          ? h('div', { className: 'ga-actions', key: 'actions' }, [
              button(t('cancelFailure'), 'outline', () => setPhase('idle'), false),
              button(t('submitFailure'), 'primary', submitFailure, reasonText.length === 0),
            ])
          : h('div', { className: 'ga-actions', key: 'actions' }, [
              button(t('reject'), 'danger', reject, false),
              button(t('fail'), 'outline', () => setPhase('failure'), false),
              button(t('approve'), 'primary', complete, false),
            ]),
      ]));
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
          },
          GuiApproval,
        ));
      },
    };
  },
});
