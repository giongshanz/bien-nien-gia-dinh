// Runs before the first paint (a plain script, not a module): puts the remembered colours and the light
// of the room on the page, so that it never flashes in others. Without a choice it keeps index.html's.
try {
  const root = document.documentElement;
  const saved = JSON.parse(localStorage.getItem('fc:prefs') || '{}');
  const id = { tet: 'spring', darkroom: 'evening' }[saved.theme] || saved.theme;
  if (saved.chosen && ['spring', 'sunny', 'evening'].includes(id)) root.dataset.theme = id;
  root.dataset.room = location.pathname.slice((root.dataset.base || '').length).split('/').filter(Boolean)[0] || 'home';
} catch { /* nothing remembered */ }
