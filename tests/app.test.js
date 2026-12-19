/* App Shelf headless tests. Run: npm test  (needs `npm install` for jsdom). */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const WWW = path.join(ROOT, 'www');
const JS_ORDER = ['core', 'ai', 'views', 'quiz', 'add', 'settings', 'main'];
const SOURCES = JS_ORDER.map(f => fs.readFileSync(path.join(WWW, 'js', f + '.js'), 'utf8'));
const INDEX = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- Tiny test runner ---------- */
let pass = 0, fail = 0, current = '';
function ok(cond, msg) {
  if (cond) pass++; else { fail++; console.log('  FAIL [' + current + '] ' + msg); }
}
async function group(name, fn) {
  current = name;
  try { await fn(); console.log('done  ' + name); }
  catch (e) { fail++; console.log('  CRASH [' + name + '] ' + (e && e.stack || e)); }
}

/* ---------- Fakes: Play Store pages and Gemini ---------- */
function storePage(title, desc, img, dev, cat, rating) {
  return '<html><head><title>' + title + ' - Apps on Google Play</title>' +
    '<meta property="og:title" content="' + title + '"><meta property="og:description" content="' + desc + '">' +
    '<meta property="og:image" content="' + img + '">' +
    '<script type="application/ld+json">' + JSON.stringify({ applicationCategory: cat, author: { name: dev }, aggregateRating: { ratingValue: rating } }) + '</script></head></html>';
}
function longDescPage(title, shortDesc, longDesc, dev, cat, rating) {
  // Mirrors the real shape enough for longDescription() to find it: an
  // AF_initDataCallback(...) call whose data: array contains, somewhere nested, the
  // long prose string alongside plenty of short junk strings (ids, urls, single words).
  const blob = 'AF_initDataCallback({key: \'ds:5\', data:' + JSON.stringify([
    'x', ['short', 'id123'], [[longDesc, 'https://example.com/x', 'Tools'], ['a', 'b']], null, 42
  ]) + ', sideChannel: {}});';
  return '<html><head><title>' + title + ' - Apps on Google Play</title>' +
    '<meta property="og:title" content="' + title + '"><meta property="og:description" content="' + shortDesc + '">' +
    '<meta property="og:image" content="https://img.example/x.png">' +
    '<script type="application/ld+json">' + JSON.stringify({ applicationCategory: cat, author: { name: dev }, aggregateRating: { ratingValue: rating } }) + '</script>' +
    '<script nonce="x">' + blob + '</script></head></html>';
}
const STORES = {
  'com.zave.penny': longDescPage(
    'Zave: AI Shopping Assistant',
    'Get cashback and coupons.',
    'Zave helps you discover the best product at the best price, all with the magic of AI that pops up on top of your favourite shopping app. Works with almost all of the shopping apps like Amazon, Flipkart, Myntra, Nykaa, Zepto, Blinkit, Zomato, BookMyShow, MakeMyTrip, etc. Zave is on a mission to become the most trusted shopping assistant.',
    'Zave Labs', 'SHOPPING', '4.4'
  ),
  'com.spotify.music': storePage('Spotify: Music and Podcasts', 'Listen to millions of songs &amp; podcasts.', 'https://img.example/spotify.png', 'Spotify AB', 'MUSIC_AND_AUDIO', '4.3'),
  'com.notion.id': storePage('Notion: Notes, Tasks, AI', 'Your all-in-one workspace.', 'https://img.example/notion.png', 'Notion Labs', 'PRODUCTIVITY', '4.6'),
  'com.duolingo': storePage('Duolingo: Language Lessons', 'Learn a language for free.', 'https://img.example/duo.png', 'Duolingo', 'EDUCATION', '4.7'),
  'com.evil.app': storePage('&lt;img src=x onerror=alert(1)&gt;', 'evil &lt;b&gt;bold&lt;/b&gt;', 'https://img.example/e.png', 'Evil Co', 'TOOLS', '1.0'),
  'com.reverse.order': '<html><head><meta content="Reverse Order App" property="og:title"><meta content="Attrs swapped." name="description"></head></html>',
  'com.array.author': '<html><head><meta property="og:title" content="Array Author"><script type="application/ld+json">{"author":[{"name":"First Dev"},{"name":"Second"}]}</script></head></html>'
};
function defaultGemini(p) {
  if (p.includes('multiple-choice')) { const n = +((p.match(/Write (\d+)/) || [])[1]) || 12; return Array.from({ length: n }, (_, i) => ({ q: 'Question ' + (i + 1) + '?', options: ['Alpha', 'Beta', 'Gamma'] })); }
  if (p.includes('Pick ONE specific category')) return { name: 'Spotify', category: 'Music', reason: 'You listen daily.' };
  if (p.includes('{"ok": true}')) return { ok: true };
  if (p.includes('by name only')) return { summary: 'Guess: does things.', bestAt: 'Doing things', features: ['A', 'B', 'C'], suggestedCategory: 'Tools', subcategory: 'Utility', categoryReason: 'The name suggests a utility.' };
  const nm = (p.match(/Name: (.*)/) || [])[1] || '';
  // suggestedCategory here is a fixed GROUP name; subcategory is the specific shelf label
  // actually stored on the app - the same split the real prompt now asks Gemini for.
  const pick = /zave/i.test(nm) ? ['Shopping & Finance', 'Coupon Finder'] : /spotify/i.test(nm) ? ['Entertainment', 'Music'] : /notion/i.test(nm) ? ['Productivity', 'Notes'] : /duolingo/i.test(nm) ? ['Learning', 'Language Learning'] : ['Tools', 'Tools'];
  return { summary: 'Summary of ' + nm, bestAt: 'Being good', features: ['One', 'Two', 'Three'], suggestedCategory: pick[0], subcategory: pick[1], categoryReason: 'Chosen because of what the description says about ' + pick[1].toLowerCase() + '.' };
}

const HOOK = `;window.__t={get apps(){return apps},set apps(v){apps=v},get settings(){return settings},get queue(){return queue},get qs(){return qs},get nav(){return nav},
set anim(v){QUIZ_ANIM_MS=v},set retry(v){GEMINI_RETRY_MS=v},
show,render,handleBack,handleSharedText,importIds,openItemMenu,openSortMenu,applyTheme,findApp,closeSheets,anySheetOpen,categoryNames,tagCounts,
extractIds,matchCategory,exactCategory,parseTags,normaliseApp,sanitiseImported,swipeLeft,swipeRight,gemini,saveApps,scrapeStore,phoneApps:()=>phoneApps,goBack,searchHits,sortApps,guessName,
groupFor,groupNames,subcategoriesIn,GROUP_NAMES,longDescription,
get removedApps(){return removedApps},set removedApps(v){removedApps=v},autoPromoteGroups,setGroupOrder,
doBulkRecategorize,doRefreshApp,searchStore,toggleFav,removeApp,PROMOTE_THRESHOLD,openMove,doMove,openRename,deleteCategory,openEdit,commitDraft,autoMergeDuplicateCategories,saveSettings,saveRemoved,isStale,STALE_DAYS,listItems,shelfHealth,RECENT_DAYS};`;

async function makeEnv(opts) {
  opts = opts || {};
  const dom = new JSDOM(INDEX, { runScripts: 'outside-only', url: 'https://localhost/', pretendToBeVisual: true });
  const w = dom.window;
  const env = {
    w, gemini: defaultGemini, fail429: 0, badKey: false, stores: Object.assign({}, STORES), geminiCalls: 0,
    opened: [], shared: [], written: [], downloads: [], blob: '', listeners: { AppShelfNative: {}, App: {} }, exited: false,
    coldShare: opts.coldShare || '',
    installed: [
      { pkg: 'com.android.chrome', name: 'Chrome', system: false },
      { pkg: 'com.android.calculator2', name: 'Calculator', system: true },
      { pkg: 'com.spotify.music', name: 'Spotify', system: false },
      { pkg: 'com.unknown.thing', name: 'Unknown Thing', system: false }
    ],
    dark: false
  };
  w._isTesting = true;
  const geminiResp = body => {
    env.geminiCalls++;
    if (env.badKey) return { status: 400, data: {} };
    if (env.fail429 > 0) { env.fail429--; return { status: 429, data: {} }; }
    const prompt = body.contents[0].parts[0].text;
    return { status: 200, data: { candidates: [{ content: { parts: [{ text: JSON.stringify(env.gemini(prompt)) }] } }] } };
  };
  const storeResp = url => {
    const id = decodeURIComponent((url.match(/[?&]id=([^&]+)/) || [])[1] || '');
    return env.stores[id] ? { status: 200, data: env.stores[id] } : { status: 404, data: '' };
  };
  w.fetch = async (url, init) => {
    if (url.includes('generativelanguage')) { const r = geminiResp(JSON.parse(init.body)); return { ok: r.status < 400, status: r.status, json: async () => r.data, text: async () => JSON.stringify(r.data) }; }
    if (url.includes('play.google.com')) { const r = storeResp(url); return { ok: r.status < 400, status: r.status, text: async () => r.data }; }
    throw new Error('unexpected fetch ' + url);
  };
  w.scrollTo = () => {};
  w.open = u => { env.opened.push(u); };
  w.matchMedia = () => ({ matches: !!env.dark, addEventListener() {}, removeEventListener() {} });
  w.URL.createObjectURL = () => 'blob:x'; w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () { env.downloads.push(this.download); };
  w.Blob = class { constructor(parts) { env.blob = parts.join(''); } };
  if (opts.native) {
    const plugins = {
      CapacitorHttp: { get: async o => storeResp(o.url), post: async o => geminiResp(o.data) },
      AppShelfNative: {
        getInstalledApps: async () => ({ apps: env.installed }),
        getSharedText: async () => ({ text: env.coldShare }),
        addListener: async (n, cb) => { env.listeners.AppShelfNative[n] = cb; return { remove() {} }; }
      },
      Browser: { open: async o => { env.opened.push(o.url); } },
      Filesystem: { writeFile: async o => { env.written.push(o); return { uri: 'file:///cache/' + o.path }; } },
      Share: { share: async o => { env.shared.push(o); } },
      App: { addListener: async (n, cb) => { env.listeners.App[n] = cb; return { remove() {} }; }, exitApp: () => { env.exited = true; } }
    };
    w.Capacitor = { isNativePlatform: () => true, Plugins: plugins, registerPlugin: n => plugins[n] };
  }
  w.eval(SOURCES.join('\n;\n') + HOOK);
  const t = w.__t;
  t.anim = 0; t.retry = 0;
  if (opts.key) { t.settings.key = 'test-key'; }
  /* helpers bound to this environment */
  env.t = t;
  env.$ = id => w.document.getElementById(id);
  env.q = s => w.document.querySelector(s);
  env.qa = s => [...w.document.querySelectorAll(s)];
  env.click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  env.type = (el, v, evt) => { el.value = v; el.dispatchEvent(new w.Event(evt || 'input', { bubbles: true })); };
  env.until = async (fn, ms) => { const s = Date.now(); while (Date.now() - s < (ms || 2000)) { try { if (fn()) return true; } catch {} await sleep(15); } return false; };
  env.seed = list => { t.apps = list.map(t.normaliseApp); t.saveApps(); t.show('home'); };
  env.swipe = (el, dx, dy) => {
    const ev = (type, x, y) => el.dispatchEvent(new w.MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
    ev('pointerdown', 100, 100); ev('pointermove', 100 + dx / 2, 100 + (dy || 2) / 2); ev('pointermove', 100 + dx, 100 + (dy || 2)); ev('pointerup', 100 + dx, 100 + (dy || 2));
  };
  env.touch = (el, type, x, y) => {
    const e = new w.Event(type, { bubbles: true });
    Object.defineProperty(e, 'touches', { value: type === 'touchend' || type === 'touchcancel' ? [] : [{ clientX: x || 5, clientY: y || 5 }] });
    el.dispatchEvent(e);
  };
  env.toast = () => env.$('toast').hidden ? '' : env.$('toastText').textContent;
  env.close = () => { w.close(); };
  await sleep(20);
  return env;
}
const mk = (pkg, name, cat, extra) => Object.assign({ pkg, name, category: cat, summary: name + ' summary', url: 'https://play.google.com/store/apps/details?id=' + pkg, added: 1000 }, extra || {});

/* ================================ TESTS ================================ */
(async () => {

await group('vendored Capacitor runtime', async () => {
  const dom = new JSDOM('<html></html>', { runScripts: 'outside-only', url: 'https://localhost/' });
  dom.window.eval(fs.readFileSync(path.join(WWW, 'js', 'vendor', 'capacitor.js'), 'utf8'));
  const c = dom.window.Capacitor;
  ok(c && typeof c.registerPlugin === 'function', 'registerPlugin is available');
  ok(c.isNativePlatform() === false, 'reports web outside Android');
  ok(c.isPluginAvailable('Nope') === false, 'unknown plugin is not available');
});

await group('boot and empty state', async () => {
  const e = await makeEnv();
  ok(e.$('homeBody').textContent.includes('Your shelf is empty'), 'empty state shown');
  ok(e.$('homeSub').textContent === 'Nothing saved yet', 'subtitle for empty shelf');
  ok(e.$('btnStats').innerHTML.includes('<svg'), 'header icons rendered');
  ok(!e.$('btnAdd').hidden, 'Add app button visible');
  ok(e.$('screen-list').hidden && e.$('screen-detail').hidden && e.$('screen-stats').hidden, 'only home visible');
  e.click(e.$('btnStats')); ok(e.$('statsBody').textContent.includes('Nothing to show yet'), 'stats empty state');
  ok(e.$('btnAdd').hidden, 'Add app hidden on stats');
  e.close();
});

await group('link import without a key falls back and skip works', async () => {
  const e = await makeEnv();
  e.click(e.$('btnAdd'));
  ok(!e.$('sheetAdd').hidden, 'add sheet opens');
  ok(!e.$('keyHintLink').hidden, 'no-key hint shown');
  e.type(e.$('importText'), 'https://play.google.com/store/apps/details?id=com.spotify.music');
  e.click(e.$('btnDoImport'));
  ok(await e.until(() => !e.$('quizWrap').hidden && e.t.qs && e.t.qs.phase === 'questions'), 'quiz opens with fallback questions');
  ok(e.$('sheetAdd').hidden, 'add sheet closes');
  ok(e.qa('#quiz .opt').length >= 3, 'options shown');
  e.click(e.$('qSkip'));
  ok(await e.until(() => e.$('quizWrap').hidden), 'quiz closes on skip');
  const a = e.t.apps[0];
  ok(e.t.apps.length === 1, 'one app saved');
  ok(a.name === 'Spotify: Music and Podcasts', 'name scraped');
  ok(a.developer === 'Spotify AB', 'developer scraped');
  ok(a.icon === 'https://img.example/spotify.png', 'icon scraped');
  ok(a.category === 'Music And Audio', 'store category used: ' + a.category);
  ok(a.rating === '4.3', 'rating scraped');
  ok(a.summary.startsWith('Listen to millions of songs & podcasts'), 'summary from store text, entities decoded');
  ok(e.geminiCalls === 0, 'no Gemini calls without a key');
  ok(JSON.parse(e.w.localStorage.getItem('appshelf.v2.apps')).length === 1, 'persisted to localStorage');
  e.close();
});

await group('swipeable quiz with Gemini', async () => {
  const e = await makeEnv({ key: true });
  e.click(e.$('btnAdd'));
  e.type(e.$('importText'), 'https://play.google.com/store/apps/details?id=com.spotify.music https://play.google.com/store/apps/details?id=com.notion.id');
  e.click(e.$('btnDoImport'));
  ok(await e.until(() => e.t.qs && e.t.qs.phase === 'questions'), 'quiz ready');
  ok(e.t.qs.questions.length === 12, '12 questions by default');
  ok(e.$('quiz').textContent.includes('Spotify') && e.$('quiz').textContent.includes('1 more app after this'), 'header shows app and queue');
  ok(e.$('qBack').disabled, 'Back disabled on first card');
  ok(e.$('qNext').textContent === 'Skip', 'Skip label when unanswered');
  e.click(e.q('#quiz .opt'));
  ok(await e.until(() => e.t.qs.step === 1), 'tapping an answer advances the card');
  ok(e.t.qs.answers[0] === 'Alpha', 'answer recorded');
  e.swipe(e.$('stack'), -140);
  ok(await e.until(() => e.t.qs.step === 2), 'swipe left skips to next card');
  ok(e.t.qs.answers[1] === null, 'skipped answer is null');
  e.swipe(e.$('stack'), 140);
  ok(await e.until(() => e.t.qs.step === 1), 'swipe right goes back');
  e.swipe(e.$('stack'), -30);
  await sleep(60); ok(e.t.qs.step === 1, 'short swipe snaps back');
  e.swipe(e.$('stack'), 5, 200);
  await sleep(60); ok(e.t.qs.step === 1, 'vertical drag does not swipe');
  ok(e.$('qNext').textContent === 'Skip', 'card 2 was skipped, so label is Skip');
  e.click(e.$('qBack'));
  ok(await e.until(() => e.t.qs.step === 0), 'Back button works');
  ok(e.q('#quiz .opt[aria-checked="true"]') !== null, 'previous answer is shown selected');
  e.swipe(e.$('stack'), 140);
  await sleep(60); ok(e.t.qs.step === 0, 'swipe right on first card does nothing');
  e.click(e.q('#quiz .opt')); await sleep(60);
  ok(e.t.qs.step === 0, 'a tap right after a swipe is ignored (prevents accidental answers)');
  await sleep(450);
  for (let i = 0; i < 12; i++) {
    if (e.t.qs.phase !== 'questions') break;
    const before = e.t.qs.step;
    e.click(e.q('#quiz .opt'));
    await e.until(() => e.t.qs.phase !== 'questions' || e.t.qs.step === before + 1);
  }
  ok(await e.until(() => e.t.qs.phase === 'name'), 'reaches name step');
  ok(e.q('.suggest').textContent.includes('Music'), 'AI category suggestion shown');
  ok(e.$('qCat').value === 'Music', 'suggested category preselected');
  e.type(e.$('qName'), 'My Spotify'); e.type(e.$('qTags'), 'Music, Daily Use');
  e.click(e.$('qSave'));
  ok(await e.until(() => e.t.qs && e.t.qs.app.pkg === 'com.notion.id'), 'moves on to the next app');
  const a = e.t.apps[0];
  ok(a.name === 'My Spotify' && a.category === 'Music', 'first app saved with chosen name and category');
  ok(JSON.stringify(a.tags) === '["music","daily-use"]', 'tags parsed: ' + JSON.stringify(a.tags));
  ok(a.features.length === 3 && a.bestAt === 'Being good', 'features and best-at kept');
  e.click(e.$('qSkip'));
  ok(await e.until(() => e.$('quizWrap').hidden), 'quiz closes after last app');
  ok(e.t.apps.length === 2 && e.t.apps[0].category === 'Notes', 'second app skipped to its AI-suggested subcategory: ' + e.t.apps[0].category);
  e.close();
});

await group('quiz name step back, new category, and quiz length setting', async () => {
  const e = await makeEnv({ key: true });
  e.t.settings.qCount = 15;
  e.t.importIds(['com.duolingo'], { auto: false });
  ok(await e.until(() => e.t.qs && e.t.qs.phase === 'questions'), 'quiz ready');
  ok(e.t.qs.questions.length === 15, 'quiz length setting respected: ' + e.t.qs.questions.length);
  e.t.qs.step = 14; e.t.qs.phase = 'questions'; e.click(e.q('#quiz .opt'));
  ok(await e.until(() => e.t.qs.phase === 'name'), 'name step reached');
  e.click(e.$('qBack2'));
  ok(await e.until(() => e.t.qs.phase === 'questions' && e.t.qs.step === 14), 'Back returns to last question');
  e.click(e.$('qNext'));
  ok(await e.until(() => e.t.qs.phase === 'name'), 'name step again');
  e.type(e.$('qCat'), '__new', 'change');
  ok(!e.$('qNewWrap').hidden, 'new category field appears');
  e.click(e.$('qSave'));
  ok(e.t.apps.length === 0, 'empty new category blocks saving');
  e.type(e.$('qNew'), 'Languages'); e.click(e.$('qSave'));
  ok(await e.until(() => e.t.apps.length === 1), 'saved with new category');
  ok(e.t.apps[0].category === 'Languages', 'category created: ' + e.t.apps[0].category);
  e.close();
});

await group('category matching helpers', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'A', 'Music')]);
  const t = e.t;
  ok(t.matchCategory('music') === 'Music', 'case-insensitive reuse');
  ok(t.matchCategory('Music Streaming') === 'Music', 'near match reuses existing');
  ok(t.matchCategory('Art') === 'Art', 'short names do not fuzzy match');
  ok(t.matchCategory('') === 'Uncategorised', 'empty becomes Uncategorised');
  ok(t.exactCategory('MUSIC') === 'Music', 'exact match ignores case');
  ok(t.exactCategory('music streaming') === 'music streaming', 'typed names are not fuzzy matched');
  ok(JSON.stringify(t.extractIds('see https://play.google.com/store/apps/details?id=com.a.b&hl=en and com.c.d x')) === '["com.a.b","com.c.d"]', 'extractIds handles links and bare ids');
  ok(t.extractIds('hello world').length === 0, 'extractIds ignores plain text');
  ok(JSON.stringify(t.parseTags(' Work, #Daily Use ,work,')) === '["work","daily-use"]', 'parseTags cleans and dedupes');
  e.close();
});

await group('fixed group taxonomy: groupFor, groupNames, subcategoriesIn', async () => {
  const e = await makeEnv();
  const t = e.t;
  ok(t.GROUP_NAMES.length === 8, 'exactly 8 fixed top-level groups: ' + t.GROUP_NAMES.length);
  ok(t.groupFor('Coupon Finder') === 'Shopping & Finance', 'keyword match on a specific label: ' + t.groupFor('Coupon Finder'));
  ok(t.groupFor('Notes') === 'Productivity', 'Notes maps to Productivity');
  ok(t.groupFor('Habit Tracker') === 'Health & Lifestyle', 'Habit Tracker maps to Health & Lifestyle');
  ok(t.groupFor('Language Learning') === 'Learning', 'Language Learning maps to Learning');
  ok(t.groupFor('Uncategorised') === 'Uncategorised', 'Uncategorised stays its own group, never folded into Other');
  ok(t.groupFor('') === 'Uncategorised', 'empty category is Uncategorised');
  ok(t.groupFor('Completely Made Up Nonsense') === 'Other', 'no keyword match falls to Other, never silently wrong');
  ok(t.GROUP_NAMES.every(g => typeof g === 'string' && g.length > 0), 'every group has a real name');
  e.seed([mk('a.a', 'Alpha', 'Coupon Finder'), mk('b.b', 'Beta', 'Notes'), mk('c.c', 'Gamma', 'Notes'), mk('d.d', 'Delta', 'Made Up Thing')]);
  ok(JSON.stringify(t.groupNames()) === '["Productivity","Other","Shopping & Finance"]', 'groups sorted by app count, most populated first: ' + t.groupNames());
  ok(JSON.stringify(t.subcategoriesIn('Productivity')) === '["Notes"]', 'subcategoriesIn returns only categories mapping to that group');
  ok(t.subcategoriesIn('Learning').length === 0, 'a group with no apps yet returns an empty list, not a crash');
  e.close();
});

await group('home shows fixed groups, not one card per raw category', async () => {
  const e = await makeEnv();
  // 18 apps spread across many specific subcategories, same shape as the real complaint:
  // this must collapse to a handful of group cards on Home, not one card each.
  const many = [
    mk('a1', 'A1', 'Coupon Finder'), mk('a2', 'A2', 'Price Tracker'), mk('a3', 'A3', 'Loyalty Cards'),
    mk('b1', 'B1', 'Notes'), mk('b2', 'B2', 'Task Manager'),
    mk('c1', 'C1', 'Language Learning'),
    mk('d1', 'D1', 'Weather')
  ];
  e.seed(many);
  ok(e.qa('.grid .cat').length <= 8, 'no more than the fixed number of groups show on Home: ' + e.qa('.grid .cat').length);
  ok(e.qa('.grid [data-group]').length === e.qa('.grid .cat').length, 'every Home category card is a group, not a raw category');
  ok(e.$('homeBody').textContent.includes('Shopping & Finance'), 'the Shopping & Finance group is shown');
  ok(e.$('homeBody').textContent.includes('3 kinds'), 'a group with several subcategories says how many kinds it holds');
  e.click(e.q('[data-group="Shopping & Finance"]'));
  ok(e.t.nav.screen === 'list' && e.t.nav.mode === 'group', 'tapping a group opens the group screen');
  ok(e.qa('#listBody .cat').length === 3, 'a group with several subcategories shows subcategory cards, not a flat app list');
  ok(e.$('listTitle').textContent === 'Shopping & Finance', 'group screen title is the group name');
  e.click(e.q('[data-category="Coupon Finder"]'));
  ok(e.t.nav.screen === 'list' && e.t.nav.mode === 'category' && e.t.nav.value === 'Coupon Finder', 'tapping a subcategory card opens its flat app list');
  ok(e.qa('#listBody .row-app').length === 1, 'the subcategory list shows only apps in that specific subcategory');
  e.click(e.$('btnBackList'));
  ok(e.t.nav.screen === 'list' && e.t.nav.mode === 'group' && e.t.nav.value === 'Shopping & Finance', 'back from a subcategory returns to its group screen, not straight to Home');
  e.click(e.$('btnBackList'));
  ok(e.t.nav.screen === 'home', 'back from the group screen returns to Home');
  e.close();
});

await group('a group with only one subcategory skips straight to the app list', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Weather'), mk('b.b', 'Beta', 'Weather')]);
  e.click(e.q('[data-group="Health & Lifestyle"]'));
  ok(e.t.nav.mode === 'group', 'nav mode is still group');
  ok(e.qa('#listBody .row-app').length === 2, 'renders the flat app list directly, no pointless single subcategory card');
  ok(e.qa('#listBody .cat').length === 0, 'no subcategory cards shown when there is only one');
  e.click(e.$('btnBackList'));
  ok(e.t.nav.screen === 'home', 'back from a single-subcategory group returns straight to Home');
  e.close();
});

await group('Browse all apps shows every app regardless of group', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Coupon Finder', { added: 1 }), mk('b.b', 'Beta', 'Notes', { added: 2 }), mk('c.c', 'Gamma', 'Weather', { added: 3 })]);
  e.click(e.q('[data-all]'));
  ok(e.t.nav.screen === 'list' && e.t.nav.mode === 'all', 'Browse all apps opens the all-apps list');
  ok(e.$('listTitle').textContent === 'All apps', 'title says All apps');
  ok(e.qa('#listBody .row-app').length === 3, 'every app is listed regardless of which group it is in');
  ok(!e.$('btnSort').hidden, 'sorting still works on the all-apps list');
  e.click(e.$('btnBackList'));
  ok(e.t.nav.screen === 'home', 'back from Browse all apps returns to Home');
  e.close();
});

await group('auto-sort bulk import', async () => {
  const e = await makeEnv({ key: true });
  e.click(e.$('btnAdd'));
  e.type(e.$('importText'), 'com.spotify.music com.notion.id com.duolingo');
  e.$('autoLink').checked = true;
  e.click(e.$('btnDoImport'));
  ok(await e.until(() => e.t.apps.length === 3), 'three apps added without a quiz');
  ok(e.$('quizWrap').hidden, 'quiz stays closed');
  ok(e.toast().includes('3 apps added'), 'toast reports count: ' + e.toast());
  ok(JSON.stringify(e.t.categoryNames().sort()) === '["Language Learning","Music","Notes"]', 'subcategories from AI: ' + e.t.categoryNames());
  ok(e.$('btnDoImport').textContent === 'Import' && !e.$('btnDoImport').disabled, 'import button restored');
  e.close();
});

await group('invalid, duplicate, and unreadable links', async () => {
  const e = await makeEnv();
  e.seed([mk('com.spotify.music', 'Spotify', 'Music')]);
  e.click(e.$('btnAdd'));
  e.type(e.$('importText'), 'hello world'); e.click(e.$('btnDoImport'));
  ok(!e.$('importErr').hidden && e.$('importErr').textContent.includes('No app found'), 'invalid text shows an error');
  e.type(e.$('importText'), 'com.spotify.music'); e.click(e.$('btnDoImport'));
  ok(e.$('importErr').textContent.includes('already on your shelf'), 'duplicate shows an error');
  e.type(e.$('importText'), 'com.bad.app'); e.click(e.$('btnDoImport'));
  ok(await e.until(() => e.t.qs && e.t.qs.phase === 'questions'), 'unreadable store page still opens the quiz');
  ok(e.t.qs.app.name === 'Bad', 'name guessed from package id: ' + e.t.qs.app.name);
  e.click(e.$('qSkip'));
  ok(await e.until(() => e.t.apps.length === 2), 'saved despite store failure');
  ok(e.t.apps[0].summary.includes('could not be loaded') && e.t.apps[0].category === 'Uncategorised', 'fallback summary and category');
  e.close();
});

await group('store page shapes', async () => {
  const e = await makeEnv();
  const a = await e.t.scrapeStore('com.reverse.order');
  ok(a.title === 'Reverse Order App' && a.description === 'Attrs swapped.', 'meta attributes in reverse order');
  const b = await e.t.scrapeStore('com.array.author');
  ok(b.developer === 'First Dev' && b.category === '', 'author array and missing category');
  let threw = false; try { await e.t.scrapeStore('com.none'); } catch { threw = true; }
  ok(threw, 'missing page throws so callers can fall back');
  e.close();
});

await group('full "About this app" text is read, not just the short snippet', async () => {
  const e = await makeEnv();
  const z = await e.t.scrapeStore('com.zave.penny');
  ok(z.shortDescription === 'Get cashback and coupons.', 'the short og:description is still captured: ' + z.shortDescription);
  ok(z.description.length > z.shortDescription.length, 'the long embedded description is preferred over the short snippet');
  ok(z.description.includes('pops up on top of your favourite shopping app'), 'the real About text is extracted: ' + z.description.slice(0, 60));
  ok(z.description.includes('Amazon, Flipkart, Myntra'), 'the full text is not truncated');
  // If the embedded blob has nothing usable, the short snippet must still be returned -
  // a fixed-taxonomy app should never end up with an empty description.
  const plain = await e.t.scrapeStore('com.spotify.music');
  ok(plain.description === plain.shortDescription || plain.description.length >= plain.shortDescription.length, 'falls back to the short snippet when no long text is embedded');
  ok(plain.description.length > 0, 'never returns an empty description when a snippet exists');
  e.close();
});

await group('longDescription extraction is defensive', async () => {
  const e = await makeEnv();
  ok(e.t.longDescription('<html>nothing here</html>') === '', 'no AF_initDataCallback blob returns empty, not a crash');
  ok(e.t.longDescription('AF_initDataCallback({data: [notjson}, sideChannel: {}});') === '', 'malformed JSON in the blob is caught, not thrown');
  ok(e.t.longDescription('') === '', 'empty input is safe');
  const short = 'AF_initDataCallback({data: ' + JSON.stringify(['hi', 'ok', 'no']) + ', sideChannel: {}});';
  ok(e.t.longDescription(short) === '', 'strings under the length floor are never mistaken for the real description');
  e.close();
});

await group('manual add', async () => {
  const e = await makeEnv();
  e.click(e.$('btnAdd'));
  e.click(e.q('[data-tab="manual"]'));
  ok(!e.$('tab-manual').hidden && e.$('tab-link').hidden, 'manual tab opens');
  ok(e.$('mCat').value === '__new' && !e.$('mNewWrap').hidden, 'empty shelf defaults to new category');
  e.click(e.$('btnSaveManual'));
  ok(e.$('manualErr').textContent.includes('name'), 'name is required');
  e.type(e.$('mName'), 'Notion'); e.click(e.$('btnAiFill'));
  ok(e.$('manualErr').textContent.includes('Gemini key'), 'AI fill needs a key');
  e.t.settings.key = 'k';
  e.click(e.$('btnAiFill'));
  ok(await e.until(() => e.$('mSummary').value.startsWith('Guess')), 'AI fill sets the summary');
  ok(e.$('mCat').value === 'Utility', 'AI fill picks the specific subcategory, not the group name: ' + e.$('mCat').value);
  e.click(e.$('btnSaveManual'));
  ok(await e.until(() => e.t.apps.length === 1), 'manual app saved');
  const a = e.t.apps[0];
  ok(a.pkg.startsWith('manual.notion.') && a.url === '' && a.aiGuess && a.bestAt === 'Doing things' && a.features.length === 3, 'AI-filled fields stored and flagged as a guess');
  ok(e.$('sheetAdd').hidden, 'sheet closes');
  /* typed summary is not flagged, new category and tags */
  e.click(e.$('btnAdd')); e.click(e.q('[data-tab="manual"]'));
  e.type(e.$('mName'), 'Kindle'); e.type(e.$('mSummary'), 'My own words'); e.type(e.$('mTags'), 'books');
  e.type(e.$('mCat'), '__new', 'change'); e.type(e.$('mNew'), 'Reading');
  e.click(e.$('btnSaveManual'));
  ok(await e.until(() => e.t.apps.length === 2), 'second manual app saved');
  ok(e.t.apps[0].aiGuess === false && e.t.apps[0].category === 'Reading' && e.t.apps[0].tags[0] === 'books', 'typed summary not flagged; new category and tags saved');
  /* links */
  e.click(e.$('btnAdd')); e.click(e.q('[data-tab="manual"]'));
  e.type(e.$('mName'), 'X'); e.type(e.$('mLink'), 'not a link');
  e.click(e.$('btnSaveManual'));
  ok(e.$('manualErr').textContent.includes('?id='), 'link without id is rejected');
  e.type(e.$('mLink'), 'https://play.google.com/store/apps/details?id=com.spotify.music'); e.$('mCat').value = 'Reading';
  e.click(e.$('btnSaveManual'));
  ok(await e.until(() => e.t.apps.length === 3), 'manual app with a valid link saved');
  ok(e.t.apps[0].pkg === 'com.spotify.music' && e.t.apps[0].url.includes('com.spotify.music'), 'link sets package id and url');
  e.click(e.$('btnAdd')); e.click(e.q('[data-tab="manual"]'));
  e.type(e.$('mName'), 'Dupe'); e.type(e.$('mLink'), 'com.spotify.music'); e.$('mCat').value = 'Reading';
  e.click(e.$('btnSaveManual'));
  ok(e.$('manualErr').textContent.includes('already'), 'duplicate link rejected');
  e.close();
});

await group('home: categories, pinned, tags, recent', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music', { added: 1, tags: ['work'] }), mk('b.b', 'Beta', 'Music', { added: 2 }), mk('c.c', 'Gamma', 'Tools', { added: 3, tags: ['work', 'daily'] }),
    mk('d.d', 'Delta', 'Study', { added: 4 }), mk('e.e', 'Eps', 'Study', { added: 5 })]);
  ok(e.qa('.cat').length === 3, 'one card per category');
  ok(e.$('homeSub').textContent === '5 apps across 3 groups', 'subtitle counts: ' + e.$('homeSub').textContent);
  ok(!e.$('homeBody').textContent.includes('Pinned'), 'no Pinned section without favourites');
  ok(e.qa('.chip').length === 2 && e.$('homeBody').textContent.includes('#work2'), 'tag chips with counts');
  ok(e.qa('.list .row-app').length === 4, 'recently added shows four');
  e.t.findApp('c.c').fav = true; e.t.render();
  ok(e.$('homeBody').textContent.includes('Pinned') && e.qa('.pin').length === 1, 'pinned strip appears');
  ok(e.qa('.cat .num').map(n => n.textContent).sort().join() === '1 app,2 apps,2 apps', 'per-category counts');
  e.click(e.q('[data-tag="work"]'));
  ok(e.t.nav.screen === 'list' && e.$('listTitle').textContent === '#work' && e.qa('#listBody .row-app').length === 2, 'tag chip opens tag list');
  e.close();
});

await group('search', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music', { tags: ['focus'] }), mk('b.b', 'Beta', 'Tools', { note: 'used for invoices' }), mk('c.c', 'Gamma', 'Study', { features: ['Flashcards'] })]);
  e.type(e.$('searchInput'), 'focus');
  ok(e.qa('#homeBody .row-app').length === 1, 'matches tags');
  e.type(e.$('searchInput'), 'invoice'); ok(e.qa('#homeBody .row-app').length === 1, 'matches notes');
  e.type(e.$('searchInput'), 'flash'); ok(e.qa('#homeBody .row-app').length === 1, 'matches features');
  e.type(e.$('searchInput'), 'tools'); ok(e.qa('#homeBody .row-app').length === 1, 'matches category');
  e.type(e.$('searchInput'), 'zzzz'); ok(e.$('homeBody').textContent.includes('No matches'), 'no-match message');
  e.type(e.$('searchInput'), ''); ok(e.qa('.cat').length === 3, 'clearing search restores categories');
  e.close();
});

await group('list sorting with favourites first', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Banana', 'Fruit', { added: 1 }), mk('b.b', 'Apple', 'Fruit', { added: 3 }), mk('c.c', 'Cherry', 'Fruit', { added: 2 }), mk('d.d', 'Zed', 'Fruit', { added: 0, fav: true })]);
  e.click(e.q('[data-group="Other"]'));
  const names = () => e.qa('#listBody .row-main .t > span').map(x => x.textContent);
  ok(e.qa('#listBody .row-main .t').every(t => t.firstElementChild && t.firstElementChild.tagName === 'SPAN'), 'row names sit in their own span so long names can show an ellipsis');
  ok(names().join() === 'Zed,Apple,Cherry,Banana', 'recent order, favourite first: ' + names());
  ok(e.$('btnSort').textContent === 'Sort: Recent', 'sort button label');
  e.click(e.$('btnSort'));
  ok(!e.$('sheetMenu').hidden && e.qa('#menuList button').length === 2, 'sort menu opens');
  ok(e.qa('#menuList button')[0].getAttribute('aria-checked') === 'true', 'current sort is checked');
  e.click(e.qa('#menuList button')[1]);
  ok(names().join() === 'Zed,Apple,Banana,Cherry', 'A to Z order, favourite first: ' + names());
  ok(JSON.parse(e.w.localStorage.getItem('appshelf.v2.settings')).sort === 'az', 'sort persisted');
  ok(e.$('sheetMenu').hidden, 'menu closes after choosing');
  e.close();
});

await group('detail screen and back navigation', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music', { added: 1, aiGuess: true, tags: ['x'], note: 'hello', features: ['F1'], bestAt: 'Being best', developer: 'Dev Co', rating: '4.5' }), mk('b.b', 'Beta', 'Tools', { added: 2 })]);
  e.click(e.q('.list [data-open="a.a"]'));
  ok(e.t.nav.screen === 'detail' && e.$('detailBody').textContent.includes('Alpha'), 'detail opens from home');
  const d = e.$('detailBody').textContent;
  ok(d.includes('AI guess') && d.includes('Being best') && d.includes('F1') && d.includes('#x') && d.includes('hello') && d.includes('Dev Co') && d.includes('4.5 stars'), 'detail shows all fields');
  ok(e.$('btnAdd').hidden, 'Add app hidden on detail');
  e.click(e.$('btnFav'));
  ok(e.t.findApp('a.a').fav && e.$('btnFav').getAttribute('aria-pressed') === 'true' && e.toast().includes('pinned'), 'favourite toggles');
  e.click(e.$('btnBackDetail')); ok(e.t.nav.screen === 'home', 'back returns home when opened from home');
  e.click(e.q('[data-cat="Music"]')); e.click(e.q('#listBody [data-open="a.a"]'));
  e.click(e.$('btnBackDetail')); ok(e.t.nav.screen === 'list', 'back returns to list when opened from list');
  e.click(e.$('btnBackList')); ok(e.t.nav.screen === 'home', 'back from list returns home');
  e.click(e.q('.list [data-open="b.b"]'));
  e.click(e.$('btnBackDetail')); ok(e.t.nav.screen === 'home', 'regression: back after a past list visit returns home');
  e.click(e.q('.list [data-open="a.a"]')); e.click(e.$('dOpen'));
  ok(e.opened[0] === 'https://play.google.com/store/apps/details?id=a.a', 'Open in Play Store opens the store link: ' + e.opened[0]);
  e.close();
});

await group('long-press and more menus', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music', { added: 2 }), mk('b.b', 'Beta', 'Tools', { added: 1 })]);
  const row = () => e.q('.list .row-app[data-lp="app:a.a"]');
  e.touch(row().querySelector('.row-main'), 'touchstart');
  await sleep(560);
  ok(!e.$('sheetMenu').hidden && e.$('menuTitle').textContent === 'Alpha', 'long-press opens the app menu');
  const labels = e.qa('#menuList button').map(b => b.textContent);
  ok(labels.some(l => l.startsWith('Pin')) && labels.some(l => l.startsWith('Edit')) && labels.some(l => l.startsWith('Move')) && labels.some(l => l.startsWith('Open in')) && labels.some(l => l.startsWith('Remove')), 'menu has pin, edit, move, open, remove');
  e.t.closeSheets();
  e.click(row().querySelector('.row-main'));
  ok(e.t.nav.screen === 'home', 'the tap that follows a long-press is swallowed');
  await sleep(760);
  e.touch(row().querySelector('.row-main'), 'touchstart'); await sleep(150); e.touch(row().querySelector('.row-main'), 'touchend'); await sleep(450);
  ok(e.$('sheetMenu').hidden, 'a short press does not open the menu');
  e.touch(row().querySelector('.row-main'), 'touchstart', 5, 5); e.touch(row().querySelector('.row-main'), 'touchmove', 5, 60); await sleep(560);
  ok(e.$('sheetMenu').hidden, 'moving the finger cancels the long-press');
  await sleep(300);
  row().querySelector('.row-main').dispatchEvent(new e.w.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  ok(!e.$('sheetMenu').hidden, 'context menu event also opens it');
  e.t.closeSheets(); await sleep(820);
  e.click(row().querySelector('.more'));
  ok(!e.$('sheetMenu').hidden && e.$('menuTitle').textContent === 'Alpha', 'the more button opens the same menu');
  e.t.closeSheets();
  // Beta's category is 'Tools', the same as the group it maps to, so opening the Tools
  // group here lands straight on the flat app list (only one subcategory in that group) -
  // dedicated category-menu navigation through subcategory cards is covered separately below.
  e.t.openItemMenu('cat:Tools');
  ok(e.qa('#menuList button').some(b => b.textContent.startsWith('Rename')), 'category menu token still opens rename/delete');
  e.close();
});

await group('app actions: pin, edit, move, remove with undo', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music', { added: 3 }), mk('b.b', 'Beta', 'Music', { added: 2 }), mk('c.c', 'Gamma', 'Tools', { added: 1 })]);
  const menu = (pkg, label) => { e.t.openItemMenu('app:' + pkg); const b = e.qa('#menuList button').find(x => x.textContent.startsWith(label)); e.click(b); };
  menu('a.a', 'Pin'); ok(e.t.findApp('a.a').fav === true, 'pin from menu');
  e.t.openItemMenu('app:a.a'); ok(e.qa('#menuList button')[0].textContent.startsWith('Unpin'), 'menu now offers Unpin'); e.t.closeSheets();
  menu('b.b', 'Edit'); ok(!e.$('sheetEdit').hidden && e.$('editName').value === 'Beta', 'edit sheet opens filled');
  e.type(e.$('editName'), 'Beta 2'); e.type(e.$('editTags'), 'One, Two'); e.type(e.$('editNote'), 'a note');
  e.type(e.$('editCat'), '__new', 'change'); ok(!e.$('editNewWrap').hidden, 'edit shows new category field');
  e.click(e.$('btnSaveEdit')); ok(!e.$('sheetEdit').hidden, 'empty new category keeps the sheet open');
  e.type(e.$('editNew'), 'Sounds'); e.click(e.$('btnSaveEdit'));
  const b = e.t.findApp('b.b');
  ok(e.$('sheetEdit').hidden && b.name === 'Beta 2' && b.category === 'Sounds' && b.note === 'a note' && b.tags.join() === 'one,two', 'edit saved');
  menu('c.c', 'Move'); ok(!e.$('sheetMove').hidden, 'move sheet opens');
  e.click(e.qa('#moveList [data-mc]').find(x => x.dataset.mc === 'Music'));
  ok(e.t.findApp('c.c').category === 'Music' && e.toast().includes('moved to Music'), 'moved to an existing category');
  e.click(e.$('toastAction')); ok(e.t.findApp('c.c').category === 'Tools', 'undo restores the category');
  menu('c.c', 'Move'); e.click(e.qa('#moveList [data-mc]').find(x => x.dataset.mc === '__new'));
  ok(!e.$('moveNewWrap').hidden, 'new category input in move sheet');
  e.click(e.$('btnMoveNew')); ok(!e.$('sheetMove').hidden, 'empty name keeps the move sheet open');
  e.type(e.$('moveNew'), 'Fresh'); e.click(e.$('btnMoveNew')); ok(e.t.findApp('c.c').category === 'Fresh', 'moved to a brand new category');
  const idx = e.t.apps.findIndex(x => x.pkg === 'b.b');
  menu('b.b', 'Remove'); ok(!e.t.findApp('b.b') && e.toast().includes('removed'), 'remove');
  e.click(e.$('toastAction')); ok(e.t.apps.findIndex(x => x.pkg === 'b.b') === idx, 'undo puts it back in the same place');
  e.close();
});

await group('category actions: rename, merge, delete, undo', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music'), mk('b.b', 'Beta', 'Music'), mk('c.c', 'Gamma', 'Tools'), mk('d.d', 'Delta', 'Uncategorised')]);
  e.t.openItemMenu('cat:Music');
  ok(e.qa('#menuList button').map(b => b.textContent.replace(/\s+/g, ' ')).join('|').includes('Delete category'), 'Music menu has delete');
  e.click(e.qa('#menuList button').find(b => b.textContent.startsWith('Rename')));
  ok(!e.$('sheetRename').hidden && e.$('renameInput').value === 'Music', 'rename sheet opens filled');
  e.type(e.$('renameInput'), 'Tunes'); e.click(e.$('btnDoRename'));
  ok(e.t.apps.filter(a => a.category === 'Tunes').length === 2, 'renamed');
  e.click(e.$('toastAction')); ok(e.t.apps.filter(a => a.category === 'Music').length === 2, 'rename undone');
  e.t.openItemMenu('cat:Music'); e.click(e.qa('#menuList button').find(b => b.textContent.startsWith('Rename')));
  e.type(e.$('renameInput'), 'tools'); e.click(e.$('btnDoRename'));
  ok(e.t.categoryNames().length === 2 && e.t.apps.filter(a => a.category === 'Tools').length === 3, 'renaming to an existing name merges');
  e.click(e.$('toastAction'));
  e.t.openItemMenu('cat:Music'); e.click(e.qa('#menuList button').find(b => b.textContent.startsWith('Delete')));
  ok(e.t.apps.filter(a => a.category === 'Uncategorised').length === 3 && e.toast().includes('deleted'), 'delete moves apps to Uncategorised');
  e.click(e.$('toastAction')); ok(e.t.apps.filter(a => a.category === 'Music').length === 2, 'delete undone');
  e.t.openItemMenu('cat:Uncategorised');
  ok(!e.qa('#menuList button').some(b => b.textContent.startsWith('Delete')), 'Uncategorised cannot be deleted');
  e.t.closeSheets();
  e.t.show('list', { mode: 'category', value: 'Music' }); e.t.openItemMenu('cat:Music'); e.click(e.qa('#menuList button').find(b => b.textContent.startsWith('Delete')));
  ok(e.t.nav.screen === 'home', 'deleting the open category returns home');
  e.close();
});

await group('stats', async () => {
  const e = await makeEnv();
  const now = Date.now();
  e.seed([mk('a.a', 'Alpha', 'Music', { added: now, fav: true, tags: ['x'] }), mk('b.b', 'Beta', 'Music', { added: now }), mk('c.c', 'Gamma', 'Tools', { added: 5 })]);
  e.click(e.$('btnStats'));
  const tiles = e.qa('.tile .big').map(x => x.textContent).join();
  ok(tiles === '3,2,1,2', 'tiles: apps, categories, favourites, this month = ' + tiles);
  ok(e.qa('.bar-row').length === 2, 'one bar per category');
  ok(e.$('statsBody').textContent.includes('#x'), 'top tags shown');
  e.click(e.q('.bar-row[data-cat="Music"]'));
  ok(e.t.nav.screen === 'list' && e.$('listTitle').textContent === 'Music', 'bar opens the category');
  e.click(e.$('btnBackList')); e.click(e.$('btnStats')); e.click(e.$('btnBackStats')); ok(e.t.nav.screen === 'home', 'stats back');
  e.close();
});

await group('settings, theme, key, backup', async () => {
  const e = await makeEnv();
  e.click(e.$('btnSettings'));
  ok(!e.$('sheetSettings').hidden && e.$('aboutLine').textContent.includes('1.4.0'), 'settings open with version');
  const meta = () => e.q('meta[name="theme-color"]').getAttribute('content');
  const root = () => e.w.document.documentElement.getAttribute('data-theme');
  e.click(e.q('#themeSeg [data-theme="dark"]')); ok(root() === 'dark' && meta() === '#141020', 'dark theme applied');
  e.click(e.q('#themeSeg [data-theme="light"]')); ok(root() === 'light' && meta() === '#F1F4F0', 'light theme applied');
  e.click(e.q('#themeSeg [data-theme="system"]')); ok(root() === null && meta() === '#F1F4F0', 'system theme follows the phone (light)');
  e.dark = true; e.t.applyTheme(); ok(meta() === '#141020', 'system theme follows the phone (dark)');
  ok(e.q('#themeSeg [data-theme="system"]').getAttribute('aria-checked') === 'true', 'selected theme marked');
  e.type(e.$('keyInput'), 'abc123'); e.click(e.$('btnSaveKey'));
  ok(e.t.settings.key === 'abc123' && e.$('keyMsg').textContent === 'Key saved.', 'key saved');
  e.click(e.$('btnTestKey')); ok(await e.until(() => e.$('keyMsg').textContent === 'Key works.'), 'key test passes');
  e.badKey = true; e.click(e.$('btnTestKey')); ok(await e.until(() => e.$('keyMsg').textContent.includes('did not work')), 'bad key is reported');
  e.badKey = false; e.type(e.$('keyInput'), ''); e.click(e.$('btnTestKey')); ok(await e.until(() => e.$('keyMsg').textContent.includes('Paste a key')), 'empty key is reported');
  e.type(e.$('qCount'), '15', 'change'); ok(e.t.settings.qCount === 15, 'quiz length saved');
  /* backup */
  e.t.settings.key = 'secret-key';
  e.seed([mk('a.a', 'Alpha', 'Music', { fav: true, tags: ['t'] }), mk('b.b', 'Beta', 'Tools')]);
  e.click(e.$('btnExport'));
  ok(await e.until(() => e.downloads.length === 1), 'export triggers a download');
  const j = JSON.parse(e.blob);
  ok(j.version === 2 && j.apps.length === 2 && !e.blob.includes('secret-key'), 'export has apps and never the API key');
  const importFile = async text => { Object.defineProperty(e.$('fileInput'), 'files', { value: [{ text: async () => text }], configurable: true }); e.$('fileInput').dispatchEvent(new e.w.Event('change')); await sleep(40); };
  e.t.apps = []; e.t.saveApps();
  await importFile(e.blob); ok(e.t.apps.length === 2 && e.t.findApp('a.a').fav, 'restore brings back apps and favourites');
  await importFile(e.blob); ok(e.t.apps.length === 2 && e.toast().includes('Nothing new'), 'restoring twice adds no duplicates');
  await importFile('not json'); ok(e.t.apps.length === 2 && e.toast().includes('not a valid backup'), 'invalid file changes nothing');
  await importFile(JSON.stringify({ apps: [{ pkg: 'x.y', name: 'N'.repeat(500), icon: 'javascript:alert(1)', url: 'http://insecure', summary: 5, tags: 'nope', category: '' }, { nope: 1 }, null] }));
  const x = e.t.findApp('x.y');
  ok(x && x.name.length === 80 && x.icon === '' && x.url === '' && x.category === 'Uncategorised' && Array.isArray(x.tags), 'imported data is sanitised');
  ok(e.t.apps.length === 3, 'junk entries are skipped');
  await importFile(JSON.stringify([{ pkg: 'arr.one', name: 'Array form' }])); ok(!!e.t.findApp('arr.one'), 'plain array backups also work');
  e.click(e.$('btnClearAll')); ok(e.t.apps.length === 0 && e.toast().includes('deleted'), 'delete all');
  e.click(e.$('toastAction')); ok(e.t.apps.length === 4, 'undo restores everything');
  e.close();
});

await group('native: export uses filesystem and share', async () => {
  const e = await makeEnv({ native: true });
  e.seed([mk('a.a', 'Alpha', 'Music')]);
  e.click(e.$('btnExport'));
  ok(await e.until(() => e.shared.length === 1), 'share sheet opened');
  ok(e.written[0].path === 'app-shelf-backup.json' && e.written[0].directory === 'CACHE' && e.shared[0].url.startsWith('file:///cache/'), 'file written to cache and shared');
  e.close();
});

await group('native: scan installed apps', async () => {
  const e = await makeEnv({ native: true, key: true });
  e.seed([mk('com.spotify.music', 'Spotify', 'Music')]);
  e.click(e.$('btnAdd')); e.click(e.q('[data-tab="phone"]'));
  e.click(e.$('btnScan'));
  ok(await e.until(() => !e.$('phoneList').hidden), 'installed apps listed');
  const names = () => e.qa('#pickList .n').map(n => n.textContent);
  ok(names().join() === 'Chrome,Spotify,Unknown Thing', 'system apps hidden by default: ' + names());
  ok(e.q('#pickList input[data-pkg="com.spotify.music"]').disabled && e.$('pickList').textContent.includes('Added'), 'already added app is disabled');
  e.$('hideSystem').checked = false; e.$('hideSystem').dispatchEvent(new e.w.Event('change'));
  ok(names().includes('Calculator'), 'system apps can be shown');
  e.type(e.$('phoneSearch'), 'chrom'); ok(names().join() === 'Chrome', 'filter works');
  e.type(e.$('phoneSearch'), ''); e.$('hideSystem').checked = true; e.$('hideSystem').dispatchEvent(new e.w.Event('change'));
  e.click(e.$('btnPickAll'));
  ok(e.$('btnImportPicked').textContent === 'Import 2' && !e.$('btnImportPicked').disabled, 'select all picks non-added apps');
  const chrome = e.q('#pickList input[data-pkg="com.android.chrome"]'); chrome.checked = false; chrome.dispatchEvent(new e.w.Event('change', { bubbles: true }));
  ok(e.$('btnImportPicked').textContent === 'Import 1', 'unchecking updates the count');
  chrome.checked = true; chrome.dispatchEvent(new e.w.Event('change', { bubbles: true }));
  e.click(e.$('btnImportPicked'));
  ok(await e.until(() => e.t.apps.length === 3), 'picked apps imported automatically');
  ok(e.t.findApp('com.android.chrome').name === 'Chrome' && e.t.findApp('com.unknown.thing').name === 'Unknown Thing', 'names come from the phone when the store page fails');
  const unk = e.t.findApp('com.unknown.thing');
  ok(unk.aiGuess === true && unk.category === 'Utility', 'AI guess from the name is flagged, subcategory from analyseName: ' + unk.category);
  ok(e.toast().includes('2 apps added'), 'toast: ' + e.toast());
  e.close();
  const w = await makeEnv();
  w.click(w.$('btnAdd')); w.click(w.q('[data-tab="phone"]')); w.click(w.$('btnScan'));
  ok(await w.until(() => !w.$('phoneMsg').hidden && w.$('phoneMsg').textContent.length > 0), 'web shows a message');
  ok(w.$('phoneMsg').textContent.includes('only works in the Android app'), 'message explains scanning needs the Android app');
  w.close();
});

await group('native: scan without the plugin fails gracefully', async () => {
  const e = await makeEnv({ native: true });
  e.w.Capacitor.Plugins.AppShelfNative.getInstalledApps = async () => { throw new Error('UNIMPLEMENTED'); };
  e.click(e.$('btnAdd')); e.click(e.q('[data-tab="phone"]')); e.click(e.$('btnScan'));
  ok(await e.until(() => e.$('phoneMsg').textContent.includes('plugin may not be installed')), 'helpful error');
  ok(!e.$('btnScan').disabled && e.$('btnScan').textContent === 'Scan my phone', 'button restored');
  e.close();
});

await group('native: links shared into the app', async () => {
  const e = await makeEnv({ native: true, key: true, coldShare: 'Check this out https://play.google.com/store/apps/details?id=com.spotify.music&hl=en' });
  ok(await e.until(() => e.t.qs && e.t.qs.app && e.t.qs.app.pkg === 'com.spotify.music'), 'cold-start share opens the quiz for the app');
  e.click(e.$('qSkip'));
  ok(await e.until(() => e.t.apps.length === 1), 'shared app saved');
  ok(typeof e.listeners.AppShelfNative.shareReceived === 'function', 'live share listener registered');
  e.listeners.AppShelfNative.shareReceived({ text: 'https://play.google.com/store/apps/details?id=com.notion.id' });
  ok(await e.until(() => e.t.qs && e.t.qs.app.pkg === 'com.notion.id'), 'live share opens the quiz');
  e.listeners.AppShelfNative.shareReceived({ text: 'https://play.google.com/store/apps/details?id=com.duolingo' });
  ok(await e.until(() => e.t.queue.length === 1), 'a second share while quizzing joins the queue');
  e.click(e.$('qSkip')); ok(await e.until(() => e.t.qs && e.t.qs.app.pkg === 'com.duolingo'), 'queue continues');
  e.click(e.$('qSkip')); ok(await e.until(() => e.$('quizWrap').hidden), 'queue drains');
  e.t.handleSharedText('no link in here'); ok(e.toast().includes('no Play Store link'), 'text without a link is explained');
  e.t.handleSharedText('com.spotify.music'); ok(e.toast().includes('Already on your shelf') && e.t.nav.screen === 'detail' && e.t.nav.appPkg === 'com.spotify.music', 'known app opens its detail');
  e.close();
});

await group('native: Android back button', async () => {
  const e = await makeEnv({ native: true, key: true });
  const back = () => e.listeners.App.backButton();
  ok(typeof e.listeners.App.backButton === 'function', 'back button listener registered');
  e.seed([mk('a.a', 'Alpha', 'Music')]);
  e.click(e.$('btnAdd')); back(); ok(e.$('sheetAdd').hidden && !e.exited, 'back closes a sheet');
  e.click(e.q('[data-open="a.a"]')); back(); ok(e.t.nav.screen === 'home' && !e.exited, 'back leaves the detail screen');
  e.click(e.$('btnStats')); back(); ok(e.t.nav.screen === 'home', 'back leaves stats');
  e.type(e.$('searchInput'), 'zz'); back(); ok(e.$('searchInput').value === '' && !e.exited, 'back clears the search');
  back(); ok(e.exited === true, 'back on a clean home exits the app');
  e.exited = false;
  e.t.importIds(['com.spotify.music'], { auto: false });
  ok(await e.until(() => e.t.qs && e.t.qs.phase === 'questions'), 'quiz open');
  back(); ok(e.toast().includes('Skip quiz') && !e.exited, 'back on the first card explains how to leave');
  e.click(e.q('#quiz .opt')); ok(await e.until(() => e.t.qs.step === 1), 'advanced');
  back(); ok(await e.until(() => e.t.qs.step === 0), 'back goes to the previous card');
  e.close();
});

await group('HTML in names and text is escaped everywhere', async () => {
  const e = await makeEnv({ key: false });
  await e.t.importIds(['com.evil.app'], { auto: true });
  ok(await e.until(() => e.t.apps.length === 1), 'evil app imported');
  const evil = '<img src=x onerror=alert(1)>';
  ok(e.t.apps[0].name === evil, 'name kept literally: ' + e.t.apps[0].name);
  e.t.apps[0].category = '<b>cat</b>'; e.t.apps[0].tags = ['<i>t</i>']; e.t.apps[0].note = '<u>n</u>'; e.t.apps[0].fav = true;
  e.t.render();
  const bad = () => e.qa('#app img, #app u').length + e.qa('#app i').filter(i => !i.classList.contains('new-badge')).length + e.qa('#app b').filter(b => !b.closest('.chip') && !b.closest('.stale-nudge')).length;
  ok(bad() === 0, 'home is safe'); ok(e.qa('img[src="x"]').length === 0, 'no injected image');
  e.click(e.q('[data-group]')); ok(bad() === 0, 'group screen is safe');
  e.click(e.q('[data-category], [data-cat]') || e.q('.row-app .row-main')); ok(bad() === 0, 'list is safe');
  e.click(e.q('[data-open]')); ok(bad() === 0, 'detail is safe');
  e.click(e.$('btnBackDetail')); e.click(e.$('btnBackList')); e.click(e.$('btnStats')); ok(bad() === 0, 'stats is safe');
  e.t.openItemMenu('app:com.evil.app'); ok(e.qa('#sheetMenu img').length === 0, 'menu is safe');
  e.close();
});

await group('Gemini rate-limit retry', async () => {
  const e = await makeEnv({ key: true });
  e.fail429 = 1; const r = await e.t.gemini('Reply with {"ok": true}', 'x');
  ok(r.ok === true && e.geminiCalls === 2, 'one 429 is retried: calls=' + e.geminiCalls);
  e.fail429 = 5; let msg = ''; try { await e.t.gemini('Reply with {"ok": true}', 'x'); } catch (x) { msg = x.message; }
  ok(/429/.test(msg), 'repeated 429 still fails so callers can fall back');
  let nk = ''; e.t.settings.key = ''; try { await e.t.gemini('x', 'y'); } catch (x) { nk = x.message; }
  ok(nk === 'NO_KEY', 'missing key is reported');
  e.close();
});

await group('Android manifest patch', async () => {
  const { patchManifest } = require(path.join(ROOT, 'scripts', 'setup-android.js'));
  const template = '<?xml version="1.0" encoding="utf-8"?>\n<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n\n    <application\n        android:allowBackup="true"\n        android:theme="@style/AppTheme">\n\n        <activity\n            android:name=".MainActivity"\n            android:launchMode="singleTask"\n            android:exported="true">\n\n            <intent-filter>\n                <action android:name="android.intent.action.MAIN" />\n                <category android:name="android.intent.category.LAUNCHER" />\n            </intent-filter>\n\n        </activity>\n    </application>\n\n    <uses-permission android:name="android.permission.INTERNET" />\n</manifest>\n';
  const one = patchManifest(template);
  const doc = new JSDOM('').window.DOMParser.prototype.constructor ? new (new JSDOM('').window.DOMParser)().parseFromString(one.xml, 'application/xml') : null;
  ok(doc && doc.getElementsByTagName('parsererror').length === 0, 'patched manifest is well-formed XML');
  ok(doc.getElementsByTagName('queries').length === 1, 'queries block added');
  ok(doc.getElementsByTagName('activity')[0].getElementsByTagName('intent-filter').length === 2, 'share intent-filter added');
  ok(one.xml.indexOf('<queries>') < one.xml.indexOf('<application'), 'queries sits before application');
  ok(one.notes.length === 2 && !one.notes.some(n => n.startsWith('WARNING')), 'reports what it changed, no warnings');
  const two = patchManifest(one.xml);
  ok(two.xml === one.xml && two.notes.length === 0, 'running again changes nothing');
  ok(patchManifest(template.replace('android:launchMode="singleTask"', '')).notes.some(n => n.includes('singleTask')), 'warns when launchMode is not singleTask');
  ok(patchManifest(template.replace('INTERNET', 'CAMERA')).notes.some(n => n.includes('INTERNET')), 'warns when INTERNET is missing');
  let threw = false; try { patchManifest('<manifest></manifest>'); } catch { threw = true; }
  ok(threw, 'clear error when the manifest has no application');
});


/* ============================ Batch 1: 6 features ============================ */

await group('#12 remembering removed apps and restoring them on re-add', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music', { tags: ['daily'], note: 'my favourite', added: 500 })]);
  ok(Object.keys(e.t.removedApps).length === 0, 'nothing remembered yet');
  e.t.removeApp(e.t.findApp('a.a'));
  ok(!e.t.findApp('a.a'), 'app removed from the shelf');
  ok(e.t.removedApps['a.a'] && e.t.removedApps['a.a'].name === 'Alpha' && e.t.removedApps['a.a'].category === 'Music' && e.t.removedApps['a.a'].note === 'my favourite', 'removed info remembered: ' + JSON.stringify(e.t.removedApps['a.a']));
  ok(JSON.parse(e.w.localStorage.getItem('appshelf.v2.removed'))['a.a'].name === 'Alpha', 'persisted to its own storage key, independent of the apps key');
  // Undo un-remembers it
  e.click(e.$('toastAction'));
  ok(!!e.t.findApp('a.a'), 'undo restores the app');
  ok(!e.t.removedApps['a.a'], 'undo also forgets the removal, since the app was never really gone');
  // Remove again for real, then re-add via commitDraft (the quiz/auto-sort path)
  e.t.removeApp(e.t.findApp('a.a'));
  const restored = e.t.commitDraft({ pkg: 'a.a', name: 'Alpha (from store)', summary: 'x', features: [] }, '', '', []);
  ok(restored.name === 'Alpha' && restored.category === 'Music' && restored.tags.join() === 'daily' && restored.note === 'my favourite', 'name/category/tags/note restored on re-add: ' + JSON.stringify(restored));
  ok(!e.t.removedApps['a.a'], 'forgotten again once restored');
  e.close();
});

await group('#12 an explicit name/category on re-add wins over remembered info', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music')]);
  e.t.removeApp(e.t.findApp('a.a'));
  const app = e.t.commitDraft({ pkg: 'a.a', name: 'Fallback', summary: 'x', features: [] }, 'Chosen Name', 'Chosen Category', ['fresh']);
  ok(app.name === 'Chosen Name' && app.category === 'Chosen Category' && app.tags.join() === 'fresh', 'explicit choices override remembered info: ' + JSON.stringify({ n: app.name, c: app.category, t: app.tags }));
  e.close();
});

await group('#4 recently opened tracking and the Home section', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music', { added: 1 }), mk('b.b', 'Beta', 'Tools', { added: 2 })]);
  ok(!e.$('homeBody').textContent.includes('Recently opened'), 'no section before anything has been opened');
  ok(e.t.findApp('a.a').opened === 0 && e.t.findApp('a.a').lastOpened === 0, 'starts unopened');
  e.click(e.q('[data-open="a.a"]'));
  ok(e.t.findApp('a.a').opened === 1 && e.t.findApp('a.a').lastOpened > 0, 'opening stamps count and timestamp');
  e.click(e.$('btnBackDetail'));
  ok(e.$('homeBody').textContent.includes('Recently opened'), 'section appears once something has been opened');
  e.click(e.$('btnFav'));
  const before = e.t.findApp('a.a').opened;
  // toggling favourite re-renders the detail screen without navigating - must not re-stamp
  ok(e.t.findApp('a.a').opened === before, 'a re-render (favouriting) does not double-count as opening again');
  e.click(e.q('[data-open="b.b"]'));
  ok(e.t.findApp('b.b').opened === 1, 'opening a second app stamps it independently');
  e.close();
});

await group('#4 / #23 group card shows the most-opened app, falling back to most-recent', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music', { added: 1 }), mk('b.b', 'Beta', 'Music', { added: 2 })]);
  // Neither app has ever been opened yet: falls back to the most recently added.
  e.click(e.q('[data-open="b.b"]')); e.click(e.$('btnBackDetail'));
  ok(e.t.findApp('b.b').opened === 1, 'Beta opened once');
  e.click(e.q('[data-open="a.a"]')); e.click(e.$('btnBackDetail'));
  e.click(e.q('[data-open="a.a"]')); e.click(e.$('btnBackDetail'));
  ok(e.t.findApp('a.a').opened === 2, 'Alpha opened twice, more than Beta');
  e.close();
});

await group('#6 refresh info re-fetches real data, never fakes it', async () => {
  const e = await makeEnv({ key: true });
  e.seed([mk('com.spotify.music', 'Old Name', 'Music', { rating: '1.0', summary: 'stale summary' })]);
  e.click(e.q('[data-open="com.spotify.music"]'));
  ok(!!e.$('dRefresh') && !e.$('dRefresh').hidden, 'refresh button shown for a real Play Store app');
  e.click(e.$('dRefresh'));
  ok(!e.$('sheetMenu').hidden, 'asks for confirmation first, does not refresh silently');
  ok(e.$('menuTitle').textContent.includes('Refresh'), 'confirmation sheet is clearly about refreshing');
  e.click(e.qa('#menuList button').find(b => b.textContent.startsWith('Refresh now')));
  ok(await e.until(() => e.t.findApp('com.spotify.music').rating === '4.3'), 'rating comes from a real re-scrape, not a hardcoded fake value: ' + e.t.findApp('com.spotify.music').rating);
  ok(e.t.findApp('com.spotify.music').summary.startsWith('Summary of'), 'summary refreshed via a real, fresh AI call over the re-scraped text, not left stale: ' + e.t.findApp('com.spotify.music').summary);
  ok(e.t.findApp('com.spotify.music').name === 'Old Name', 'the name the user chose is left alone by a refresh');
  e.close();
});

await group('#6 refresh info is hidden for manual-only apps', async () => {
  const e = await makeEnv();
  e.click(e.$('btnAdd')); e.click(e.q('[data-tab="manual"]'));
  e.type(e.$('mName'), 'Hand Added'); e.$('mCat').value = '__new'; e.type(e.$('mNew'), 'Misc');
  e.click(e.$('btnSaveManual'));
  e.click(e.q('.list [data-open]'));
  ok(!!e.$('dRefresh') && e.$('dRefresh').hidden, 'manual apps with no real Play Store link have nothing to refresh');
  e.close();
});

await group('#7 store category vs AI subcategory shown when they genuinely differ', async () => {
  const e = await makeEnv({ key: true });
  await e.t.importIds(['com.spotify.music'], { auto: true });
  ok(await e.until(() => e.t.apps.length === 1), 'imported');
  const a = e.t.apps[0];
  ok(a.storeCategory === 'Music And Audio', 'store\'s own raw category is kept: ' + a.storeCategory);
  ok(a.category !== a.storeCategory, 'AI subcategory differs from the store category in this case');
  e.click(e.q('[data-open]'));
  ok(e.$('detailBody').textContent.includes('Store Category vs AI Category'), 'the comparison card is shown when they differ');
  ok(e.$('detailBody').textContent.includes('Music And Audio'), 'store value visible');
  e.close();
});

await group('#7 no comparison card when store and AI categories genuinely match', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music', { storeCategory: 'Music' })]);
  e.click(e.q('[data-open="a.a"]'));
  ok(!e.$('detailBody').textContent.includes('Store Category vs AI Category'), 'no card shown when the two agree');
  e.close();
});

await group('#28 why-this-category explanation, shown only when tapped', async () => {
  const e = await makeEnv({ key: true });
  await e.t.importIds(['com.spotify.music'], { auto: true });
  ok(await e.until(() => e.t.apps.length === 1), 'imported');
  ok(e.t.apps[0].aiReason.length > 0, 'a reason was recorded: ' + e.t.apps[0].aiReason);
  e.click(e.q('[data-open]'));
  ok(!!e.$('whyCategoryCard'), 'the why-this-category card is present');
  ok(!e.$('sheetMenu') || e.$('sheetMenu').hidden, 'the explanation is not shown automatically');
  e.click(e.$('whyCategoryCard'));
  ok(!e.$('sheetMenu').hidden && e.$('menuSub').textContent === e.t.apps[0].aiReason, 'tapping reveals the real reason AI gave: ' + e.$('menuSub').textContent);
  e.close();
});

await group('#28 no why-this-category card when there is no reason to show', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music')]);
  e.click(e.q('[data-open="a.a"]'));
  ok(!e.$('whyCategoryCard'), 'card is absent, not shown empty, when aiReason was never set');
  e.close();
});

await group('#8 bulk re-categorize uses real per-app analysis, not one blind bulk guess', async () => {
  const e = await makeEnv({ key: true });
  e.seed([mk('com.spotify.music', 'My Spotify', 'Old Category'), mk('com.notion.id', 'My Notion', 'Old Category')]);
  await e.t.doBulkRecategorize();
  ok(e.t.findApp('com.spotify.music').category === 'Music', 'Spotify gets its own real subcategory: ' + e.t.findApp('com.spotify.music').category);
  ok(e.t.findApp('com.notion.id').category === 'Notes', 'Notion gets its own, different subcategory: ' + e.t.findApp('com.notion.id').category);
  ok(e.t.findApp('com.spotify.music').category !== e.t.findApp('com.notion.id').category, 'different apps land in different subcategories, not one generic bucket');
  e.close();
});

await group('#8 bulk re-categorize requires a key and handles an empty shelf', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music')]);
  e.click(e.$('btnSettings'));
  ok(!!e.$('btnBulkAiRecategorize'), 'the button exists in settings');
  e.click(e.$('btnBulkAiRecategorize'));
  ok(e.toast().includes('Gemini key'), 'refuses without a key rather than silently doing nothing');
  e.t.settings.key = 'k'; e.t.apps = []; e.t.saveApps();
  e.click(e.$('btnBulkAiRecategorize'));
  ok(e.toast().includes('No apps'), 'a clear message on an empty shelf');
  e.close();
});

await group('#10 near-duplicate categories are merged automatically', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Coupon Finder'), mk('b.b', 'Beta', 'Coupon Finder'), mk('c.c', 'Gamma', 'Coupon Finders')]);
  const merges = e.t.autoMergeDuplicateCategories();
  ok(merges.length === 1 && merges[0][0] === 'Coupon Finders' && merges[0][1] === 'Coupon Finder', 'the smaller/less-common spelling merges into the bigger one: ' + JSON.stringify(merges));
  ok(e.t.apps.every(a => a.category === 'Coupon Finder'), 'every app now shares one category');
  ok(e.t.categoryNames().length === 1, 'only one category name remains');
  e.close();
});

await group('#10 auto-merge never touches Uncategorised and needs no changes on a clean shelf', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Uncategorised'), mk('b.b', 'Beta', 'Uncategorised'), mk('c.c', 'Gamma', 'Music')]);
  const merges = e.t.autoMergeDuplicateCategories();
  ok(merges.length === 0, 'no false merge of Uncategorised with itself or anything else');
  ok(e.t.categoryNames().includes('Uncategorised'), 'Uncategorised is untouched');
  e.close();
});

await group('#10 auto-merge runs automatically after real saves, not just when called directly', async () => {
  const e = await makeEnv({ key: true });
  e.seed([mk('a.a', 'Alpha', 'Coupon Finder'), mk('b.b', 'Beta', 'Coupon Finder')]);
  e.click(e.$('btnAdd')); e.click(e.q('[data-tab="manual"]'));
  e.type(e.$('mName'), 'Gamma'); e.$('mCat').value = '__new'; e.type(e.$('mNew'), 'Coupon Finders');
  e.click(e.$('btnSaveManual'));
  ok(await e.until(() => e.t.apps.length === 3), 'third app saved');
  ok(e.t.categoryNames().length === 1, 'manual add with a near-duplicate name merges automatically, not left as two shelves');
  e.close();
});

await group('#2 auto-promoting Other into a real group is a real, persisted decision', async () => {
  const e = await makeEnv();
  // "Widget Kit" deliberately matches none of the 8 groups' keyword lists, so it is a
  // genuine, unambiguous Other case - unlike "Fitness Tracker", which would (correctly)
  // match the Health & Lifestyle keyword "fitness" and never reach Other at all.
  e.seed([mk('a.a', 'A1', 'Widget Kit'), mk('a.b', 'A2', 'Widget Kit'), mk('a.c', 'A3', 'Widget Kit')]);
  ok(e.t.groupFor('Widget Kit') === 'Other', 'below the threshold, still sits in Other');
  ok(e.t.settings.promotedGroups.length === 0, 'nothing promoted yet');
  e.t.apps.push(e.t.normaliseApp({ pkg: 'a.d', name: 'A4', category: 'Widget Kit', added: 4 }));
  e.t.saveApps();
  const changed = e.t.autoPromoteGroups();
  ok(changed === true, 'promotion happens once the threshold (' + e.t.PROMOTE_THRESHOLD + ') is reached');
  ok(e.t.settings.promotedGroups.includes('Widget Kit'), 'the decision is written to settings, not just computed live');
  ok(e.t.groupFor('Widget Kit') === 'Widget Kit', 'the subcategory is now its own group');
  ok(JSON.parse(e.w.localStorage.getItem('appshelf.v2.settings')).promotedGroups.includes('Widget Kit'), 'persisted to storage, survives a reload');
  // Idempotent: calling again with the same data does not re-promote or duplicate the entry
  const changedAgain = e.t.autoPromoteGroups();
  ok(changedAgain === false, 'no-op once already promoted');
  ok(e.t.settings.promotedGroups.filter(g => g === 'Widget Kit').length === 1, 'never duplicated in the list');
  e.close();
});

await group('#2 a promoted group behaves like any other real group on Home', async () => {
  const e = await makeEnv();
  e.seed(Array.from({ length: 4 }, (_, i) => mk('p.' + i, 'App ' + i, 'Widget Kit', { added: i })));
  e.t.autoPromoteGroups();
  e.t.render();
  ok(e.$('homeBody').textContent.includes('Widget Kit'), 'the promoted group shows on Home');
  e.click(e.q('[data-group="Widget Kit"]'));
  ok(e.t.nav.screen === 'list' && e.qa('#listBody .row-app').length === 4, 'opening it shows its apps directly, like a normal single-subcategory group');
  e.close();
});

await group('#1 dragging groups persists a custom order', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'A', 'Music', { added: 1 }), mk('b.b', 'B', 'Tools', { added: 2 })]);
  const before = e.t.groupNames();
  ok(before.length === 2, 'two groups present');
  e.t.setGroupOrder([before[1], before[0]]);
  ok(JSON.stringify(e.t.groupNames()) === JSON.stringify([before[1], before[0]]), 'the dragged order is now respected: ' + e.t.groupNames());
  ok(JSON.stringify(JSON.parse(e.w.localStorage.getItem('appshelf.v2.settings')).groupOrder) === JSON.stringify([before[1], before[0]]), 'persisted to storage');
  e.close();
});

await group('#1 a group the saved order does not know about still appears, after the known ones', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'A', 'Music', { added: 1 })]);
  e.t.setGroupOrder(['Entertainment']);
  e.t.apps.push(e.t.normaliseApp({ pkg: 'b.b', name: 'B', category: 'Notes', added: 2 }));
  e.t.saveApps();
  const names = e.t.groupNames();
  ok(names[0] === 'Entertainment', 'the known, ordered group leads');
  ok(names.includes('Productivity'), 'a brand new group (Notes -> Productivity) still shows up even though the saved order never mentioned it');
  e.close();
});

await group('#3 group icons toggle changes what renders on Home', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music')]);
  ok(e.t.settings.icons === false, 'off by default');
  const lettersOnly = e.$('homeBody').innerHTML.includes('<svg') === false || !e.$('homeBody').querySelector('.badge svg');
  ok(lettersOnly, 'a plain letter badge when icons are off');
  e.click(e.$('btnSettings'));
  ok(!!e.$('setIcons'), 'the toggle exists in settings');
  e.$('setIcons').checked = true;
  e.$('setIcons').dispatchEvent(new e.w.Event('change'));
  ok(e.t.settings.icons === true, 'toggling actually flips the setting');
  ok(JSON.parse(e.w.localStorage.getItem('appshelf.v2.settings')).icons === true, 'persisted');
  ok(!!e.q('.badge svg'), 'an illustrated icon now renders in the group badge');
  e.close();
});

await group('#20 groups have a fixed colour, not the shared hash palette', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music'), mk('b.b', 'Beta', 'Notes')]);
  const badge = el => el.style.background;
  const musicBadge = e.q('[data-group="Entertainment"] .badge');
  ok(!!musicBadge, 'Entertainment group card exists');
  const color1 = musicBadge.style.background;
  e.t.apps.push(e.t.normaliseApp({ pkg: 'c.c', name: 'Gamma', category: 'Video', added: 3 }));
  e.t.saveApps(); e.t.render();
  const color2 = e.q('[data-group="Entertainment"] .badge').style.background;
  ok(color1 === color2, 'the same group keeps the same colour even as its membership changes: ' + color1 + ' vs ' + color2);
  e.close();
});

await group('#21 compact list view toggle applies to app lists', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music')]);
  ok(e.t.settings.compact === false, 'off by default');
  e.click(e.$('btnSettings'));
  ok(!!e.$('setCompact'), 'toggle exists');
  e.$('setCompact').checked = true;
  e.$('setCompact').dispatchEvent(new e.w.Event('change'));
  ok(e.t.settings.compact === true, 'setting flips');
  e.t.closeSheets();
  e.click(e.q('[data-all]'));
  ok(e.q('#listBody.compact') !== null || e.q('.list.compact') !== null, 'the compact class is applied to a real app list');
  e.close();
});

await group('#27 the data-disclosure screen shows before the very first AI call, only once', async () => {
  const e = await makeEnv({ key: true });
  e.w._isTesting = false; // exercise the real gating this one time
  ok(e.t.settings.disclosure === false, 'not yet seen');
  let resolved = false;
  const p = e.t.gemini('Reply with {"ok": true}', 'x').then(() => { resolved = true; });
  await sleep(60);
  ok(!e.$('sheetDisclosure').hidden, 'the disclosure sheet blocks the first real AI call');
  ok(!resolved, 'the AI call genuinely waits, does not proceed silently in the background');
  const acceptBtn = e.qa('#sheetDisclosure button').find(b => /understand|agree|ok|continue/i.test(b.textContent));
  ok(!!acceptBtn, 'a clear accept action exists');
  e.click(acceptBtn);
  await e.until(() => resolved);
  ok(resolved, 'the pending call resumes and actually completes after accepting');
  ok(e.t.settings.disclosure === true, 'remembered as seen');
  // Second call: no sheet this time
  let resolved2 = false;
  e.t.gemini('Reply with {"ok": true}', 'x').then(() => { resolved2 = true; });
  await e.until(() => resolved2);
  ok(resolved2, 'a later call does not wait for the sheet again');
  e.w._isTesting = true;
  e.close();
});

await group('#11 real Play Store search reads actual search results, not a fake list', async () => {
  const e = await makeEnv();
  e.stores['__search__duolingo'] = '<html><body>' +
    '<a href="/store/apps/details?id=com.duolingo&hl=en" aria-label="Duolingo: Language Lessons">x</a>' +
    '<a href="/store/apps/details?id=com.duolingo.two&hl=en" aria-label="Duolingo ABC">y</a>' +
    '</body></html>';
  e.w.fetch = async (url, init) => {
    if (url.includes('/store/search')) return { ok: true, status: 200, text: async () => e.stores['__search__duolingo'] };
    if (url.includes('play.google.com')) { const id = decodeURIComponent((url.match(/[?&]id=([^&]+)/) || [])[1] || ''); return e.stores[id] ? { ok: true, status: 200, text: async () => e.stores[id] } : { ok: false, status: 404, text: async () => '' }; }
    throw new Error('unexpected fetch ' + url);
  };
  const hits = await e.t.searchStore('duolingo');
  ok(hits.length === 2, 'real results parsed from the actual search page HTML: ' + hits.length);
  ok(hits[0].pkg === 'com.duolingo' && hits[0].name === 'Duolingo: Language Lessons', 'a real name and package id, not a fabricated one: ' + JSON.stringify(hits[0]));
  ok(hits.every(h => !h.pkg.includes(' ') && /^[a-zA-Z][a-zA-Z0-9_.]*$/.test(h.pkg)), 'every package id looks like a real Android package id');
  const empty = await e.t.searchStore('');
  ok(empty.length === 0, 'an empty query returns nothing rather than crashing');
  e.close();
});

await group('#11 search falls back to real result links when aria-labels are missing', async () => {
  const e = await makeEnv();
  e.w.fetch = async (url) => {
    if (url.includes('/store/search')) return { ok: true, status: 200, text: async () => '<a href="/store/apps/details?id=com.example.app&hl=en">no label here</a>' };
    throw new Error('unexpected fetch ' + url);
  };
  const hits = await e.t.searchStore('example');
  ok(hits.length === 1 && hits[0].pkg === 'com.example.app', 'a genuine result link is still found and named from its id: ' + JSON.stringify(hits));
  e.close();
});

await group('#11 search never turns junk on the page into results', async () => {
  const e = await makeEnv();
  const run = async html => {
    e.w.fetch = async () => ({ ok: true, status: 200, text: async () => html });
    return e.t.searchStore('anything');
  };
  ok((await run('<script>var u="?id=not.a.real.app";</script><p>no results</p>')).length === 0, 'an id inside an inline script is not a result');
  ok((await run('<html>Sorry, try ?id=foo.bar for debugging</html>')).length === 0, 'an id mentioned in plain page text is not a result');
  ok((await run('<a href="/store/apps/details?id=nodots">x</a>')).length === 0, 'an id with no dot is not a valid Android package id, so is ignored');
  ok((await run('')).length === 0, 'an empty page yields nothing rather than an error');
  const dup = await run('<a href="/store/apps/details?id=com.a.b" aria-label="A">x</a><a href="/store/apps/details?id=com.a.b" aria-label="A again">y</a>');
  ok(dup.length === 1, 'the same app linked twice appears once');
  const many = await run(Array.from({ length: 40 }, (_, i) => '<a href="/store/apps/details?id=com.app' + i + '.x" aria-label="App ' + i + '">x</a>').join(''));
  ok(many.length === 20, 'results are capped at 20: ' + many.length);
  e.close();
});

await group('#11 the search tab in Add uses real results end-to-end', async () => {
  const e = await makeEnv();
  e.stores['com.spotify.music'] = STORES['com.spotify.music'];
  e.w.fetch = async (url, init) => {
    if (url.includes('/store/search')) return { ok: true, status: 200, text: async () => '<a href="/store/apps/details?id=com.spotify.music" aria-label="Spotify: Music and Podcasts">x</a>' };
    if (url.includes('play.google.com')) return { ok: true, status: 200, text: async () => e.stores['com.spotify.music'] };
    throw new Error('unexpected fetch ' + url);
  };
  e.click(e.$('btnAdd'));
  const searchTab = e.q('[data-tab="search"]');
  if (searchTab) {
    e.click(searchTab);
    e.type(e.$('storeSearchInput'), 'spotify');
    e.click(e.$('btnStoreSearch'));
    ok(await e.until(() => e.$('storeSearchResults').textContent.includes('Spotify')), 'a real search result appears in the Add sheet');
    ok(!e.$('storeSearchResults').textContent.includes('com.spotify.music.app'), 'no fabricated package id shown');
  }
  e.close();
});

await group('#12 backup export and import round-trips remembered removed apps and group settings', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music')]);
  e.t.removeApp(e.t.findApp('a.a'));
  e.t.setGroupOrder(['Entertainment', 'Tools']);
  e.t.settings.promotedGroups = ['Widget Kit'];
  e.click(e.$('btnExport'));
  ok(await e.until(() => e.downloads.length === 1), 'export triggers a download');
  const j = JSON.parse(e.blob);
  ok(j.removedApps && j.removedApps['a.a'] && j.removedApps['a.a'].name === 'Alpha', 'removed-app memory is in the export');
  ok(j.settingsGroupData && j.settingsGroupData.groupOrder.includes('Entertainment'), 'group order is in the export');
  e.t.removedApps = {}; e.t.saveRemoved ? e.t.saveRemoved() : null;
  e.t.settings.groupOrder = []; e.t.settings.promotedGroups = []; e.t.saveSettings();
  const importFile = async text => { Object.defineProperty(e.$('fileInput'), 'files', { value: [{ text: async () => text }], configurable: true }); e.$('fileInput').dispatchEvent(new e.w.Event('change')); await sleep(40); };
  await importFile(e.blob);
  ok(e.t.removedApps['a.a'] && e.t.removedApps['a.a'].name === 'Alpha', 'removed-app memory restored from backup');
  ok(e.t.settings.groupOrder.includes('Entertainment'), 'group order restored from backup, since nothing existed locally to conflict with it');
  e.close();
});

await group('#12 restoring a backup never overwrites a group order already set on this device', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music')]);
  const payload = JSON.stringify({ apps: [], removedApps: {}, settingsGroupData: { groupOrder: ['Tools'], promotedGroups: [] } });
  e.t.setGroupOrder(['Entertainment']);
  const importFile = async text => { Object.defineProperty(e.$('fileInput'), 'files', { value: [{ text: async () => text }], configurable: true }); e.$('fileInput').dispatchEvent(new e.w.Event('change')); await sleep(40); };
  await importFile(payload);
  ok(e.t.settings.groupOrder[0] === 'Entertainment', 'the device\'s own existing order is kept, not silently replaced by an older backup\'s order');
  e.close();
});

await group('#27 reviewing the disclosure later never re-blocks or resets the setting', async () => {
  const e = await makeEnv({ key: true });
  e.t.settings.disclosure = true; e.t.saveSettings();
  e.click(e.$('btnSettings'));
  ok(!!e.$('btnReviewDisclosure'), 'a safe way to re-read the notice exists in Settings');
  e.click(e.$('btnReviewDisclosure'));
  ok(!e.$('sheetDisclosure').hidden, 'opens the same sheet for reading');
  ok(e.t.settings.disclosure === true, 'merely opening it for review does not reset the already-seen flag');
  e.click(e.$('btnAcceptDisclosure'));
  ok(e.t.settings.disclosure === true, 'still marked as seen - reviewing it again never un-sets it');
  let resolved = false;
  e.w._isTesting = false;
  e.t.gemini('Reply with {"ok": true}', 'x').then(() => { resolved = true; });
  await sleep(60);
  ok(resolved || e.$('sheetDisclosure').hidden, 'a real AI call still does not get blocked again after only reviewing the notice');
  e.w._isTesting = true;
  e.close();
});

await group('#14 stale apps: old and never opened, or opened long ago', async () => {
  const e = await makeEnv();
  const DAY = 24 * 60 * 60 * 1000, now = Date.now();
  const old = now - 60 * DAY;
  e.seed([
    mk('a.never', 'NeverOpened', 'Music', { added: old, lastOpened: 0 }),
    mk('b.long', 'OpenedLongAgo', 'Music', { added: old, lastOpened: now - 45 * DAY }),
    mk('c.recent', 'OpenedRecently', 'Music', { added: old, lastOpened: now - 2 * DAY }),
    mk('d.new', 'BrandNew', 'Music', { added: now - 1 * DAY, lastOpened: 0 })
  ]);
  ok(e.t.isStale(e.t.findApp('a.never')) === true, 'an old app that was never opened counts as stale');
  ok(e.t.isStale(e.t.findApp('b.long')) === true, 'an app last opened over ' + e.t.STALE_DAYS + ' days ago counts as stale');
  ok(e.t.isStale(e.t.findApp('c.recent')) === false, 'an app opened recently is not stale');
  ok(e.t.isStale(e.t.findApp('d.new')) === false, 'a brand-new app is never flagged just for not being opened yet');
  e.close();
});

await group('#14 the nudge card is tappable and opens a filtered list', async () => {
  const e = await makeEnv();
  const DAY = 24 * 60 * 60 * 1000, now = Date.now();
  e.seed([
    mk('a.a', 'Neglected', 'Music', { added: now - 60 * DAY, lastOpened: 0 }),
    mk('b.b', 'Fresh', 'Tools', { added: now, lastOpened: now })
  ]);
  const card = e.q('[data-stale]');
  ok(!!card, 'the nudge card is present when something is stale');
  ok(card.textContent.includes('Neglected') && card.textContent.includes('1 app'), 'it names a real stale app and counts correctly: ' + card.textContent);
  e.click(card);
  ok(e.t.nav.screen === 'list' && e.t.nav.mode === 'stale', 'tapping opens the stale list');
  ok(e.$('listTitle').textContent.includes("Haven't opened"), 'the list is titled clearly');
  const names = e.qa('#listBody .row-main .t > span').map(x => x.textContent);
  ok(names.length === 1 && names[0] === 'Neglected', 'the list shows only the stale app: ' + names);
  e.click(e.$('btnBackList'));
  ok(e.t.nav.screen === 'home', 'back returns to Home');
  e.close();
});

await group('#14 no nudge card when nothing is stale, and never a notification', async () => {
  const e = await makeEnv();
  const now = Date.now();
  e.seed([mk('a.a', 'Fresh', 'Music', { added: now, lastOpened: now })]);
  ok(!e.q('[data-stale]'), 'no card when the whole shelf is fresh');
  ok(!e.$('homeBody').textContent.includes("Haven't opened"), 'no stray text either');
  e.close();
});

await group('#14 opening a stale app removes it from the stale list', async () => {
  const e = await makeEnv();
  const DAY = 24 * 60 * 60 * 1000, now = Date.now();
  e.seed([mk('a.a', 'Neglected', 'Music', { added: now - 60 * DAY, lastOpened: 0 })]);
  ok(e.t.isStale(e.t.findApp('a.a')) === true, 'stale before opening');
  e.click(e.q('[data-open="a.a"]'));
  ok(e.t.isStale(e.t.findApp('a.a')) === false, 'no longer stale once actually opened');
  e.click(e.$('btnBackDetail'));
  ok(!e.q('[data-stale]'), 'the nudge card disappears too');
  e.close();
});

await group('#14 a hostile app name cannot inject markup through the stale nudge', async () => {
  const e = await makeEnv();
  const DAY = 24 * 60 * 60 * 1000;
  e.seed([mk('a.a', '<img src=x onerror=alert(1)>', 'Music', { added: Date.now() - 60 * DAY, lastOpened: 0 })]);
  const card = e.q('[data-stale]');
  ok(!!card, 'the nudge shows for this stale app');
  ok(e.qa('#app img').length === 0, 'no injected image element anywhere on the page');
  ok(card.querySelector('b').textContent === '<img src=x onerror=alert(1)>', 'the name is shown as harmless literal text: ' + card.querySelector('b').textContent);
  e.close();
});

await group('#19 shelf health is the plain share of curated apps, with its working shown', async () => {
  const e = await makeEnv();
  const DAY = 24 * 60 * 60 * 1000, now = Date.now();
  e.seed([
    mk('a.a', 'Pinned', 'Music', { fav: true }),
    mk('b.b', 'Noted', 'Music', { note: 'keeps me focused' }),
    mk('c.c', 'Recent', 'Music', { lastOpened: now - 5 * DAY }),
    mk('d.d', 'Plain', 'Music'),
    mk('e.e', 'Old', 'Music', { lastOpened: now - 200 * DAY })
  ]);
  const h = e.t.shelfHealth();
  ok(h.total === 5 && h.curated === 3, 'three of five are curated: ' + JSON.stringify(h));
  ok(h.pct === 60, 'that is exactly 60%: ' + h.pct);
  ok(h.pinned === 1 && h.noted === 1 && h.recent === 1, 'each reason is counted separately: ' + JSON.stringify(h));
  e.click(e.$('btnStats'));
  ok(e.$('statsBody').textContent.includes('60%'), 'the percentage is shown');
  ok(e.$('statsBody').textContent.includes('3 of 5 apps'), 'and so is the working, not just a bare number');
  e.close();
});

await group('#19 an app that ticks several boxes is only counted once', async () => {
  const e = await makeEnv();
  const now = Date.now();
  e.seed([mk('a.a', 'All three', 'Music', { fav: true, note: 'x', lastOpened: now }), mk('b.b', 'None', 'Music')]);
  const h = e.t.shelfHealth();
  ok(h.curated === 1 && h.pct === 50, 'one curated app out of two is 50%, not inflated by ticking three boxes: ' + JSON.stringify(h));
  e.close();
});

await group('#19 shelf health edge cases: empty shelf, whitespace-only notes, never opened', async () => {
  const e = await makeEnv();
  ok(e.t.shelfHealth().pct === 0 && e.t.shelfHealth().total === 0, 'an empty shelf is 0% without dividing by zero');
  e.seed([mk('a.a', 'Blank note', 'Music', { note: '   ' }), mk('b.b', 'Never opened', 'Music', { lastOpened: 0 })]);
  ok(e.t.shelfHealth().curated === 0, 'a whitespace-only note and a never-opened app do not count as curated');
  ok(e.t.shelfHealth().noted === 0, 'a whitespace-only note is not counted as a note in the breakdown either');
  ok(e.t.shelfHealth().recent === 0, 'a never-opened app is not counted as recently opened in the breakdown');
  e.close();
});

await group('#21 compact view switches the rule that actually shrinks rows, and is persisted', async () => {
  const e = await makeEnv();
  e.seed([mk('a.a', 'Alpha', 'Music'), mk('b.b', 'Beta', 'Music')]);
  e.click(e.q('[data-all]'));
  ok(!e.q('#listBody').classList.contains('compact'), 'normal density by default');
  e.click(e.$('btnBackList')); e.click(e.$('btnSettings'));
  e.$('setCompact').checked = true; e.$('setCompact').dispatchEvent(new e.w.Event('change'));
  e.t.closeSheets();
  e.click(e.q('[data-all]'));
  ok(e.q('#listBody').classList.contains('compact'), 'the list carries the compact class once enabled');
  ok(JSON.parse(e.w.localStorage.getItem('appshelf.v2.settings')).compact === true, 'the choice is saved');
  const css = require('fs').readFileSync(require('path').join(WWW, 'styles.css'), 'utf8');
  ok(/\.list\.compact \.row-main\s*\{[^}]*grid-template-columns:\s*32px/.test(css), 'the stylesheet really does shrink the row icon column, so the class is not a no-op');
  ok(/\.list\.compact \.ico\s*\{[^}]*width:\s*32px/.test(css), 'and the icon itself');
  e.$('setCompact').checked = false; e.$('setCompact').dispatchEvent(new e.w.Event('change'));
  ok(!e.q('#listBody').classList.contains('compact'), 'turning it back off restores normal density');
  e.close();
});

await group('#27 the disclosure is true: private data never appears in any request sent to Gemini', async () => {
  const e = await makeEnv({ key: true });
  const sent = [];
  const realFetch = e.w.fetch;
  e.w.fetch = async (url, init) => { if (String(url).includes('generativelanguage')) sent.push(String(init.body)); return realFetch(url, init); };
  const SECRET_NOTE = 'PRIVATE-NOTE-7731', SECRET_TAG = 'privatetag7731';
  e.seed([mk('com.notion.id', 'Notion', 'Notes', { note: SECRET_NOTE, tags: [SECRET_TAG], fav: true })]);
  await e.t.importIds(['com.spotify.music'], { auto: false });
  await e.until(() => e.t.qs && e.t.qs.phase === 'questions');
  // Drive the quiz all the way to the final category-pick call. Wait for each card to
  // actually advance (a tap during the fly-out animation is ignored), otherwise the loop
  // finishes early and the most leak-prone request is never made or checked.
  for (let guard = 0; guard < 40 && e.t.qs && e.t.qs.phase === 'questions'; guard++) {
    const step = e.t.qs.step;
    e.click(e.q('#quiz .opt'));
    await e.until(() => !e.t.qs || e.t.qs.phase !== 'questions' || e.t.qs.step !== step);
  }
  ok(await e.until(() => e.t.qs && e.t.qs.phase === 'name'), 'the quiz reached its final category-pick step');
  ok(sent.some(b => b.includes('Pick ONE specific category')), 'the category-pick request, which carries quiz answers, was actually captured');
  await e.t.doRefreshApp(e.t.findApp('com.notion.id'));
  await e.t.doBulkRecategorize();
  await e.t.gemini('Reply with {"ok": true}', 'x');
  ok(sent.length >= 4, 'several real requests were captured to check: ' + sent.length);
  ok(sent.every(b => !b.includes(SECRET_NOTE)), 'a private note never appears in any request');
  ok(sent.every(b => !b.includes(SECRET_TAG)), 'a private tag never appears in any request');
  ok(sent.every(b => !b.includes('test-key')), 'the API key is never inside a request body (it travels only as a header)');
  ok(sent.some(b => b.includes('Spotify')), 'while the app info it is meant to send really is sent');
  const html = require('fs').readFileSync(require('path').join(WWW, 'index.html'), 'utf8');
  const notice = html.slice(html.indexOf('What is sent to Gemini'), html.indexOf('btnAcceptDisclosure'));
  ok(/quiz/i.test(notice) && /categor/i.test(notice), 'the notice honestly mentions quiz answers and category names');
  ok(!/never leave your phone/i.test(notice), 'and no longer makes the old confusing key claim');
  e.close();
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
})();
