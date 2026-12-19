/* App Shelf add flows: link, manual, installed apps, and links shared into the app. */
'use strict';

let phoneApps = [];              // [{pkg, name, system}]
const picked = new Set();
let manualAi = null;             // AI text used to fill the manual form, if any

/* ---------- Shared import pipeline ---------- */
function refreshKeyHints() {
  $('keyHintLink').hidden = !!settings.key;
  $('keyHintPhone').hidden = !!settings.key;
}

/* Read store pages (3 at a time), then either sort automatically or start the quiz queue. */
async function importIds(ids, opts) {
  opts = opts || {};
  const hints = opts.hints || {};
  const fresh = ids.filter(id => !findApp(id));
  if (!fresh.length) return { added: 0, degraded: 0 };
  let done = 0;
  const drafts = await mapPool(fresh, 3, async pkg => {
    let d;
    try { d = await buildDraft(pkg, hints[pkg]); }
    catch { d = { pkg, url: 'https://play.google.com/store/apps/details?id=' + pkg, name: hints[pkg] || guessName(pkg), developer: '', icon: '', rating: '', summary: 'Details could not be loaded. You can still organise this app.', bestAt: '', features: [], suggested: UNCAT, aiGuess: false, degraded: 'store' }; }
    done++;
    if (opts.onProgress) opts.onProgress(done, fresh.length);
    return d;
  });
  const degraded = drafts.filter(d => d.degraded).length;
  closeSheets();
  if (opts.auto) {
    drafts.forEach(d => { if (!findApp(d.pkg)) commitDraft(d, d.name, d.suggested, []); });
    toast(plural(drafts.length, 'app') + ' added' + (degraded ? ' (' + degraded + ' with limited details)' : ''));
    show('home'); render();
  } else {
    queue = queue.concat(drafts);
    if (!qs) nextInQueue();
  }
  return { added: drafts.length, degraded };
}

/* ---------- Sheet and tabs ---------- */
function setAddTab(name) {
  document.querySelectorAll('#addTabs [data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
  ['link', 'search', 'manual', 'phone'].forEach(t => { $('tab-' + t).hidden = t !== name; });
  if (name === 'manual') refreshManualCats();
}
function openAdd(tab) {
  $('importErr').hidden = true; $('manualErr').hidden = true; if ($('storeSearchErr')) $('storeSearchErr').hidden = true;
  refreshKeyHints(); setAddTab(tab || 'link'); openSheet('sheetAdd');
  if ((tab || 'link') === 'link') setTimeout(() => $('importText').focus(), 60);
}

/* ---------- Search tab ---------- */
async function doStoreSearch() {
  const q = $('storeSearchInput').value.trim();
  const err = $('storeSearchErr'); err.hidden = true;
  const resultsDiv = $('storeSearchResults'); resultsDiv.innerHTML = '';
  if (!q) return;
  const btn = $('btnStoreSearch'); btn.disabled = true; btn.textContent = 'Searching…';
  try {
    const hits = await searchStore(q);
    if (!hits.length) {
      err.textContent = "No results. The Play Store search page may have changed, or try the Link tab with the app's URL instead.";
      err.hidden = false;
      return;
    }
    resultsDiv.innerHTML = hits.map(h => {
      const have = !!findApp(h.pkg);
      return '<div class="row-app" style="padding:8px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center">' +
        '<div style="min-width:0"><div class="t" style="font-weight:600">' + esc(h.name) + '</div><div class="s" style="font-size:12px;color:var(--muted)">' + esc(h.pkg) + '</div></div>' +
        (have ? '<span class="have" style="font-size:12px;color:var(--muted)">Added</span>' : '<button class="btn small btnStoreSearchAdd" data-pkg="' + esc(h.pkg) + '" data-name="' + esc(h.name) + '">Add</button>') +
        '</div>';
    }).join('');
    resultsDiv.querySelectorAll('.btnStoreSearchAdd').forEach(b => {
      b.onclick = async () => {
        b.disabled = true; b.textContent = 'Adding…';
        await importIds([b.dataset.pkg], { auto: false, hints: { [b.dataset.pkg]: b.dataset.name } });
      };
    });
  } catch (e) {
    err.textContent = 'Search failed: ' + (e && e.message || 'unknown error'); err.hidden = false;
  } finally { btn.disabled = false; btn.textContent = 'Search'; }
}

/* ---------- Link tab ---------- */
async function doLinkImport() {
  const err = $('importErr'); err.hidden = true;
  const ids = extractIds($('importText').value);
  if (!ids.length) { err.textContent = 'No app found. Paste a link that contains ?id= from the Play Store.'; err.hidden = false; return; }
  const fresh = ids.filter(id => !findApp(id));
  if (!fresh.length) { err.textContent = 'These apps are already on your shelf.'; err.hidden = false; return; }
  const btn = $('btnDoImport');
  btn.disabled = true; btn.textContent = 'Reading store…';
  try {
    await importIds(fresh, { auto: $('autoLink').checked, onProgress: (d, n) => { btn.textContent = 'Reading ' + d + ' of ' + n + '…'; } });
    $('importText').value = '';
  } finally { btn.disabled = false; btn.textContent = 'Import'; }
}

/* ---------- Manual tab ---------- */
function refreshManualCats() {
  const cats = categoryNames();
  $('mCat').innerHTML = catOptionsHtml(cats[0] || '');
  if (!cats.length) $('mCat').value = '__new';
  $('mNewWrap').hidden = $('mCat').value !== '__new';
}
function resetManual() {
  ['mName', 'mSummary', 'mTags', 'mLink', 'mNew', 'mDesc'].forEach(id => { $(id).value = ''; });
  manualAi = null; $('manualErr').hidden = true; refreshManualCats();
}
async function manualAiFill() {
  const err = $('manualErr'); err.hidden = true;
  const name = $('mName').value.trim();
  const desc = $('mDesc').value.trim();
  if (!name) { err.textContent = 'Type the app name first.'; err.hidden = false; $('mName').focus(); return; }
  if (!settings.key) { err.textContent = 'Add your Gemini key in Settings to use AI fill.'; err.hidden = false; return; }
  const btn = $('btnAiFill'); btn.disabled = true; btn.textContent = 'Thinking…';
  try {
    let r;
    if (desc) {
      r = await analyseApp({ title: name, description: desc, developer: '', category: '' });
    } else {
      r = await analyseName(name);
    }
    manualAi = { summary: String(r.summary || ''), bestAt: String(r.bestAt || ''), features: Array.isArray(r.features) ? r.features.slice(0, 4).map(String) : [] };
    if (manualAi.summary) $('mSummary').value = manualAi.summary;
    // r.subcategory is the specific label (e.g. "Coupon Finder"); r.suggestedCategory is
    // the broad fixed group - only the subcategory belongs in the app's own category field.
    const cat = matchCategory(r.subcategory || '');
    if (cat && cat !== UNCAT) {
      if (![...$('mCat').options].some(o => o.value === cat)) { $('mCat').insertBefore(new Option(cat, cat), $('mCat').lastElementChild); }
      $('mCat').value = cat; $('mNewWrap').hidden = true;
    }
  } catch (e) {
    err.textContent = 'AI fill did not work. Check your key and connection, or type the details yourself.'; err.hidden = false;
  } finally { btn.disabled = false; btn.textContent = 'Fill with AI'; }
}
function saveManual() {
  const err = $('manualErr'); err.hidden = true;
  const name = $('mName').value.trim();
  if (!name) { err.textContent = 'Give the app a name.'; err.hidden = false; $('mName').focus(); return; }
  let cat = $('mCat').value;
  if (cat === '__new') cat = exactCategory($('mNew').value);
  if (!cat || cat === '__new') { err.textContent = 'Pick a category or name a new one.'; err.hidden = false; return; }
  const link = $('mLink').value.trim();
  let pkg;
  if (link) {
    const ids = extractIds(link);
    if (!ids.length) { err.textContent = 'That link has no ?id= part. Leave it empty or paste a Play Store link.'; err.hidden = false; return; }
    pkg = ids[0];
    if (findApp(pkg)) { err.textContent = 'That app is already on your shelf.'; err.hidden = false; return; }
  } else {
    pkg = 'manual.' + slug(name) + '.' + Date.now().toString(36);
  }
  const summary = $('mSummary').value.trim();
  const usedAi = !!(manualAi && summary && summary === manualAi.summary);
  const app = normaliseApp({
    pkg, url: link ? 'https://play.google.com/store/apps/details?id=' + pkg : '', name, summary,
    bestAt: usedAi ? manualAi.bestAt : '', features: usedAi ? manualAi.features : [],
    category: cat, tags: parseTags($('mTags').value), aiGuess: usedAi, added: Date.now()
  });
  apps.unshift(app); saveApps(); autoMergeDuplicateCategories(); autoPromoteGroups(); closeSheets(); resetManual();
  toast(app.name + ' saved to ' + app.category);
  show('home'); render();
}

/* ---------- Phone tab (installed apps) ---------- */
function shownPhoneApps() {
  const q = $('phoneSearch').value.trim().toLowerCase();
  const hide = $('hideSystem').checked;
  return phoneApps.filter(a => (!hide || !a.system) && (!q || a.name.toLowerCase().includes(q) || a.pkg.toLowerCase().includes(q)));
}
function renderPhoneList() {
  const list = shownPhoneApps();
  $('pickList').innerHTML = list.length ? list.map(a => {
    const have = !!findApp(a.pkg);
    return '<label><input type="checkbox" data-pkg="' + esc(a.pkg) + '"' + (have ? ' disabled' : '') + (picked.has(a.pkg) ? ' checked' : '') + '>' +
      '<div style="min-width:0"><div class="n">' + esc(a.name) + '</div><div class="p">' + esc(a.pkg) + '</div></div>' + (have ? '<span class="have">Added</span>' : '') + '</label>';
  }).join('') : '<div class="empty" style="padding:24px">No apps match.</div>';
  const n = picked.size;
  $('btnImportPicked').disabled = !n;
  $('btnImportPicked').textContent = n ? 'Import ' + n : 'Import';
}
async function scanPhone() {
  const msg = $('phoneMsg'); msg.hidden = false; msg.className = 'msg';
  const p = isNative() ? nativePlugin('AppShelfNative') : null;
  if (!p) { msg.className = 'msg err'; msg.textContent = 'Scanning installed apps only works in the Android app. Use the Link or Manual tab here.'; return; }
  const btn = $('btnScan'); btn.disabled = true; btn.textContent = 'Scanning…'; msg.textContent = '';
  try {
    const r = await p.getInstalledApps();
    phoneApps = (r && Array.isArray(r.apps) ? r.apps : []).filter(a => a && a.pkg && a.name)
      .map(a => ({ pkg: String(a.pkg), name: String(a.name), system: !!a.system }))
      .sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: 'base' }));
    if (!phoneApps.length) { msg.className = 'msg err'; msg.textContent = 'No apps were returned. The phone-scan plugin may not be installed. See BUILD.md.'; return; }
    picked.clear(); msg.hidden = true;
    $('phoneIntro').hidden = true; $('phoneList').hidden = false; refreshKeyHints(); renderPhoneList();
  } catch (e) {
    msg.className = 'msg err'; msg.textContent = 'Could not read the installed apps. The phone-scan plugin may not be installed. See BUILD.md.';
  } finally { btn.disabled = false; btn.textContent = 'Scan my phone'; }
}
async function importPicked() {
  const ids = [...picked].filter(id => !findApp(id));
  if (!ids.length) return;
  const hints = {}; phoneApps.forEach(a => { hints[a.pkg] = a.name; });
  const btn = $('btnImportPicked'); btn.disabled = true; btn.textContent = 'Reading…';
  try {
    await importIds(ids, { auto: $('autoPhone').checked, hints, onProgress: (d, n) => { btn.textContent = 'Reading ' + d + ' of ' + n + '…'; } });
    picked.clear();
    $('phoneIntro').hidden = false; $('phoneList').hidden = true;
  } finally { btn.disabled = false; renderPhoneList(); }
}

/* ---------- Links shared into the app from the Play Store ---------- */
function handleSharedText(text) {
  const ids = extractIds(text);
  if (!ids.length) { toast('That shared text has no Play Store link.'); return; }
  const fresh = ids.filter(id => !findApp(id));
  if (!fresh.length) { toast('Already on your shelf.'); const a = findApp(ids[0]); if (a) { nav.from = 'home'; nav.appPkg = a.pkg; show('detail'); } return; }
  closeSheets();
  toast('Reading ' + plural(fresh.length, 'store page') + '…');
  importIds(fresh, { auto: false });
}
async function initShareIntake() {
  const p = isNative() ? nativePlugin('AppShelfNative') : null;
  if (!p) return;
  try { await p.addListener('shareReceived', d => { if (d && d.text) handleSharedText(d.text); }); } catch {}
  try { const r = await p.getSharedText(); if (r && r.text) handleSharedText(r.text); } catch {}
}

/* ---------- Wiring ---------- */
function initAdd() {
  $('btnAdd').addEventListener('click', () => openAdd('link'));
  $('addTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { setAddTab(b.dataset.tab); refreshKeyHints(); } });
  $('btnDoImport').addEventListener('click', doLinkImport);
  $('mCat').addEventListener('change', e => { $('mNewWrap').hidden = e.target.value !== '__new'; });
  $('btnAiFill').addEventListener('click', manualAiFill);
  $('btnSaveManual').addEventListener('click', saveManual);
  $('btnScan').addEventListener('click', scanPhone);
  $('phoneSearch').addEventListener('input', renderPhoneList);
  $('hideSystem').addEventListener('change', renderPhoneList);
  $('pickList').addEventListener('change', e => {
    const c = e.target.closest('input[data-pkg]'); if (!c) return;
    if (c.checked) picked.add(c.dataset.pkg); else picked.delete(c.dataset.pkg);
    const n = picked.size; $('btnImportPicked').disabled = !n; $('btnImportPicked').textContent = n ? 'Import ' + n : 'Import';
  });
  $('btnPickAll').addEventListener('click', () => { shownPhoneApps().forEach(a => { if (!findApp(a.pkg)) picked.add(a.pkg); }); renderPhoneList(); });
  $('btnImportPicked').addEventListener('click', importPicked);
  if ($('btnStoreSearch')) $('btnStoreSearch').addEventListener('click', doStoreSearch);
  if ($('storeSearchInput')) $('storeSearchInput').addEventListener('keydown', e => { if (e.key === 'Enter') doStoreSearch(); });
}
