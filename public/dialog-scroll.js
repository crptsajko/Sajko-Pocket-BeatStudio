export function bindDialogScroll() {
  for (const dialog of document.querySelectorAll('dialog')) {
    let frame = 0;
    const refresh = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const { clientHeight, scrollHeight, scrollTop } = dialog;
        const range = scrollHeight - clientHeight;
        const visible = dialog.open && range > 1;
        dialog.classList.toggle('has-scroll-progress', visible);
        if (!visible) return;
        const rect = dialog.getBoundingClientRect();
        const length = clientHeight - 24;
        const thumb = Math.min(length, Math.max(20, length * clientHeight / scrollHeight));
        const offset = Math.max(0, Math.min(1, scrollTop / range)) * (length - thumb);
        for (const [name, value] of Object.entries({
          top: rect.top + 12, left: rect.right - 8, length, start: offset, end: offset + thumb,
        })) dialog.style.setProperty('--dialog-scroll-' + name, value + 'px');
      });
    };
    new ResizeObserver(refresh).observe(dialog);
    new MutationObserver(refresh).observe(dialog, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ['open', 'hidden'],
    });
    dialog.addEventListener('scroll', refresh, { passive: true });
    window.addEventListener('resize', refresh);
    window.visualViewport?.addEventListener('resize', refresh);
  }
}
