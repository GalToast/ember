/**
 * Modal focus-trap action extracted from App.svelte (#17 slice 2):
 * focuses the first focusable control on mount, traps Tab inside the node,
 * closes on Escape and restores focus via the optional restore callback.
 */
export function dialogFocus(node: HTMLElement, opts: { close: () => void; restore?: () => void } = { close: () => {} }) {
  const sel = 'button, [href], input, [tabindex]:not([tabindex="-1"])';
  const first = node.querySelector<HTMLElement>(sel);
  first?.focus();
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); opts.close(); opts.restore?.(); return; }
    if (e.key !== 'Tab') return;
    const items = [...node.querySelectorAll<HTMLElement>(sel)].filter((el) => !el.hasAttribute('disabled'));
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && (i <= 0)) { e.preventDefault(); items[items.length - 1].focus(); }
    else if (!e.shiftKey && (i === items.length - 1)) { e.preventDefault(); items[0].focus(); }
  };
  node.addEventListener('keydown', onKey);
  return { destroy() { node.removeEventListener('keydown', onKey); } };
}
