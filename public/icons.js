const shapes = {
  chop: '<path d="M3 4v5m0 6v5m9-16v5m0 6v5m9-16v5m0 6v5M2 12h20"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  wave: '<path d="M2 12h3l2-6 3 13 3-15 3 12 2-4h4"/>',
  steps: '<path d="M3 19v-4m6 4V9m6 10V5m6 14v-7"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  upload: '<path d="M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 16h8"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  edit: '<path d="m14 6 4 4m-13 9 1-4L17 4l4 4L10 19l-5 1z"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  undo: '<path d="M9 7 4 12l5 5M4 12h9a6 6 0 0 1 6 6"/>',
  redo: '<path d="m15 7 5 5-5 5m5-5h-9a6 6 0 0 0-6 6"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="3"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
  loop: '<path d="m17 2 4 4-4 4m4-4H6a3 3 0 0 0-3 3v2m4 11-4-4 4-4m-4 4h15a3 3 0 0 0 3-3v-2"/>',
  microphone: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M6 11v1a6 6 0 0 0 12 0v-1M12 18v3m-4 0h8"/>',
  record: '<circle cx="12" cy="12" r="6"/>',
  volume: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a5 5 0 0 1 0 6m2-9a9 9 0 0 1 0 12"/>',
  metronome: '<path d="m4 20 4-15h7l5 15zM10 16l8-7m-6 11v-4"/>',
  layers: '<path d="m12 4 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
  trash: '<path d="M4 7h16m-13 0 1 13h8l1-13M9 7V4h6v3m-5 4v5m4-5v5"/>',
  pointer: '<path d="m5 3 14 10-7 1-3 7z"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  moon: '<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
  fullscreen: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  unfullscreen: '<path d="M9 4v5H4m11-5v5h5M9 20v-5H4m11 5v-5h5"/>',
};

export function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + shapes[name] + '</svg>';
}
