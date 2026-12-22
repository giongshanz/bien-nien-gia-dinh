// Runs before the first paint (a plain script, not a module): puts the remembered theme on the page
// so that it never flashes in the other light. Without a choice, the page keeps Tết (index.html).
try {
  const saved = JSON.parse(localStorage.getItem('fc:prefs') || '{}');
  if (saved.theme === 'darkroom' && saved.chosen) document.documentElement.dataset.theme = 'darkroom';
} catch { /* nothing remembered */ }
