/* App Shelf data sources: Play Store page reader and Gemini calls. */
'use strict';

const GEMINI_MODEL = 'gemini-2.5-flash';
let GEMINI_RETRY_MS = 2500;
let pendingAi = null;

/* ---------- Play Store ---------- */
function decodeHtml(s) { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; }
function metaContent(html, prop) {
  const safe = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const a = html.match(new RegExp('<meta[^>]+(?:property|name|itemprop)=["\']' + safe + '["\'][^>]*content=["\']([^"\']*)["\']', 'i'));
  if (a) return decodeHtml(a[1]);
  const b = html.match(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name|itemprop)=["\']' + safe + '["\']', 'i'));
  return b ? decodeHtml(b[1]) : '';
}
function firstAuthor(a) {
  if (!a) return '';
  if (Array.isArray(a)) return (a[0] && a[0].name) || '';
  return a.name || '';
}
/* The og:description meta tag is a one-line marketing snippet, not the app's real
 * "About this app" text. The full text (what the app does, what it integrates with,
 * how it works) only exists in a large inline JSON blob Google embeds in the page for
 * its own rendering. Pull the longest plausible paragraph out of that blob; if Google's
 * markup has changed and nothing matches, callers still get the short meta description. */
function longDescription(html) {
  const candidates = [];
  const reBlob = /AF_initDataCallback\(\{[\s\S]*?data:\s*(\[[\s\S]*?\])\s*,\s*sideChannel/g;
  let m;
  while ((m = reBlob.exec(html))) {
    let arr;
    try { arr = JSON.parse(m[1]); } catch { continue; }
    (function walk(node, depth) {
      if (depth > 12 || candidates.length > 400) return;
      if (typeof node === 'string') {
        // Real descriptions are prose: several words, real sentence punctuation, no markup/JS noise.
        if (node.length >= 120 && node.length <= 6000 && /[.!?]/.test(node) && / .+ .+ / .test(node) && !/^https?:\/\//.test(node) && !/function\s*\(|<[a-z]/i.test(node)) {
          candidates.push(node);
        }
        return;
      }
      if (Array.isArray(node)) node.forEach(c => walk(c, depth + 1));
    })(arr, 0);
  }
  if (!candidates.length) return '';
  // The real "About this app" text is consistently the longest prose block on the page.
  candidates.sort((a, b) => b.length - a.length);
  return decodeHtml(candidates[0]).replace(/\\n/g, '\n').trim();
}

/* Search the real Play Store by name (#11): reads Google's own public search results
 * page the same defensive way scrapeStore() reads a single app's page - no third-party
 * API, no key, nothing paid. Google's search page has no stable machine-readable data
 * block for each result (unlike a single app's page), so names are pulled from the
 * aria-label Google puts on each result link, which is the most stable text available.
 * Returns [] rather than throwing if the page structure has changed, so callers can
 * fall back to "type the package link directly" instead of showing a broken list. */
async function searchStore(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  const url = 'https://play.google.com/store/search?q=' + encodeURIComponent(q) + '&c=apps&hl=en&gl=US';
  const html = await httpGet(url);
  const seen = new Set();
  const out = [];
  // Each result is an <a> to a details page; Google gives these an aria-label with the
  // app's display name, which survives markup changes better than a specific class name.
  const re = /<a[^>]+href="[^"]*\/store\/apps\/details\?id=([a-zA-Z][a-zA-Z0-9_.]*)[^"]*"[^>]*aria-label="([^"]*)"/g;
  let m;
  while ((m = re.exec(html))) {
    const pkg = m[1], name = decodeHtml(m[2]).trim();
    if (seen.has(pkg) || !name) continue;
    seen.add(pkg);
    out.push({ pkg, name });
    if (out.length >= 20) break;
  }
  if (!out.length) {
    // No aria-labels: still trust ONLY real result links (an <a> whose href is a details
    // page) - never ids that merely appear in inline scripts or page text, which would
    // surface junk as if it were a genuine search hit. The name falls back to a guess from
    // the package id, and is honest about it by being shown with the id underneath.
    const linkRe = /<a[^>]+href="[^"]*\/store\/apps\/details\?id=([a-zA-Z][a-zA-Z0-9_.]*)[^"]*"/g;
    let lm;
    while ((lm = linkRe.exec(html))) {
      const pkg = lm[1];
      if (seen.has(pkg) || !/\./.test(pkg)) continue;
      seen.add(pkg);
      out.push({ pkg, name: guessName(pkg) });
      if (out.length >= 20) break;
    }
  }
  return out;
}

async function scrapeStore(pkg) {
  const url = 'https://play.google.com/store/apps/details?id=' + encodeURIComponent(pkg) + '&hl=en&gl=US';
  const html = await httpGet(url);
  let title = metaContent(html, 'og:title') || (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '';
  title = decodeHtml(title).replace(/\s*[-\u2013]\s*Apps on Google Play\s*$/i, '').trim();
  if (!title) throw new Error('Store page not readable');
  const shortDescription = metaContent(html, 'og:description') || metaContent(html, 'description');
  let description = shortDescription;
  try {
    const full = longDescription(html);
    // Only trust the extracted blob if it is genuinely fuller than the short snippet;
    // otherwise the short, definitely-real snippet is safer than a mis-extracted guess.
    if (full && full.length > shortDescription.length + 40) description = full;
  } catch { /* keep the short description */ }
  const icon = safeUrl(metaContent(html, 'og:image'));
  let developer = '', category = '', rating = '';
  const ld = html.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
  if (ld) {
    try {
      const j = JSON.parse(ld[1]);
      developer = firstAuthor(j.author);
      category = j.applicationCategory || '';
      rating = (j.aggregateRating && j.aggregateRating.ratingValue) || '';
    } catch { /* markup changed: keep the fallbacks */ }
  }
  category = String(category).replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  return { title, description, shortDescription, icon, developer, category, rating: rating ? String(rating) : '' };
}

/* ---------- Gemini ---------- */
async function gemini(prompt, schemaHint) {
  if (!settings.key) throw new Error('NO_KEY');
  // Manual text ingest or bulk imports skip disclosure if already seen
  if (!settings.disclosure && !window._isTesting) {
    return new Promise((resolve, reject) => {
      window._pendingAiCall = () => gemini(prompt, schemaHint).then(resolve).catch(reject);
      openSheet('sheetDisclosure');
    });
  }
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + GEMINI_MODEL + ':generateContent';
  const body = {
    contents: [{ parts: [{ text: prompt + '\n\nReturn only valid JSON. ' + schemaHint }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.4 }
  };
  let data;
  try { data = await httpPostJson(url, { 'x-goog-api-key': settings.key }, body); }
  catch (e) {
    if (!String(e && e.message).includes('429')) throw e;
    await sleep(GEMINI_RETRY_MS);            // free keys have a low per-minute limit: wait once and retry
    data = await httpPostJson(url, { 'x-goog-api-key': settings.key }, body);
  }
  const parts = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts;
  const text = parts ? parts.map(p => p.text || '').join('') : '';
  if (!text) throw new Error('Empty AI response');
  return JSON.parse(text.replace(/```json|```/g, '').trim());
}

async function analyseApp(store) {
  const prompt = 'You help organise Android apps. Using only the Play Store text below, describe the app.\nName: ' + store.title +
    '\nDeveloper: ' + store.developer + '\nStore category: ' + store.category +
    '\nFull "About this app" text from the store listing:\n' + (store.description || '').slice(0, 4000) +
    '\n\nFixed top-level groups to file this app under: ' + GROUP_NAMES.join(', ') + ', or Other if truly none fit.';
  const hint = 'Schema: {"summary": one plain sentence under 22 words on what the app does, specific to what this app actually does (not a generic category description), "bestAt": short phrase under 12 words on what it does best, "features": array of 3 to 4 short feature phrases pulled from concrete things the description says the app does, "suggestedCategory": exactly one of the fixed group names given above, "subcategory": a specific 1-3 word Title Case label for what this app actually is (e.g. "Coupon Finder", "Habit Tracker", "Language Learning") - be precise about what makes this app different, not a generic restatement of the group, "categoryReason": one short sentence under 20 words explaining why this subcategory fits, in plain language a person would understand}. Read the full text carefully: do not just restate the store category. Do not invent facts the text does not support.';
  return gemini(prompt, hint);
}

async function analyseName(name) {
  const prompt = 'A user is adding an Android app by name only. App name: ' + name +
    '\n\nFixed top-level groups to file this app under: ' + GROUP_NAMES.join(', ') + ', or Other if truly none fit.';
  const hint = 'Schema: {"summary": one plain sentence under 22 words on what this kind of app does, "bestAt": short phrase under 12 words, "features": array of 3 short phrases, "suggestedCategory": exactly one of the fixed group names given above, "subcategory": a specific 1-3 word Title Case label for what this app is, "categoryReason": one short sentence under 20 words explaining the guess}. If you do not recognise the app, describe it cautiously from its name and keep the summary generic.';
  return gemini(prompt, hint);
}

async function makeQuiz(app) {
  const n = settings.qCount || 12;
  const prompt = 'Write ' + n + ' multiple-choice questions to help a person file this Android app into the right category on their personal shelf.\nApp: ' + app.name + '\nWhat it does: ' + app.summary;
  const hint = 'Schema: array of {"q": question under 14 words, "options": array of 3 or 4 short options under 8 words}. Cover: main use, how often, where or when, work vs study vs leisure, what it replaces, how essential it is, how it feels to use. Tailor to the app. Plain friendly language.';
  const qs = await gemini(prompt, hint);
  const clean = (Array.isArray(qs) ? qs : []).filter(q => q && q.q && Array.isArray(q.options) && q.options.length >= 2)
    .map(q => ({ q: String(q.q), options: q.options.slice(0, 4).map(String) }));
  if (clean.length < 8) throw new Error('bad quiz');
  return clean.slice(0, 15);
}

async function suggestFromAnswers(app, qs, ans) {
  const existing = categoryNames().join(', ') || 'none yet';
  const qa = qs.map((q, i) => q.q + ' -> ' + (ans[i] || 'skipped')).join('\n');
  const prompt = 'Pick ONE specific category for this app on a personal shelf.\nApp: ' + app.name + ' (' + app.summary + ')\nCategories already on this shelf (reuse one if it truly fits): ' + existing +
    '\nAnswers:\n' + qa;
  const hint = 'Schema: {"name": friendly display name (keep the original if good), "category": a specific 1-3 word Title Case label for what this app actually is (e.g. "Coupon Finder", not a broad group like "Shopping"), reuse an existing category from the list above if it truly fits, "reason": under 18 words}.';
  return gemini(prompt, hint);
}

function fallbackQuiz() {
  return [
    { q: 'What do you mainly use this app for?', options: ['Work', 'Study', 'Fun', 'Daily life'] },
    { q: 'How often do you open it?', options: ['Every day', 'Weekly', 'Occasionally', 'Rarely'] },
    { q: 'Where do you usually use it?', options: ['At home', 'On the move', 'At work or school', 'Anywhere'] },
    { q: 'Would you miss it if it vanished?', options: ['Very much', 'A little', 'Not really'] },
    { q: 'Does it replace something else?', options: ['A physical thing', 'Another app', 'Nothing'] },
    { q: 'Creating or consuming?', options: ['Creating', 'Consuming', 'Both', 'Neither'] },
    { q: 'Do you use it alone or with others?', options: ['Alone', 'With friends', 'With family', 'With colleagues'] },
    { q: 'How would you describe it?', options: ['A must-have tool', 'A helpful extra', 'A guilty pleasure'] },
    { q: 'How long is a typical session?', options: ['Seconds', 'A few minutes', 'Long sessions'] },
    { q: 'Does it cost you money?', options: ['Free', 'Subscription', 'One-time purchase'] },
    { q: 'How did you find this app?', options: ['A friend', 'Search', 'An ad', 'Came with the phone'] },
    { q: 'Would you recommend it?', options: ['Definitely', 'Maybe', 'No'] }
  ];
}

/* Build a draft app from a package ID: store page first, then Gemini, with fallbacks. */
async function buildDraft(pkg, hintName) {
  const url = 'https://play.google.com/store/apps/details?id=' + pkg;
  let store = null, ai = null, degraded = '';
  try { store = await scrapeStore(pkg); } catch { degraded = 'store'; }
  if (store && settings.key) { try { ai = await analyseApp(store); } catch { degraded = degraded || 'ai'; } }
  else if (!store && settings.key) { try { ai = await analyseName(hintName || guessName(pkg)); } catch { degraded = degraded || 'ai'; } }
  const snippet = store && store.description ? store.description.replace(/\s+/g, ' ').slice(0, 140) : '';
  // The app's stored .category is the specific *subcategory* (e.g. "Coupon Finder"),
  // never the fixed group name (e.g. "Shopping & Finance") - the group is always derived
  // from the subcategory by groupFor(), so it never needs to be stored separately.
  const subcat = (ai && ai.subcategory) || (store && store.category) || UNCAT;
  return {
    pkg, url,
    name: (store && store.title) || hintName || guessName(pkg),
    developer: (store && store.developer) || '',
    icon: (store && store.icon) || '',
    rating: (store && store.rating) || '',
    summary: (ai && ai.summary) || snippet || 'Details could not be loaded. You can still organise this app.',
    bestAt: (ai && ai.bestAt) || '',
    features: (ai && Array.isArray(ai.features)) ? ai.features.slice(0, 4).map(String) : [],
    suggested: matchCategory(subcat),
    suggestedGroup: (ai && GROUP_NAMES.includes(ai.suggestedCategory)) ? ai.suggestedCategory : groupFor(subcat),
    // The store's own raw category, kept separately from the AI's subcategory choice so
    // the two can be shown side by side on the detail screen when they disagree (#7).
    storeCategory: (store && store.category) || '',
    // The one-sentence reason AI chose this subcategory, shown on tap (#28).
    aiReason: (ai && String(ai.categoryReason || '')) || '',
    aiGuess: !store && !!ai,
    degraded
  };
}
