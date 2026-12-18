const key = 'sajo-studio-preferences';
const defaults = { accent: 'amber', latency: 'interactive', previewSteps: false, recordCountIn: false,
  keyboardPads: true, stopOnHide: false, mixerMeters: true, controlSize: 'compact', windowSize: 'standard' };
const choices = {
  accent: ['amber', 'lime', 'cyan', 'violet', 'rose'],
  latency: ['interactive', 'balanced', 'playback'],
  controlSize: ['compact', 'standard', 'large'],
  windowSize: ['compact', 'standard', 'large'],
};

export function connectPreferences($) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch { /* use defaults */ }
  const state = { ...defaults };
  for (const [name, fallback] of Object.entries(defaults)) {
    if (choices[name]?.includes(saved[name]) || (typeof fallback === 'boolean' && typeof saved[name] === 'boolean')) state[name] = saved[name];
  }
  function applyAccent() {
    document.documentElement.dataset.accent = state.accent;
    document.dispatchEvent(new Event('sajo:accent'));
    document.dispatchEvent(new Event('sajo:appearance'));
  }
  function set(name, value) {
    state[name] = value;
    const control = $('pref-' + name);
    if (control.type === 'checkbox') control.checked = value;
    else control.value = value;
    if (name === 'accent') applyAccent();
    if (name === 'controlSize' || name === 'windowSize') document.documentElement.dataset[name] = value;
    try { localStorage.setItem(key, JSON.stringify({ ...saved, ...state })); } catch { /* session only */ }
    document.dispatchEvent(new CustomEvent('sajo:preferences', { detail: name }));
  }
  for (const [name, value] of Object.entries(state)) {
    const control = $('pref-' + name);
    if (control.type === 'checkbox') control.checked = value;
    else control.value = value;
    control.addEventListener('change', () => set(name, control.type === 'checkbox' ? control.checked : control.value));
  }
  applyAccent();
  document.documentElement.dataset.controlSize = state.controlSize;
  document.documentElement.dataset.windowSize = state.windowSize;
  const menu = $('settings-menu');
  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { menu.open = false; menu.querySelector('summary').focus(); }
  });
  document.addEventListener('click', (event) => { if (menu.open && !menu.contains(event.target)) menu.open = false; });
  $('studio-settings').addEventListener('click', () => { menu.open = false; $('studio-settings-dialog').showModal(); });
  $('settings-interface').addEventListener('click', () => { menu.open = false; $('interface-size-dialog').showModal(); });
  $('studio-interface').addEventListener('click', () => { $('studio-settings-dialog').close(); $('interface-size-dialog').showModal(); });
  $('interface-size-reset').addEventListener('click', () => { set('controlSize', defaults.controlSize); set('windowSize', defaults.windowSize); });
  return state;
}
