const DEFAULTS = {
  steps: { width: 37, row: 38 },
  piano: { width: 46, row: 46 },
  slices: { width: 46, row: 46 },
  song: { width: 70, row: 56 },
};
const LIMITS = { width: [24, 128], row: [24, 96], height: [160, 1000] };
const bound = (number, [min, max]) => Math.max(min, Math.min(max, Math.round(number)));

// Kept independent of project data so resizing never changes notes or exports.
export function scaledSize(initial, distance, nextDistance) {
  const factor = distance > 0 ? nextDistance / distance : 1;
  return { width: bound(initial.width * factor, LIMITS.width), row: bound(initial.row * factor, LIMITS.row) };
}

export function connectSequenceZoom(root = document, storage) {
  if (!storage) try { storage = globalThis.localStorage; } catch { /* Session only. */ }
  for (const [mode, defaults] of Object.entries(DEFAULTS)) {
    const view = root.getElementById(mode + '-view');
    const panel = view.querySelector('[data-view-size]');
    const grid = view.querySelector('.seq-grid');
    const scroll = view.querySelector('.seq-scroll');
    const scrollbar = view.querySelector('[data-grid-scroll]');
    if (scrollbar) {
      const sync = () => {
        const max = Math.max(0, scroll.scrollWidth - scroll.clientWidth);
        scrollbar.max = max;
        scrollbar.value = scroll.scrollLeft;
        scrollbar.disabled = max === 0;
      };
      scrollbar.addEventListener('input', () => { scroll.scrollLeft = scrollbar.valueAsNumber; });
      scroll.addEventListener('scroll', sync, { passive: true });
      const observer = new ResizeObserver(sync);
      observer.observe(scroll);
      observer.observe(grid);
      sync();
    }
    const bars = panel.querySelector('[data-view-bars]');
    const beats = panel.querySelector('[data-view-beats]');
    const width = panel.querySelector('[data-size="width"]');
    const row = panel.querySelector('[data-size="row"]');
    const height = panel.querySelector('[data-size="height"]');
    const key = 'sajo-sequence-size-' + mode;
    let current = { ...defaults, height: null, bars: 1, beats: 0 };
    try {
      const saved = JSON.parse(storage.getItem(key) || 'null');
      if (saved && Number.isFinite(saved.width) && Number.isFinite(saved.row) &&
          (saved.height === null || Number.isFinite(saved.height))) {
        current = { width: bound(saved.width, LIMITS.width), row: bound(saved.row, LIMITS.row),
          height: saved.height === null ? null : bound(saved.height, LIMITS.height), bars: [1, 2, 4, 8].includes(saved.bars) ? saved.bars : 1, beats: [4, 8, 16, 18, 32, 64].includes(saved.beats) ? saved.beats : 0 };
      }
    } catch { /* Keep the default view if storage is unavailable. */ }

    function apply(save = true) {
      if (bars) { bars.value = current.bars; bars.disabled = Boolean(current.beats); }
      if (beats) beats.value = current.beats;
      grid.classList.toggle('is-sized', current.width !== defaults.width || current.row !== defaults.row);
      grid.style.setProperty('--seq-cell', current.width + 'px');
      grid.style.setProperty('--seq-row', current.row + 'px');
      if (current.height === null) scroll.style.removeProperty('max-height');
      else scroll.style.maxHeight = current.height + 'px';
      for (const input of [width, row, height]) {
        const value = current[input.dataset.size];
        input.value = value ?? 540;
        input.nextElementSibling.value = value === null ? 'Auto' : value + ' px';
        input.setAttribute('aria-valuetext', value === null ? 'Auto' : value + ' pixels');
      }
      if (save) try { storage.setItem(key, JSON.stringify(current)); } catch { /* Session only. */ }
    }

    for (const input of [width, row, height]) input.addEventListener('input', () => {
      current[input.dataset.size] = bound(Number(input.value), LIMITS[input.dataset.size]);
      apply();
    });
    bars?.addEventListener('change', () => {
      current.bars = [1, 2, 4, 8].includes(Number(bars.value)) ? Number(bars.value) : 1;
      apply();
      delete view.dataset.takeThrough;
      grid.dispatchEvent(new CustomEvent('sequence-bars-change', { bubbles: true }));
    });
    beats?.addEventListener('change', () => {
      current.beats = Number(beats.value);
      apply();
      delete view.dataset.takeThrough;
      grid.dispatchEvent(new CustomEvent('sequence-bars-change', { bubbles: true }));
    });
    panel.querySelector('[data-size-reset]').addEventListener('click', () => {
      current = { ...defaults, height: null, bars: 1, beats: 0 };
      apply();
      delete view.dataset.takeThrough;
      if (bars) grid.dispatchEvent(new CustomEvent('sequence-bars-change', { bubbles: true }));
    });
    apply(false);

    let pinch;
    let suppressClickUntil = 0;
    const midpoint = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
    const distance = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    scroll.addEventListener('touchstart', (event) => {
      if (pinch || event.touches.length !== 2) return;
      // Musical audition keys remain playable without their touch being consumed.
      if ([...event.touches].some((touch) => !touch.target.closest?.('.seq-grid .step, .seq-grid .song-clip, .seq-grid .step-index'))) return;
      const [a, b] = event.touches;
      const rect = scroll.getBoundingClientRect();
      const center = midpoint(a, b);
      const gutter = grid.querySelector('.seq-corner')?.getBoundingClientRect().width ?? 0;
      const ruler = mode === 'song' ? 26 : 53;
      pinch = { distance: distance(a, b), size: { ...current }, start: center,
        left: scroll.scrollLeft, top: scroll.scrollTop, rect, gutter, ruler };
      grid.dispatchEvent(new CustomEvent('sequence-zoom-cancel'));
      event.preventDefault();
    }, { passive: false });
    scroll.addEventListener('touchmove', (event) => {
      if (!pinch || event.touches.length < 2) return;
      event.preventDefault();
      const [a, b] = event.touches;
      const center = midpoint(a, b);
      const next = scaledSize(pinch.size, pinch.distance, distance(a, b));
      current = { ...current, ...next };
      apply(false);
      const x = Math.max(0, pinch.start.x - pinch.rect.left - pinch.gutter);
      const y = Math.max(0, pinch.start.y - pinch.rect.top - pinch.ruler);
      scroll.scrollLeft = (pinch.left + x) * next.width / pinch.size.width -
        Math.max(0, center.x - pinch.rect.left - pinch.gutter);
      scroll.scrollTop = (pinch.top + y) * next.row / pinch.size.row -
        Math.max(0, center.y - pinch.rect.top - pinch.ruler);
    }, { passive: false });
    const finish = (event) => {
      if (!pinch) return;
      event.preventDefault();
      if (event.touches.length) return;
      pinch = undefined;
      suppressClickUntil = performance.now() + 600;
      apply();
      grid.dispatchEvent(new CustomEvent('sequence-zoom-end'));
    };
    scroll.addEventListener('touchend', finish, { passive: false });
    scroll.addEventListener('touchcancel', finish, { passive: false });
    for (const type of ['pointerdown', 'pointermove', 'pointerup']) {
      scroll.addEventListener(type, (event) => {
        if (!pinch || event.pointerType !== 'touch') return;
        event.stopImmediatePropagation();
      }, true);
    }
    scroll.addEventListener('click', (event) => {
      if (event.detail && performance.now() < suppressClickUntil) {
        event.stopImmediatePropagation();
        event.preventDefault();
      }
    }, true);
  }
}
