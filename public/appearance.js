const themes = {
  light: 'Light · Porcelain', dark: 'Dark · Graphite',
  slate: 'Blue Slate', pine: 'Smoked Pine', plum: 'Dusty Plum', sand: 'Warm Sand',
};
const colors = {
  background: 'Page', case: 'Chassis', panel: 'Panels', inset: 'Recessed surfaces',
  well: 'Step cells', line: 'Borders', text: 'Text', muted: 'Secondary text',
  button: 'Controls', 'button-hover': 'Control hover', selected: 'Selection',
  accent: 'Accent', 'accent-ink': 'Text on accent', 'accent-edge': 'Accent outline',
  'pad-surface': 'Loaded pads', 'pad-ink': 'Pad text', 'pad-empty': 'Empty pads',
  display: 'Pad display', 'display-ink': 'Display text', 'scope': 'Waveform / FX screen',
  'scope-grid': 'Graph grid', 'scope-ink': 'Graph labels', 'scope-trace': 'FX curve',
  'pad-1': 'Pad row 1', 'pad-2': 'Pad row 2', 'pad-3': 'Pad row 3', 'pad-4': 'Pad row 4',
  danger: 'Record / error', 'danger-ink': 'Text on record', 'piano-white': 'White piano keys',
  'piano-black': 'Black piano keys',
};
const presetExists = (id) => Object.hasOwn(themes, id);

export const padInk = (pad) => '--pad-' + (1 + Math.floor(pad % 16 / 4));
export function themeColors(element = document.documentElement) {
  const css = getComputedStyle(element);
  return (key) => css.getPropertyValue('--' + key).trim();
}

export function connectAppearance() {
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const dialog = $('appearance');
  const select = $('appearance-preset');
  const quick = $('theme-toggle');
  const overrides = {};
  let preset = 'light';
  try {
    const stored = localStorage.getItem('sajo-theme');
    if (presetExists(stored)) preset = stored;
    const saved = JSON.parse(localStorage.getItem('sajo-palette'));
    for (const id of Object.keys(themes)) {
      const entries = Object.entries(saved?.[id] ?? {});
      overrides[id] = Object.fromEntries(entries.filter(([key, value]) =>
        Object.hasOwn(colors, key) && typeof value === 'string' && /^#[a-f\d]{6}$/i.test(value)));
    }
  } catch { /* Keep the default palette if storage is unavailable. */ }

  function apply() {
    root.dataset.theme = preset;
    for (const key of Object.keys(colors)) {
      const value = overrides[preset]?.[key];
      if (value) root.style.setProperty('--' + key, value);
      else root.style.removeProperty('--' + key);
    }
    select.value = preset;
    quick.textContent = preset === 'dark' ? 'Light mode' : 'Dark mode';
    quick.setAttribute('aria-pressed', preset === 'dark');
    document.querySelector('meta[name="theme-color"]').content = themeColors()('background');
    document.dispatchEvent(new Event('sajo:appearance'));
  }

  function save() {
    try {
      localStorage.setItem('sajo-theme', preset);
      localStorage.setItem('sajo-palette', JSON.stringify(overrides));
    } catch { /* Changes still apply for this session. */ }
  }

  const fields = [];
  for (const [key, title] of Object.entries(colors)) {
    const row = document.createElement('div');
    row.className = 'palette-row';
    const label = document.createElement('label');
    label.textContent = title;
    label.htmlFor = 'palette-' + key;
    const swatch = document.createElement('input');
    swatch.type = 'color';
    swatch.setAttribute('aria-label', title + ' color picker');
    const hex = document.createElement('input');
    hex.id = label.htmlFor;
    hex.type = 'text';
    hex.maxLength = 7;
    hex.spellcheck = false;
    hex.autocomplete = 'off';
    hex.pattern = '#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})';
    hex.title = 'Enter a 3 or 6 digit HEX color';
    function update(value) {
      (overrides[preset] ??= {})[key] = value;
      swatch.value = hex.value = value;
      apply();
      save();
    }
    swatch.addEventListener('input', () => update(swatch.value));
    hex.addEventListener('change', () => {
      let code = hex.value.trim().replace(/^#/, '');
      if (!/^(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(code)) {
        hex.reportValidity();
        return;
      }
      if (code.length === 3) code = [...code].map((char) => char + char).join('');
      update('#' + code.toLowerCase());
    });
    hex.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        hex.blur();
      }
    });
    row.append(label, swatch, hex);
    $('appearance-palette').append(row);
    fields.push({ key, swatch, hex });
  }

  function syncFields() {
    const read = themeColors();
    for (const { key, swatch, hex } of fields) swatch.value = hex.value = read(key);
  }

  select.replaceChildren(...Object.entries(themes).map(([id, name]) => new Option(name, id)));
  select.addEventListener('change', () => { preset = select.value; apply(); syncFields(); save(); });
  quick.addEventListener('click', () => { preset = preset === 'dark' ? 'light' : 'dark'; apply(); save(); });
  $('appearance-reset').addEventListener('click', () => { delete overrides[preset]; apply(); syncFields(); save(); });
  $('appearance-open').addEventListener('click', () => { syncFields(); dialog.showModal(); });
  apply();
}
