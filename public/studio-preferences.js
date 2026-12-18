const key = 'sajo-studio-preferences';
const defaults = { accent: 'amber', latency: 'interactive', previewSteps: false, recordCountIn: false,
  keyboardPads: true, stopOnHide: false, mixerMeters: true, iconSize: 90, buttonSize: 90, padSize: 100, windowSize: 100 };
const choices = {
  accent: ['amber', 'lime', 'cyan', 'violet', 'rose'],
  latency: ['interactive', 'balanced', 'playback'],
};
const sizes = { iconSize: [70, 130], buttonSize: [70, 130], padSize: [70, 140], windowSize: [75, 125] };
const legacyControls = { compact: 90, standard: 100, large: 115 };
const legacyWindows = { compact: 85, standard: 100, large: 115 };

export function connectPreferences($) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch { /* use defaults */ }
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    saved = { ...saved };
    if (saved.buttonSize === undefined) saved.buttonSize = legacyControls[saved.controlSize];
    if (saved.iconSize === undefined) saved.iconSize = legacyControls[saved.controlSize];
    if (typeof saved.windowSize === 'string') saved.windowSize = legacyWindows[saved.windowSize];
  } else saved = {};
  const state = { ...defaults };
  for (const [name, fallback] of Object.entries(defaults)) {
    if (choices[name]?.includes(saved[name]) || (typeof fallback === 'boolean' && typeof saved[name] === 'boolean') || (sizes[name] && Number.isInteger(saved[name]) && saved[name] >= sizes[name][0] && saved[name] <= sizes[name][1])) state[name] = saved[name];
  }
  function applyAccent() {
    document.documentElement.dataset.accent = state.accent;
    document.dispatchEvent(new Event('sajo:accent'));
    document.dispatchEvent(new Event('sajo:appearance'));
  }
  function applySize(name) {
    const value = state[name];
    document.documentElement.style.setProperty('--icon-button-scale', state.iconSize / state.buttonSize);
    document.documentElement.style.setProperty('--' + name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase()) + '-scale', value / 100);
    $('size-' + name).textContent = value + '%';
    $('pref-' + name).setAttribute('aria-valuetext', value + '%');
  }
  function set(name, value) {
    state[name] = value;
    const control = $('pref-' + name);
    if (control.type === 'checkbox') control.checked = value;
    else control.value = value;
    if (name === 'accent') applyAccent();
    if (sizes[name]) applySize(name);
    try { localStorage.setItem(key, JSON.stringify({ ...saved, ...state })); } catch { /* session only */ }
    document.dispatchEvent(new CustomEvent('sajo:preferences', { detail: name }));
  }
  for (const [name, value] of Object.entries(state)) {
    const control = $('pref-' + name);
    if (control.type === 'checkbox') control.checked = value;
    else control.value = value;
    control.addEventListener(sizes[name] ? 'input' : 'change', () => set(name, sizes[name] ? Number(control.value) : control.type === 'checkbox' ? control.checked : control.value));
  }
  applyAccent();
  for (const name of Object.keys(sizes)) applySize(name);
  const menu = $('settings-menu');
  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { menu.open = false; menu.querySelector('summary').focus(); }
  });
  document.addEventListener('click', (event) => { if (menu.open && !menu.contains(event.target)) menu.open = false; });
  $('studio-settings').addEventListener('click', () => { menu.open = false; $('studio-settings-dialog').showModal(); });
  $('settings-interface').addEventListener('click', () => { menu.open = false; $('interface-size-dialog').showModal(); });
  $('studio-interface').addEventListener('click', () => { $('studio-settings-dialog').close(); $('interface-size-dialog').showModal(); });
  $('interface-size-reset').addEventListener('click', () => { for (const name of Object.keys(sizes)) set(name, defaults[name]); });
  return state;
}
