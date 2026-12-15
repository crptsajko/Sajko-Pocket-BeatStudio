const key = 'sajo-studio-preferences';
const defaults = { accent: 'amber', latency: 'interactive', previewSteps: false, recordCountIn: false };
const choices = {
  accent: ['amber', 'lime', 'cyan', 'violet', 'rose'],
  latency: ['interactive', 'balanced', 'playback'],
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
    try { localStorage.setItem(key, JSON.stringify({ ...saved, ...state })); } catch { /* session only */ }
  }
  for (const [name, value] of Object.entries(state)) {
    const control = $('pref-' + name);
    if (control.type === 'checkbox') control.checked = value;
    else control.value = value;
    control.addEventListener('change', () => set(name, control.type === 'checkbox' ? control.checked : control.value));
  }
  applyAccent();
  $('studio-settings').addEventListener('click', () => $('studio-settings-dialog').showModal());
  return state;
}
