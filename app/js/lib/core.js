// Rendering, API access and routing: the small foundation the interface stands on.

import { h } from 'preact';
import htm from 'htm';
import { signal, effect } from '@preact/signals';

/** Where the app lives: '' on this computer, '/some-folder' when the sample is published online. */
export const BASE = document.documentElement.dataset.base || '';
const based = (to) => (BASE && to.startsWith('/') && to !== BASE && !to.startsWith(`${BASE}/`) ? BASE + to : to);

export const html = htm.bind(BASE
  ? (type, props, ...children) => h(type, type === 'a' && props?.href ? { ...props, href: based(props.href) } : props, ...children)
  : h);

// ---- API ------------------------------------------------------------------------------------

export class ApiError extends Error {}

async function request(method, url, body, { raw = false, type } = {}) {
  const headers = { 'x-chronicle': '1' };
  let payload;
  if (raw) {
    payload = body;
    headers['content-type'] = type || 'application/octet-stream';
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    headers['content-type'] = 'application/json';
  }
  const res = await fetch(url, { method, headers: method === 'GET' ? {} : headers, body: payload, redirect: 'manual' });
  // Only the family's website ever redirects: to its sign-in page, after a long absence.
  if (res.type === 'opaqueredirect') throw new ApiError('You have been signed out. Reload the page to sign in again.');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body) => request('POST', url, body ?? {}),
  patch: (url, body) => request('PATCH', url, body ?? {}),
  del: (url) => request('DELETE', url, {}),
  upload: (url, blob, type) => request('POST', url, blob, { raw: true, type }),
};

// ---- routing --------------------------------------------------------------------------------

function parse() {
  const u = new URL(location.href);
  const path = u.pathname.slice(BASE.length) || '/';
  return { path, parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: Object.fromEntries(u.searchParams), key: u.pathname + u.search };
}

/** The room an address belongs to: 'home', 'journey', 'people'… */
export const roomOf = (path) => path.split('/').filter(Boolean)[0] || 'home';

export const route = signal(parse());
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const nextFrame = () => new Promise((r) => setTimeout(r, 16));

/** Navigate inside the app. A room's piece grows into its page; shared photographs morph between views. */
export function go(to, { replace = false, transition = true } = {}) {
  const apply = () => {
    history[replace ? 'replaceState' : 'pushState'](null, '', based(to));
    const prev = route.value;
    route.value = parse();
    if (prev.path !== route.value.path && !route.value.query.photo) window.scrollTo(0, 0);
  };
  if (transition && document.startViewTransition && !reduceMotion()) {
    const root = document.documentElement;
    const [here, there] = [roomOf(route.value.path), roomOf(new URL(based(to), location.href).pathname.slice(BASE.length))];
    if (here !== there && (here === 'home' || there === 'home')) root.dataset.grow = here === 'home' ? there : here;
    document.startViewTransition(async () => { apply(); await nextFrame(); })
      .finished.catch(() => {}).then(() => { delete root.dataset.grow; });
  } else apply();
}

/** The current address with some query parameters changed. */
export function withQuery(changes) {
  const u = new URL(location.href);
  for (const [k, v] of Object.entries(changes)) {
    if (v === null || v === undefined || v === '') u.searchParams.delete(k);
    else u.searchParams.set(k, v);
  }
  return u.pathname + u.search;
}

/** Change query parameters on the current page without leaving it. */
export function setQuery(changes, { replace = true, transition = false } = {}) {
  go(withQuery(changes), { replace, transition });
}

window.addEventListener('popstate', () => { route.value = parse(); });

// Every room has its own light (styles/base.css).
effect(() => { document.documentElement.dataset.room = roomOf(route.value.path); });

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest('a[href]');
  if (!a || a.target || a.hasAttribute('download')) return;
  const href = a.getAttribute('href');
  if (!href.startsWith('/') || href.startsWith('//') || /^\/(preview|original|video|media|api)\//.test(href)) return;
  e.preventDefault();
  go(href);
});

// ---- small utilities ------------------------------------------------------------------------

export function debounce(fn, ms) {
  let t;
  const d = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  d.flush = (...args) => { clearTimeout(t); fn(...args); };
  d.cancel = () => clearTimeout(t);
  return d;
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const cx = (...parts) => parts.filter(Boolean).join(' ');

/** Deterministic pseudo-random number from a string, for stable "random" choices. */
export function hashNum(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}
