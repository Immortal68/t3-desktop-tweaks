// Self-contained so the exact runtime tested in Node can be embedded in the bundle.
export function createContextIndicator(React, jsx, useLocale, Tooltip) {
  const Context = React.createContext(undefined);
  const labels = {
    en: { title: 'Context window', used: 'Used', max: 'Limit', percent: 'Usage', remaining: 'Remaining', compact: 'Auto-compaction threshold', waiting: 'Waiting for context usage from the first reply' },
    zh: { title: '\u4e0a\u4e0b\u6587\u7a97\u53e3', used: '\u5df2\u7528', max: '\u4e0a\u9650', percent: '\u5360\u7528', remaining: '\u5269\u4f59', compact: '\u81ea\u52a8\u538b\u7f29\u9608\u503c', waiting: '\u7b49\u5f85\u672c\u4f1a\u8bdd\u9996\u4e2a\u56de\u590d\u4e0a\u62a5\u4e0a\u4e0b\u6587\u7528\u91cf' },
  };
  const finite = (n) => Number.isFinite(n) && n >= 0;
  const clamp = (n) => Math.max(0, Math.min(100, n));
  const colors = { normal: 'currentColor', warning: '#f59e0b', critical: '#ef4444' };

  function compactNumber(n) {
    if (n < 999.95) return String(Math.round(n));
    for (const [base, suffix, cutoff] of [[1e12, 'T', .995], [1e9, 'B', .995], [1e6, 'M', .9995], [1e3, 'k', .99995]]) {
      if (n >= base * cutoff) return `${Number((n / base).toPrecision(base >= 1e6 ? 2 : 3))}${suffix}`;
    }
  }

  function percentageText(n) {
    if (n > 0 && n < 1) return '<1%';
    if (n < 10 || n >= 99 && n < 100) return `${Math.min(99.9, Number(n.toFixed(1)))}%`;
    return `${Math.floor(n)}%`;
  }

  function describe(usage, locale = 'en') {
    const l = /^zh(?:[-_]|$)/i.test(locale) ? labels.zh : labels.en;
    const number = new Intl.NumberFormat(l === labels.zh ? 'zh-CN' : 'en-US', { maximumFractionDigits: 0 });
    const tokens = (n) => `${number.format(n)} tokens`;
    const used = usage?.usedTokens;
    if (!finite(used)) {
      return { text: '--', percent: null, color: colors.normal, title: l.title, rows: [], waiting: l.waiting };
    }
    const max = finite(usage.maxTokens) && usage.maxTokens > 0 ? usage.maxTokens : null;
    const percent = max === null ? null : clamp(finite(usage.usedPercentage) ? usage.usedPercentage : used / max * 100);
    const compact = usage.autoCompactThreshold;
    const rows = [[l.used, tokens(used)]];
    let text = compactNumber(used);
    if (max !== null) {
      text += ` / ${compactNumber(max)} \u00b7 ${percentageText(percent)}`;
      rows.push([l.max, tokens(max)], [l.percent, percentageText(percent)], [l.remaining, tokens(finite(usage.remainingTokens) ? usage.remainingTokens : Math.max(0, max - used))]);
    }
    if (finite(compact) && compact > 0) rows.push([l.compact, tokens(compact)]);
    const color = percent >= 90 ? colors.critical : percent >= 70 ? colors.warning : colors.normal;
    return { text, percent, color, title: l.title, rows, waiting: null };
  }

  const ringStyle = { display: 'block', flex: '0 0 14px' };
  const pillStyle = { display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0, maxWidth: '100%', padding: '2px 3px', borderRadius: 4, fontSize: 11, lineHeight: '16px', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
  const textStyle = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' };

  function ring(percent, color) {
    const circle = { cx: 7, cy: 7, r: 5, fill: 'none', strokeWidth: 2 };
    return jsx('svg', { width: 14, height: 14, viewBox: '0 0 14 14', 'aria-hidden': true, style: ringStyle, children: [
      jsx('circle', { ...circle, stroke: 'currentColor', opacity: .28 }, 'track'),
      percent > 0 && jsx('circle', { ...circle, stroke: color, pathLength: 100, strokeDasharray: `${percent} 100`, transform: 'rotate(-90 7 7)' }, 'progress'),
    ] });
  }

  class Boundary extends React.Component {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    render() {
      return this.state.failed
        ? jsx('span', { title: 'Context window', 'aria-label': 'Context window: --', className: 'text-muted-foreground', style: pillStyle, children: [ring(null, colors.normal), '--'] })
        : this.props.children;
    }
  }

  function Readout() {
    const usage = React.useContext(Context);
    const locale = useLocale();
    if (usage === undefined) return null;
    const vm = describe(usage, locale);
    const trigger = jsx('button', {
      type: 'button', className: 'text-muted-foreground hover:text-foreground transition-colors cursor-default', style: pillStyle, 'data-t3-context-indicator': '',
      'aria-label': vm.waiting ? `${vm.title}: ${vm.waiting}` : `${vm.title}: ${vm.text}`,
      // Avoid moving focus away from the editor on mouse interaction, not keyboard navigation.
      onMouseDown: (event) => event.preventDefault(),
    });
    const triggerChildren = [ring(vm.percent, vm.color), jsx('span', { style: textStyle, children: vm.text }, 'value')];
    const content = jsx('div', { style: { minWidth: 145, fontVariantNumeric: 'tabular-nums' }, children: [
      jsx('div', { style: { fontWeight: 600, marginBottom: 4 }, children: vm.title }, 'heading'),
      vm.waiting ?? jsx('dl', { style: { display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 12, rowGap: 2 }, children: vm.rows.flatMap(([label, value]) => [
        jsx('dt', { className: 'text-muted-foreground', children: label }, `${label}-label`),
        jsx('dd', { style: { textAlign: 'end', margin: 0 }, children: value }, `${label}-value`),
      ]) }, 'usage'),
    ] });
    return jsx(Tooltip.Root, { children: [
      jsx(Tooltip.Trigger, { render: trigger, children: triggerChildren }, 'trigger'),
      jsx(Tooltip.Content, { side: 'top', sideOffset: 6, className: 'border-border shadow-md', children: content }, 'tooltip'),
    ] });
  }

  function Slot({ mobileOnly = false, collapsed = false }) {
    return jsx('span', {
      className: mobileOnly ? 'sm:hidden' : undefined,
      // The existing Composer focus handler leaves collapsed controls in place.
      'data-chat-composer-collapsed-controls': collapsed ? 'true' : undefined,
      style: { minWidth: 20, flex: '0 1 auto' }, children: jsx(Boundary, { children: jsx(Readout, {}) }),
    });
  }

  return { Context, Slot, describe };
}
