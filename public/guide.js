const storageKey = 'sajo-guide-language';

export function connectGuide(root = document, storage) {
  if (storage === undefined) {
    try { storage = globalThis.localStorage; } catch { /* use English for this session */ }
  }
  const $ = (id) => root.getElementById(id);
  const panels = { en: $('guide-en'), pl: $('guide-pl') };
  const buttons = { en: $('guide-language-en'), pl: $('guide-language-pl') };
  let language = 'en';
  let saved;
  try { saved = storage?.getItem(storageKey); } catch { /* use English */ }

  function select(next, remember = true) {
    next = next === 'pl' ? 'pl' : 'en';
    if (next !== language) {
      const previous = panels[language].querySelectorAll('details');
      panels[next].querySelectorAll('details').forEach((section, index) => {
        if (previous[index]) section.open = previous[index].open;
      });
    }
    language = next;
    for (const code of ['en', 'pl']) {
      panels[code].hidden = code !== language;
      buttons[code].setAttribute('aria-pressed', String(code === language));
    }
    $('tutorial-title').textContent = language === 'pl' ? 'Przewodnik' : 'Guide';
    $('guide-close').textContent = language === 'pl' ? 'Zamknij' : 'Close';
    $('guide-close-icon').setAttribute('aria-label', language === 'pl' ? 'Zamknij przewodnik' : 'Close guide');
    for (const id of ['tutorial-title', 'guide-close', 'guide-close-icon']) $(id).lang = language;
    if (remember) try { storage?.setItem(storageKey, language); } catch { /* session only */ }
  }
  for (const code of ['en', 'pl']) buttons[code].addEventListener('click', () => select(code));
  $('tutorial-open').addEventListener('click', () => $('tutorial').showModal());
  select(saved, false);
}
