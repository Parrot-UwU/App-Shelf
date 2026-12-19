/* App Shelf core: state, storage, helpers, theme, native bridge, network. */
'use strict';

const APP_VERSION = '1.4.0';
const K_APPS = 'appshelf.v2.apps';
const K_SET = 'appshelf.v2.settings';
const K_REMOVED = 'appshelf.v2.removed';
const UNCAT = 'Uncategorised';
const DEFAULT_SETTINGS = { key: '', qCount: 12, theme: 'system', sort: 'recent', compact: false, icons: false, disclosure: false, groupOrder: [], promotedGroups: [] };

/* Fixed top-level groups so categories stay browsable instead of multiplying per app.
 * Every app's free-form category (what it always had) becomes a *subcategory* filed
 * under one of these groups. Existing data needs no migration: groupFor() derives the
 * group from the category text every time, so nothing is written until the user acts. */
const GROUPS = [
  { name: 'Productivity', icon: 'briefcase', color: '#0F7B5F', match: ['productivity', 'notes', 'task', 'office', 'document', 'calendar', 'notion', 'write', 'planner', 'to-do', 'todo', 'scan'] },
  { name: 'Communication', icon: 'message-circle', color: '#2563EB', match: ['communication', 'chat', 'messag', 'email', 'mail', 'video call', 'meeting', 'social'] },
  { name: 'Entertainment', icon: 'play', color: '#B45309', match: ['entertainment', 'music', 'video', 'streaming', 'podcast', 'movie', 'tv', 'audio', 'game', 'gaming', 'comics', 'books', 'reading'] },
  { name: 'Shopping & Finance', icon: 'shopping-bag', color: '#BE185D', match: ['shopping', 'finance', 'bank', 'pay', 'wallet', 'coupon', 'deal', 'discount', 'invest', 'budget', 'ecommerce', 'e-commerce', 'shop', 'price', 'loyalty', 'cashback', 'reward', 'voucher', 'gift card', 'crypto', 'tax', 'expense'] },
  { name: 'Health & Lifestyle', icon: 'heart', color: '#7C3AED', match: ['health', 'fitness', 'workout', 'food', 'diet', 'sleep', 'meditation', 'lifestyle', 'dating', 'weather', 'habit', 'mental', 'wellness', 'yoga', 'run'] },
  { name: 'Travel & Navigation', icon: 'map', color: '#0E7490', match: ['travel', 'navigation', 'map', 'transit', 'ride', 'booking', 'flight', 'hotel'] },
  { name: 'Learning', icon: 'book-open', color: '#B91C1C', match: ['education', 'learning', 'language', 'study', 'course', 'school', 'flashcard'] },
  { name: 'Tools', icon: 'wrench', color: '#4F46E5', match: ['tool', 'utilit', 'developer', 'security', 'vpn', 'file', 'personalization', 'personalisation', 'system', 'photo editor', 'camera'] }
];
const GROUP_NAMES = GROUPS.map(g => g.name);
const OTHER_GROUP = 'Other';
/* Which group a category (subcategory) text belongs under: a promoted subcategory (#2)
 * becomes its own group first; otherwise fixed keyword match; otherwise Other. Promotion
 * is a real, persisted decision (settings.promotedGroups), not recomputed live, so a
 * group's membership never flickers as app counts change around the threshold. */
function groupFor(category) {
  const c = String(category || '').toLowerCase();
  if (!c || c === UNCAT.toLowerCase()) return UNCAT;
  const exact = String(category || '').trim();
  if (settings.promotedGroups && settings.promotedGroups.includes(exact)) return exact;
  for (const g of GROUPS) { if (g.match.some(k => c.includes(k))) return g.name; }
  return OTHER_GROUP;
}
const PROMOTE_THRESHOLD = 4;
/* An app counts as "gone stale" (#14) if it was added long enough ago and has either
 * never been opened, or was last opened more than this many days back. A brand-new app
 * (added recently) is never flagged just for not having been opened yet today. */
const STALE_DAYS = 30;
const RECENT_DAYS = 90;
/* Shelf health (#19): the plain share of apps that look genuinely curated - pinned,
 * carrying a note of the person's own, or actually opened lately. An app counts once even
 * if it ticks several boxes. No hidden weights: 100% means every single app is one you
 * pinned, annotated, or used recently. Returns whole-number percent plus the raw counts
 * so the screen can show its working instead of an unexplained score. */
function shelfHealth() {
  const cutoff = Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000;
  const total = apps.length;
  if (!total) return { pct: 0, curated: 0, total: 0, pinned: 0, noted: 0, recent: 0 };
  const pinned = apps.filter(a => a.fav).length;
  const noted = apps.filter(a => a.note && a.note.trim()).length;
  const recent = apps.filter(a => a.lastOpened >= cutoff && a.lastOpened > 0).length;
  const curated = apps.filter(a => a.fav || (a.note && a.note.trim()) || (a.lastOpened >= cutoff && a.lastOpened > 0)).length;
  return { pct: Math.round(curated / total * 100), curated, total, pinned, noted, recent };
}
function isStale(a) {
  const cutoff = Date.now() - STALE_DAYS * 24 * 60 * 60 * 1000;
  if (a.added > cutoff) return false; // too new to judge yet
  return a.lastOpened === 0 || a.lastOpened < cutoff;
}
/* Check every subcategory currently sitting in Other; once one reaches the threshold,
 * permanently promote it into its own top-level group (#2). Called after any save that
 * could change counts (import, edit, move). Returns true if anything changed. */
function autoPromoteGroups() {
  const counts = new Map();
  apps.forEach(a => {
    const cat = a.category;
    if (!cat || cat === UNCAT || (settings.promotedGroups && settings.promotedGroups.includes(cat))) return;
    if (groupFor(cat) === OTHER_GROUP) counts.set(cat, (counts.get(cat) || 0) + 1);
  });
  let changed = false;
  counts.forEach((n, cat) => {
    if (n >= PROMOTE_THRESHOLD && !settings.promotedGroups.includes(cat)) { settings.promotedGroups.push(cat); changed = true; }
  });
  if (changed) saveSettings();
  return changed;
}

let apps = [];
let settings = Object.assign({}, DEFAULT_SETTINGS);
let removedApps = {}; // pkg -> { name, category, tags, note, removedAt } - remembered forever (#12)

/* ---------- Data ---------- */
function normaliseApp(a) {
  const out = Object.assign({
    pkg: '', url: '', name: '', developer: '', icon: '', rating: '', summary: '', bestAt: '',
    note: '', aiGuess: false, added: Date.now(), opened: 0, lastOpened: 0,
    storeCategory: '', aiReason: ''
  }, a);
  out.features = Array.isArray(a.features) ? a.features : [];
  out.tags = Array.isArray(a.tags) ? a.tags : [];
  out.fav = !!a.fav;
  out.category = (a.category && String(a.category).trim()) || UNCAT;
  out.icon = safeUrl(out.icon);
  out.url = safeUrl(out.url);
  return out;
}
function loadAll() {
  try { apps = (JSON.parse(localStorage.getItem(K_APPS)) || []).map(normaliseApp); } catch { apps = []; }
  try { settings = Object.assign({}, DEFAULT_SETTINGS, JSON.parse(localStorage.getItem(K_SET)) || {}); } catch { settings = Object.assign({}, DEFAULT_SETTINGS); }
  try { removedApps = JSON.parse(localStorage.getItem(K_REMOVED)) || {}; } catch { removedApps = {}; }
}
function saveApps() { try { localStorage.setItem(K_APPS, JSON.stringify(apps)); } catch {} }
function saveSettings() { try { localStorage.setItem(K_SET, JSON.stringify(settings)); } catch {} }
function saveRemoved() { try { localStorage.setItem(K_REMOVED, JSON.stringify(removedApps)); } catch {} }
/* Remember an app's name/category/tags/note when it's removed, keyed by pkg, so re-adding
 * it later can restore them instead of starting from scratch (#12, kept forever). */
function rememberRemoved(a) {
  removedApps[a.pkg] = { name: a.name, category: a.category, tags: a.tags.slice(), note: a.note, removedAt: Date.now() };
  saveRemoved();
}
function forgetRemoved(pkg) { if (removedApps[pkg]) { delete removedApps[pkg]; saveRemoved(); } }

/* ---------- Helpers ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PALETTE = ['#0F7B5F', '#2563EB', '#B45309', '#BE185D', '#7C3AED', '#0E7490', '#B91C1C', '#4F46E5', '#15803D', '#A16207'];
function colorFor(str) {
  const g = GROUPS.find(gr => gr.name === str);
  if (g && g.color) return g.color;
  let h = 0; for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function initial(s) { return (String(s || '?').trim()[0] || '?').toUpperCase(); }
function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
function safeUrl(u) { return /^https:\/\//i.test(String(u || '')) ? String(u) : ''; }
function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'app'; }

/* Find every Play Store package ID in a block of text (links or bare package names). */
function extractIds(text) {
  const out = [];
  const re = /[?&]id=([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)/g;
  let m;
  while ((m = re.exec(String(text || '')))) { if (!out.includes(m[1])) out.push(m[1]); }
  String(text || '').split(/\s+/).forEach(t => {
    const b = t.match(/^([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+)$/i);
    if (b && !out.includes(b[1])) out.push(b[1]);
  });
  return out;
}
function guessName(pkg) {
  const skip = ['com', 'org', 'net', 'io', 'app', 'android', 'co', 'in', 'mobile', 'apps'];
  const parts = pkg.split('.').filter(p => !skip.includes(p.toLowerCase()));
  return (parts[parts.length - 1] || pkg).replace(/[_-]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}
function parseTags(str) {
  const out = [];
  String(str || '').split(/[,\n]/).forEach(t => {
    const v = t.trim().replace(/^#+/, '').toLowerCase().replace(/\s+/g, '-').slice(0, 24);
    if (v && !out.includes(v)) out.push(v);
  });
  return out.slice(0, 6);
}
function tagCounts() {
  const m = new Map();
  apps.forEach(a => a.tags.forEach(t => m.set(t, (m.get(t) || 0) + 1)));
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
function categoryNames() {
  const m = new Map();
  apps.forEach(a => m.set(a.category, (m.get(a.category) || 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(e => e[0]);
}
/* Groups actually in use on the shelf right now, most populated first. Uncategorised
 * sorts to the end so a fresh shelf still leads with real groups. */
function groupNames() {
  const m = new Map();
  apps.forEach(a => { const g = groupFor(a.category); m.set(g, (m.get(g) || 0) + 1); });
  const base = [...m.entries()].sort((a, b) => {
    if (a[0] === UNCAT) return 1; if (b[0] === UNCAT) return -1;
    return b[1] - a[1] || a[0].localeCompare(b[0]);
  }).map(e => e[0]);
  // A user-dragged order (#1) takes priority for groups it mentions; any group the order
  // doesn't know about (new, or newly promoted) keeps its by-count position after them.
  const order = settings.groupOrder || [];
  if (!order.length) return base;
  const known = order.filter(n => base.includes(n));
  const rest = base.filter(n => !order.includes(n));
  return known.concat(rest);
}
/* Persist a new drag order for the group cards on Home (#1). */
function setGroupOrder(order) { settings.groupOrder = order.slice(); saveSettings(); }

/* A normalised form for comparing category names: lowercase, trimmed, collapsed spaces,
 * and a stripped trailing 's' so "Coupon Finder" and "Coupon Finders" compare equal
 * without treating genuinely different words as the same ("News" stays "New" only if
 * that's truly the whole word - acceptable for this narrow, opt-in merge check). */
function normCategoryKey(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/s$/, '');
}
/* Find and merge near-duplicate subcategories automatically (#10): any two categories
 * that normalise to the same key are merged into whichever has more apps (ties keep the
 * alphabetically-first name), so "Coupon Finder" and "Coupon Finders" become one shelf.
 * Never touches Uncategorised. Returns the list of merges made, for a clear toast. */
function autoMergeDuplicateCategories() {
  const counts = new Map();
  apps.forEach(a => { if (a.category && a.category !== UNCAT) counts.set(a.category, (counts.get(a.category) || 0) + 1); });
  const byKey = new Map();
  counts.forEach((n, name) => {
    const key = normCategoryKey(name);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push([name, n]);
  });
  const merges = [];
  byKey.forEach(group => {
    if (group.length < 2) return;
    group.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const keep = group[0][0];
    group.slice(1).forEach(([name]) => {
      apps.forEach(a => { if (a.category === name) a.category = keep; });
      if (settings.promotedGroups.includes(name)) settings.promotedGroups = settings.promotedGroups.filter(n => n !== name);
      merges.push([name, keep]);
    });
  });
  if (merges.length) { saveApps(); saveSettings(); }
  return merges;
}
/* Subcategories (the app's own .category value) that fall under one group, most populated first. */
function subcategoriesIn(group) {
  const m = new Map();
  apps.forEach(a => { if (groupFor(a.category) === group) m.set(a.category, (m.get(a.category) || 0) + 1); });
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(e => e[0]);
}
/* Reuse an existing category when the suggested one is the same or very close. */
function matchCategory(name) {
  const n = String(name || '').trim();
  if (!n) return UNCAT;
  const lc = n.toLowerCase();
  const names = categoryNames();
  const exact = names.find(c => c.toLowerCase() === lc);
  if (exact) return exact;
  const near = names.find(c => { const cl = c.toLowerCase(); return Math.min(cl.length, lc.length) >= 4 && (cl.includes(lc) || lc.includes(cl)); });
  return near || n.slice(0, 24);
}
/* For names the user typed: only reuse an existing category on an exact (case-insensitive) match. */
function exactCategory(name) {
  const n = String(name || '').trim().slice(0, 24);
  if (!n) return '';
  return categoryNames().find(c => c.toLowerCase() === n.toLowerCase()) || n;
}
async function mapPool(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/* ---------- Icons ---------- */
function svg(inner, size, fill) {
  return '<svg viewBox="0 0 24 24" width="' + (size || 20) + '" height="' + (size || 20) + '" fill="' + (fill || 'none') + '" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
}
const ICON = {
  back: svg('<path d="m15 18-6-6 6-6"/>'),
  chart: svg('<path d="M5 20v-9M12 20V5M19 20v-7"/>'),
  more: svg('<circle cx="12" cy="5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="19" r="1.3"/>', 20, 'currentColor'),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 22),
  star: (on, size) => svg('<path d="m12 3.2 2.7 5.5 6 .9-4.4 4.3 1 6L12 17l-5.3 2.9 1-6L3.3 9.6l6-.9z"/>', size || 20, on ? 'currentColor' : 'none'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  briefcase: svg('<rect width="20" height="14" x="2" y="7" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>'),
  'message-circle': svg('<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>'),
  play: svg('<polygon points="5 3 19 12 5 21 5 3"/>'),
  'shopping-bag': svg('<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>'),
  heart: svg('<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>'),
  map: svg('<path d="M14.1 22 22 17.3V2l-7.9 4.7L6.1 2 2 6.7V22l4.1-4.7Z"/><path d="M15 6v16"/><path d="M9 2v16"/>'),
  'book-open': svg('<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2Z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7Z"/>'),
  wrench: svg('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"/>')
};

/* ---------- Toast ---------- */
let toastTimer;
function toast(msg, actionLabel, onAction) {
  $('toastText').textContent = msg;
  const b = $('toastAction');
  b.hidden = !onAction;
  b.onclick = onAction ? () => { onAction(); $('toast').hidden = true; } : null;
  if (onAction) b.textContent = actionLabel || 'Undo';
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, onAction ? 6000 : 2600);
}

/* ---------- Theme ---------- */
function isDarkNow() {
  const t = settings.theme;
  if (t === 'dark') return true;
  if (t === 'light') return false;
  try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); } catch { return false; }
}
function applyTheme() {
  const t = settings.theme, root = document.documentElement;
  if (t === 'light' || t === 'dark') root.setAttribute('data-theme', t); else root.removeAttribute('data-theme');
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', isDarkNow() ? '#141020' : '#F1F4F0');
}

/* ---------- Native bridge (Capacitor) ---------- */
const _plugins = {};
function isNative() {
  try { const c = window.Capacitor; return !!(c && typeof c.isNativePlatform === 'function' && c.isNativePlatform()); } catch { return false; }
}
function nativePlugin(name) {
  if (Object.prototype.hasOwnProperty.call(_plugins, name)) return _plugins[name];
  let p = null;
  const c = window.Capacitor;
  try {
    /* Prefer a plugin the runtime already registered (avoids a double-register warning). */
    if (c && c.Plugins && c.Plugins[name]) p = c.Plugins[name];
    else if (c && typeof c.registerPlugin === 'function') p = c.registerPlugin(name);
  } catch { p = null; }
  _plugins[name] = p;
  return p;
}

/* ---------- Network (native HTTP on Android, fetch in a browser) ---------- */
async function httpGet(url) {
  const http = isNative() ? nativePlugin('CapacitorHttp') : null;
  if (http && http.get) {
    const r = await http.get({ url, headers: { 'Accept-Language': 'en-US,en;q=0.9' } });
    if (r.status >= 400) throw new Error('HTTP ' + r.status);
    return typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
  }
  const r = await fetch(url, { headers: { 'Accept-Language': 'en-US,en;q=0.9' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}
async function httpPostJson(url, headers, body) {
  const h = Object.assign({ 'Content-Type': 'application/json' }, headers);
  const http = isNative() ? nativePlugin('CapacitorHttp') : null;
  if (http && http.post) {
    const r = await http.post({ url, headers: h, data: body });
    if (r.status >= 400) throw new Error('HTTP ' + r.status);
    return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
  }
  const r = await fetch(url, { method: 'POST', headers: h, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
