/* App Shelf settings: theme, Gemini key, quiz length, backup and restore. */
'use strict';

function refreshThemeSeg() {
  document.querySelectorAll('#themeSeg [data-theme]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.theme === settings.theme)));
}
function openSettings() {
  $('keyInput').value = settings.key;
  $('qCount').value = String(settings.qCount || 12);
  if ($('setCompact')) $('setCompact').checked = !!settings.compact;
  if ($('setIcons')) $('setIcons').checked = !!settings.icons;
  $('keyMsg').hidden = true;
  $('aboutLine').textContent = 'App Shelf ' + APP_VERSION + '. All data stays on this phone.';
  refreshThemeSeg();
  if ($('groupOrderList')) renderGroupOrder();
  openSheet('sheetSettings');
}

function renderGroupOrder() {
  const names = groupNames();
  $('groupOrderList').innerHTML = names.map((n, i) =>
    '<div class="row-app" style="padding:8px;justify-content:space-between;cursor:default">' +
    '<span>' + esc(n) + '</span>' +
    '<div class="row">' +
    (i > 0 ? '<button class="btn small ghost" data-move-up="' + esc(n) + '">↑</button>' : '') +
    (i < names.length - 1 ? '<button class="btn small ghost" data-move-down="' + esc(n) + '">↓</button>' : '') +
    '</div></div>'
  ).join('');
  $('groupOrderList').querySelectorAll('[data-move-up]').forEach(b => b.onclick = () => moveGroup(b.dataset.moveUp, -1));
  $('groupOrderList').querySelectorAll('[data-move-down]').forEach(b => b.onclick = () => moveGroup(b.dataset.moveDown, 1));
}

function moveGroup(name, dir) {
  const names = groupNames();
  const idx = names.indexOf(name);
  if (idx < 0) return;
  const target = idx + dir;
  if (target < 0 || target >= names.length) return;
  const other = names[target];
  names[idx] = other;
  names[target] = name;
  settings.groupOrder = names;
  saveSettings();
  renderGroupOrder();
  render();
}

/* Keep only sane, expected fields from a backup file. */
function sanitiseImported(x) {
  if (!x || typeof x !== 'object' || !x.pkg || !x.name) return null;
  const s = (v, n) => String(v == null ? '' : v).slice(0, n);
  return normaliseApp({
    pkg: s(x.pkg, 120), url: s(x.url, 300), name: s(x.name, 80), developer: s(x.developer, 80), icon: s(x.icon, 400),
    rating: s(x.rating, 8), summary: s(x.summary, 300), bestAt: s(x.bestAt, 120), note: s(x.note, 200),
    category: s(x.category, 24), fav: !!x.fav, aiGuess: !!x.aiGuess,
    features: (Array.isArray(x.features) ? x.features : []).slice(0, 6).map(v => s(v, 60)),
    tags: (Array.isArray(x.tags) ? x.tags : []).slice(0, 6).map(v => s(v, 24)),
    added: Number(x.added) || Date.now(), opened: Number(x.opened) || 0, lastOpened: Number(x.lastOpened) || 0,
    storeCategory: s(x.storeCategory, 24), aiReason: s(x.aiReason, 200)
  });
}

async function exportBackup() {
  const payload = JSON.stringify({ app: 'appshelf', version: 2, exported: new Date().toISOString(), apps, removedApps, settingsGroupData: { groupOrder: settings.groupOrder, promotedGroups: settings.promotedGroups } }, null, 2);
  const name = 'app-shelf-backup.json';
  try {
    const fs = isNative() ? nativePlugin('Filesystem') : null, share = isNative() ? nativePlugin('Share') : null;
    if (fs && share) {
      const w = await fs.writeFile({ path: name, data: payload, directory: 'CACHE', encoding: 'utf8' });
      await share.share({ title: 'App Shelf backup', url: w.uri });
    } else {
      const blob = new Blob([payload], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    toast('Backup exported');
  } catch { toast('Export failed. Try again.'); }
}

async function importBackup(file) {
  try {
    const j = JSON.parse(await file.text());
    const incoming = Array.isArray(j) ? j : j && j.apps;
    if (!Array.isArray(incoming)) throw new Error('bad');
    let added = 0;
    incoming.forEach(x => {
      const app = sanitiseImported(x);
      if (app && !findApp(app.pkg)) { apps.push(app); added++; }
    });
    // Merge remembered-removed-app info too (#12), so restoring a backup on a fresh
    // install still offers to refill an app's old details if you re-add it.
    if (j && j.removedApps && typeof j.removedApps === 'object' && !Array.isArray(j.removedApps)) {
      Object.keys(j.removedApps).forEach(pkg => {
        const r = j.removedApps[pkg];
        if (!r || typeof r !== 'object' || !r.name) return;
        const s2 = (v, n) => String(v == null ? '' : v).slice(0, n);
        removedApps[pkg] = {
          name: s2(r.name, 80), category: s2(r.category, 24), note: s2(r.note, 200),
          tags: (Array.isArray(r.tags) ? r.tags : []).slice(0, 6).map(v => s2(v, 24)),
          removedAt: Number(r.removedAt) || Date.now()
        };
      });
      saveRemoved();
    }
    // Group order and promotions (#1, #2) are quality-of-life, not critical data - merge
    // them only if the shelf has no groups configured yet, so restoring a backup never
    // silently overwrites arrangements made on this device since the backup was taken.
    if (j && j.settingsGroupData && !settings.groupOrder.length && !settings.promotedGroups.length) {
      if (Array.isArray(j.settingsGroupData.groupOrder)) settings.groupOrder = j.settingsGroupData.groupOrder.slice(0, 20);
      if (Array.isArray(j.settingsGroupData.promotedGroups)) settings.promotedGroups = j.settingsGroupData.promotedGroups.slice(0, 20);
      saveSettings();
    }
    saveApps(); closeSheets(); show('home');
    toast(added ? plural(added, 'app') + ' restored' : 'Nothing new to restore');
  } catch { toast('That file is not a valid backup.'); }
}

async function testKey() {
  const m = $('keyMsg');
  settings.key = $('keyInput').value.trim(); saveSettings(); refreshKeyHints();
  m.hidden = false; m.className = 'msg'; m.textContent = 'Testing…';
  try {
    const r = await gemini('Reply with {"ok": true}', 'Schema: {"ok": boolean}');
    m.className = r && r.ok ? 'msg ok' : 'msg'; m.textContent = r && r.ok ? 'Key works.' : 'Key responded, but the reply was unexpected.';
  } catch (e) {
    m.className = 'msg err'; m.textContent = e.message === 'NO_KEY' ? 'Paste a key first.' : 'That key did not work. Check it and your connection.';
  }
}

/* Re-asks AI for every app's subcategory (#8), using the same real analysis buildDraft
 * uses: a real Play Store app (one whose pkg looks like a package id, not a manual entry)
 * gets analyseApp with its actual store text re-fetched; a manual-only app gets analyseName
 * from its saved name. Stores the specific subcategory AI returns, never the broad group -
 * the same distinction buildDraft() already gets right, kept consistent here too. */
async function doBulkRecategorize() {
  toast('Re-categorizing ' + apps.length + ' apps…');
  let ok = 0, failed = 0;
  await mapPool(apps.slice(), 3, async app => {
    try {
      let r;
      if (!app.pkg.startsWith('manual.')) {
        let store = null;
        try { store = await scrapeStore(app.pkg); } catch { /* fall through to name-only */ }
        r = store ? await analyseApp(store) : await analyseName(app.name);
      } else {
        r = await analyseName(app.name);
      }
      const subcat = r && r.subcategory;
      if (subcat) {
        app.category = matchCategory(subcat);
        app.aiReason = String((r && r.categoryReason) || app.aiReason || '');
        ok++;
      } else { failed++; }
    } catch { failed++; }
  });
  saveApps(); autoMergeDuplicateCategories(); autoPromoteGroups(); render();
  toast(ok + ' of ' + apps.length + ' apps re-categorized' + (failed ? ', ' + failed + ' failed' : ''));
}

function initSettings() {
  $('btnSettings').addEventListener('click', openSettings);
  $('themeSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-theme]'); if (!b) return;
    settings.theme = b.dataset.theme; saveSettings(); applyTheme(); refreshThemeSeg();
  });
  $('btnSaveKey').addEventListener('click', () => {
    settings.key = $('keyInput').value.trim(); saveSettings(); refreshKeyHints();
    const m = $('keyMsg'); m.hidden = false; m.className = 'msg ok'; m.textContent = settings.key ? 'Key saved.' : 'Key removed.';
  });
  $('btnTestKey').addEventListener('click', testKey);
  $('qCount').addEventListener('change', e => { settings.qCount = +e.target.value; saveSettings(); });
  if ($('setCompact')) { $('setCompact').addEventListener('change', e => { settings.compact = e.target.checked; saveSettings(); render(); }); }
  if ($('setIcons')) { $('setIcons').addEventListener('change', e => { settings.icons = e.target.checked; saveSettings(); render(); }); }
  if ($('btnReviewDisclosure')) { $('btnReviewDisclosure').addEventListener('click', () => { closeSheets(); openSheet('sheetDisclosure'); }); }
  if ($('btnBulkAiRecategorize')) {
    $('btnBulkAiRecategorize').addEventListener('click', () => {
      if (!settings.key) { toast('Add your Gemini key in Settings first.'); return; }
      if (!apps.length) { toast('No apps to re-categorize.'); return; }
      actionSheet('Bulk re-categorize?', 'Re-asks AI for all ' + apps.length + ' apps on your shelf. Uses your Gemini quota and may take a while.', [
        { label: 'Re-categorize all ' + apps.length + ' apps', fn: doBulkRecategorize },
        { label: 'Cancel', fn: () => {} }
      ]);
    });
  }
  $('btnExport').addEventListener('click', exportBackup);
  $('btnImportFile').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) importBackup(f); });
  $('btnClearAll').addEventListener('click', () => {
    if (!apps.length) { toast('Shelf is already empty'); return; }
    const snapshot = apps.slice();
    apps = []; saveApps(); closeSheets(); show('home');
    toast('All apps deleted', 'Undo', () => { apps = snapshot; saveApps(); render(); });
  });
}
