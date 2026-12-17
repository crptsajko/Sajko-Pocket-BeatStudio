export function bindDialogScroll() {
  for (const dialog of document.querySelectorAll('dialog')) {
    // Keep the indicator inside the dialog's own scroll container and top layer.
    const anchor = document.createElement('div');
    const track = document.createElement('span');
    const thumb = document.createElement('span');
    anchor.className = 'dialog-scroll-anchor';
    anchor.setAttribute('aria-hidden', 'true');
    track.className = 'dialog-scroll-track';
    track.hidden = true;
    track.append(thumb);
    anchor.append(track);
    dialog.prepend(anchor);

    let frame = 0;
    const refresh = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const { clientHeight, scrollHeight, scrollTop } = dialog;
        const range = scrollHeight - clientHeight;
        const length = Math.max(0, clientHeight - 24);
        const hidden = !dialog.open || range <= 1 || !length;
        if (track.hidden !== hidden) track.hidden = hidden;
        if (hidden) return;
        const size = Math.min(length, Math.max(24, length * clientHeight / scrollHeight));
        const offset = Math.max(0, Math.min(1, scrollTop / range)) * (length - size);
        track.style.height = length + 'px';
        thumb.style.height = size + 'px';
        thumb.style.transform = 'translateY(' + offset + 'px)';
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
