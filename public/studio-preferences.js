const key = 'sajo-studio-preferences';
const defaults = { theme: 'light', accent: 'amber', latency: 'interactive', previewSteps: false, recordCountIn: false };
const choices = {
  theme: ['system', 'light', 'dark'], accent: ['amber', 'lime', 'cyan', 'violet', 'rose'],
  latency: ['interactive', 'balanced', 'playback'],
};

export function connectPreferences($) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch { /* use defaults */ }
  try {
    if (saved.theme === undefined && localStorage.getItem('sajo-theme') === 'dark') saved.theme = 'dark';
  } catch { /* use defaults */ }
  const state = { ...defaults };
  for (const [name, fallback] of Object.entries(defaults)) {
    if (choices[name]?.includes(saved[name]) || (typeof fallback === 'boolean' && typeof saved[name] === 'boolean')) state[name] = saved[name];
  }
  const media = matchMedia('(prefers-color-scheme: dark)');
  const theme = $('theme-toggle');
  function apply() {
    const dark = state.theme === 'dark' || (state.theme === 'system' && media.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.dataset.accent = state.accent;
    theme.textContent = dark ? 'Light mode' : 'Dark mode';
    theme.setAttribute('aria-pressed', String(dark));
    document.querySelector('meta[name="theme-color"]').content = dark ? '#262420' : '#eae1cf';
  }
  function set(name, value) {
    state[name] = value;
    const control = $('pref-' + name);
    if (control.type === 'checkbox') control.checked = value;
    else control.value = value;
    apply();
    try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* session only */ }
  }
  for (const [name, value] of Object.entries(state)) {
    const control = $('pref-' + name);
    if (control.type === 'checkbox') control.checked = value;
    else control.value = value;
    control.addEventListener('change', () => set(name, control.type === 'checkbox' ? control.checked : control.value));
  }
  apply();
  media.addEventListener('change', apply);
  theme.addEventListener('click', () => set('theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
  $('studio-settings').addEventListener('click', () => $('studio-settings-dialog').showModal());
  return state;
}
