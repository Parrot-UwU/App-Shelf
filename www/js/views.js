/* App Shelf views: navigation, screens, menus, edit, move, categories. */
'use strict';

const nav = { screen: 'home', mode: null, value: null, appPkg: null, query: '', from: 'home', groupFrom: null };
let editing = null;
let moving = null;
let renaming = null;

/* ---------- Small builders ---------- */
function cssUrl(u) { return String(u).replace(/['"()\\\s]/g, encodeURIComponent); }
function icoHtml(a) {
  const bg = a.icon ? "background-image:url('" + cssUrl(a.icon) + "');background-color:" + colorFor(a.pkg) : 'background:' + colorFor(a.pkg);
  return '<div class="ico" style="' + esc(bg) + '">' + (a.icon ? '' : esc(initial(a.name))) + '</div>';
}
function rowHtml(a) {
  const isJustAdded = a.added && (Date.now() - a.added < 5 * 60 * 1000); // 5 minutes window (#24)
  return '<div class="row-app" data-lp="app:' + esc(a.pkg) + '">' +
    '<button class="row-main" data-open="' + esc(a.pkg) + '">' + icoHtml(a) +
    '<div style="min-width:0"><div class="t"><span>' + esc(a.name) + '</span>' + (a.fav ? ICON.star(true, 14) : '') + (isJustAdded ? '<i class="new-badge">New</i>' : '') + '</div>' +
    '<div class="s">' + esc(a.summary || a.developer || a.pkg) + '</div></div></button>' +
    '<button class="more" data-more="app:' + esc(a.pkg) + '" aria-label="More options for ' + esc(a.name) + '">' + ICON.more + '</button></div>';
}
function findApp(pkg) { return apps.find(a => a.pkg === pkg); }
function sortApps(list) {
  const out = list.slice();
  const byName = (x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: 'base' });
  out.sort((x, y) => {
    if (x.fav !== y.fav) return x.fav ? -1 : 1;
    return settings.sort === 'az' ? byName(x, y) : (y.added - x.added) || byName(x, y);
  });
  return out;
}
function catOptionsHtml(selected) {
  const cats = categoryNames();
  if (selected && !cats.includes(selected)) cats.push(selected);
  return cats.map(c => '<option' + (c === selected ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '<option value="__new">New category…</option>';
}
function openUrl(u) {
  const url = safeUrl(u);
  if (!url) return;
  const b = isNative() ? nativePlugin('Browser') : null;
  if (b && b.open) { b.open({ url }).catch(() => window.open(url, '_blank', 'noopener')); return; }
  window.open(url, '_blank', 'noopener');
}
function storeUrl(a) { return safeUrl(a.url) || 'https://play.google.com/store/apps/details?id=' + encodeURIComponent(a.pkg); }

/* ---------- Sheets ---------- */
function openSheet(id) { $(id).hidden = false; }
function closeSheets() { document.querySelectorAll('.sheet-wrap').forEach(s => { s.hidden = true; }); }
function anySheetOpen() { return [...document.querySelectorAll('.sheet-wrap')].some(s => !s.hidden); }

/* Generic action menu used by long-press and Sort. items: {label, sub, danger, checked, fn} */
function actionSheet(title, sub, items) {
  $('menuTitle').textContent = title;
  const s = $('menuSub'); s.textContent = sub || ''; s.hidden = !sub;
  const list = $('menuList');
  list.innerHTML = items.map((it, i) =>
    '<button role="menuitem" data-mi="' + i + '"' + (it.danger ? ' class="danger"' : '') + (it.checked != null ? ' aria-checked="' + it.checked + '"' : '') + '>' +
    '<span>' + esc(it.label) + '</span>' + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</button>').join('');
  list.querySelectorAll('[data-mi]').forEach(b => b.addEventListener('click', () => { closeSheets(); items[+b.dataset.mi].fn(); }));
  openSheet('sheetMenu');
}

/* ---------- Navigation ---------- */
function show(screen, opts) {
  // groupFrom only makes sense when a caller sets it deliberately (opening a subcategory
  // from inside its group screen); every other navigation must not inherit a stale value.
  if (opts && !('groupFrom' in opts)) opts = Object.assign({ groupFrom: null }, opts);
  if (opts) Object.assign(nav, opts);
  nav.screen = screen;
  if (screen === 'detail' && nav.appPkg) {
    const a = findApp(nav.appPkg);
    if (a) {
      a.opened = (a.opened || 0) + 1;
      a.lastOpened = Date.now();
      saveApps();
    }
  }
  ['home', 'list', 'detail', 'stats'].forEach(s => { $('screen-' + s).hidden = s !== screen; });
  $('btnAdd').hidden = screen === 'detail' || screen === 'stats';
  try { window.scrollTo(0, 0); } catch {}
  render();
}
function goBack() {
  if (nav.screen === 'detail') {
    if (nav.from === 'list' && nav.mode && listItems().length) show('list'); else show('home');
  } else if (nav.screen === 'list') {
    // A subcategory opened from inside a group screen (e.g. Tools > Productivity)
    // returns to that group's subcategory cards, not straight past it to Home.
    if (nav.mode === 'category' && nav.groupFrom) { show('list', { mode: 'group', value: nav.groupFrom, groupFrom: null }); return; }
    show('home');
  } else if (nav.screen === 'stats') show('home');
}
function render() {
  $('homeSub').textContent = apps.length ? plural(apps.length, 'app') + ' across ' + plural(groupNames().length, 'group') : 'Nothing saved yet';
  if (nav.screen === 'home') renderHome();
  else if (nav.screen === 'list') renderList();
  else if (nav.screen === 'detail') renderDetail();
  else if (nav.screen === 'stats') renderStats();
}

/* ---------- Home ---------- */
function searchHits(q) {
  const needle = q.trim().toLowerCase();
  return sortApps(apps.filter(a => (a.name + ' ' + a.summary + ' ' + a.category + ' ' + a.note + ' ' + a.features.join(' ') + ' ' + a.tags.join(' ')).toLowerCase().includes(needle)));
}
function renderHome() {
  const body = $('homeBody');
  if (nav.query.trim()) {
    const hits = searchHits(nav.query);
    body.innerHTML = hits.length ? '<div class="list' + (settings.compact ? ' compact' : '') + '">' + hits.map(rowHtml).join('') + '</div>' :
      '<div class="empty"><strong>No matches</strong>Try a different word, or add this app.</div>';
    return;
  }
  if (!apps.length) {
    body.innerHTML = '<div class="empty"><strong>Your shelf is empty</strong>Tap Add app to paste a link, add one by hand, or pick from the apps on your phone.</div>';
    return;
  }
  const favs = sortApps(apps.filter(a => a.fav));
  const groups = groupNames();
  const tags = tagCounts();
  let html = '';
  if (favs.length) {
    html += '<div class="section-title" style="margin-top:0;display:flex;justify-content:space-between;align-items:center">Pinned<button class="pill" data-favs="1">See all</button></div>' +
      '<div class="strip">' + favs.slice(0, 12).map(a => '<button class="pin" data-open="' + esc(a.pkg) + '" data-lp="app:' + esc(a.pkg) + '">' + icoHtml(a) + '<span>' + esc(a.name) + '</span></button>').join('') + '</div>';
  }
  html += '<div class="section-title" style="margin-top:' + (favs.length ? '26px' : '0') + ';display:flex;justify-content:space-between;align-items:center">Categories<button class="pill" data-all="1">Browse all apps</button></div>';
  html += '<div class="grid">' + groups.map(name => {
    const groupApps = apps.filter(a => groupFor(a.category) === name);
    const n = groupApps.length;
    const subs = subcategoriesIn(name).length;
    const g = GROUPS.find(gr => gr.name === name);

    // Top app icon preview based on the most opened app
    let previewIconHtml = '';
    if (groupApps.length) {
      const topApp = groupApps.slice().sort((x, y) => (y.opened || 0) - (x.opened || 0))[0];
      if (topApp) {
        previewIconHtml = icoHtml(topApp);
      }
    }
    const useIcon = settings.icons && g && ICON[g.icon];
    // Fixed, hand-picked colour per group (#20), not the shared hash palette used for
    // individual app tiles - Other/Uncategorised fall back to that shared palette since
    // they are not part of the curated GROUPS list.
    const groupColor = g ? g.color : colorFor(name);
    return '<div class="cat"><button class="cat-main" data-group="' + esc(name) + '">' +
      '<div class="badge" style="background:' + groupColor + '">' + (useIcon ? ICON[g.icon] : esc(initial(name))) + '</div>' +
      '<div><div class="name">' + esc(name) + '</div><div class="num">' + plural(n, 'app') + (subs > 1 ? ' · ' + subs + ' kinds' : '') + '</div></div>' +
      (previewIconHtml ? '<div style="margin-left:auto;opacity:0.6;transform:scale(0.8)">' + previewIconHtml + '</div>' : '') +
      '</button></div>';
  }).join('') + '</div>';
  if (tags.length) {
    html += '<div class="section-title">Tags</div><div class="chips">' + tags.slice(0, 16).map(([t, n]) => '<button class="chip" data-tag="' + esc(t) + '">#' + esc(t) + '<b>' + n + '</b></button>').join('') + '</div>';
  }
  // Recently opened (#4): only shown once at least one app has genuinely been opened, so
  // a fresh or lightly-used shelf is not cluttered with an empty or meaningless section.
  const recentlyOpened = apps.filter(a => a.lastOpened > 0).sort((x, y) => y.lastOpened - x.lastOpened).slice(0, 4);
  if (recentlyOpened.length) {
    html += '<div class="section-title">Recently opened</div><div class="list' + (settings.compact ? ' compact' : '') + '">' +
      recentlyOpened.map(rowHtml).join('') + '</div>';
  }
  // "Haven't opened in a while" nudge (#14): a real, tappable card, shown quietly in the
  // app only (never a push notification). Includes apps never opened at all since being
  // added a while ago, not just ones that were opened once and then forgotten.
  const stale = apps.filter(isStale);
  if (stale.length) {
    html += '<button class="card stale-nudge" data-stale="1">' +
      '<div class="lbl">Haven\'t opened in a while</div>' +
      '<p>' + plural(stale.length, 'app') + ' you haven\'t checked in ' + STALE_DAYS + '+ days, like <b>' + esc(stale[0].name) + '</b>.</p>' +
      '</button>';
  }
  html += '<div class="section-title">Recently added</div><div class="list' + (settings.compact ? ' compact' : '') + '">' +
    apps.slice().sort((x, y) => y.added - x.added).slice(0, 4).map(rowHtml).join('') + '</div>';
  body.innerHTML = html;
}

/* ---------- List ---------- */
function listItems() {
  let l = [];
  if (nav.mode === 'category') l = apps.filter(a => a.category === nav.value);
  else if (nav.mode === 'group') l = apps.filter(a => groupFor(a.category) === nav.value);
  else if (nav.mode === 'tag') l = apps.filter(a => a.tags.includes(nav.value));
  else if (nav.mode === 'favs') l = apps.filter(a => a.fav);
  else if (nav.mode === 'all') l = apps.slice();
  else if (nav.mode === 'stale') l = apps.filter(isStale);
  return sortApps(l);
}
function listTitle() {
  if (nav.mode === 'stale') return "Haven't opened in a while";
  if (nav.mode === 'tag') return '#' + nav.value;
  if (nav.mode === 'favs') return 'Favourites';
  if (nav.mode === 'all') return 'All apps';
  return nav.value;
}
function renderList() {
  // A group with only one subcategory in use has nothing useful to show at the group
  // level, so it goes straight to the flat app list instead of a redundant single card.
  if (nav.mode === 'group') {
    const subs = subcategoriesIn(nav.value);
    if (subs.length > 1) { renderGroup(); return; }
  }
  const list = listItems();
  if (!list.length) { nav.mode = null; show('home'); return; }
  $('listTitle').textContent = listTitle();
  $('listSub').textContent = plural(list.length, 'app');
  $('btnSort').hidden = false;
  $('btnSort').textContent = 'Sort: ' + (settings.sort === 'az' ? 'A to Z' : 'Recent');
  const body = $('listBody');
  body.className = 'list' + (settings.compact ? ' compact' : '');
  body.innerHTML = list.map(rowHtml).join('');
}
/* A group (e.g. Tools) with more than one subcategory in use (Productivity, Dev Tools, ...)
 * shows those as cards first, so the person picks a specific shelf instead of scrolling
 * one long mixed list. Tapping a subcategory card opens the normal flat app list for it. */
function renderGroup() {
  const subs = subcategoriesIn(nav.value);
  $('listTitle').textContent = nav.value;
  $('listSub').textContent = plural(apps.filter(a => groupFor(a.category) === nav.value).length, 'app');
  $('btnSort').hidden = true;
  const g = GROUPS.find(gr => gr.name === nav.value);
  const useIcon = settings.icons && g && ICON[g.icon];
  $('listBody').className = ''; // remove 'list' class if it's there
  $('listBody').innerHTML = '<div class="grid">' + subs.map(name => {
    const n = apps.filter(a => a.category === name).length;
    return '<div class="cat" data-lp="cat:' + esc(name) + '"><button class="cat-main" data-category="' + esc(name) + '">' +
      '<div class="badge" style="background:' + colorFor(name) + '">' + (useIcon ? ICON[g.icon] : esc(initial(name))) + '</div>' +
      '<div><div class="name">' + esc(name) + '</div><div class="num">' + plural(n, 'app') + '</div></div></button>' +
      '<button class="more" data-more="cat:' + esc(name) + '" aria-label="More options for ' + esc(name) + '">' + ICON.more + '</button></div>';
  }).join('') + '</div>';
}
function openSortMenu() {
  actionSheet('Sort apps', 'Favourites always come first.', [
    { label: 'Recently added', checked: settings.sort !== 'az', fn: () => { settings.sort = 'recent'; saveSettings(); render(); } },
    { label: 'A to Z', checked: settings.sort === 'az', fn: () => { settings.sort = 'az'; saveSettings(); render(); } }
  ]);
}

/* ---------- Detail ---------- */
function renderDetail() {
  const a = findApp(nav.appPkg);
  if (!a) { show('home'); return; }
  $('btnFav').innerHTML = ICON.star(a.fav);
  $('btnFav').classList.toggle('on', a.fav);
  $('btnFav').setAttribute('aria-pressed', String(a.fav));
  $('btnFav').setAttribute('aria-label', a.fav ? 'Remove from favourites' : 'Add to favourites');
  const added = a.added ? new Date(a.added).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
  $('detailBody').innerHTML =
    '<div class="hero">' + icoHtml(a) + '<div style="min-width:0"><h2>' + esc(a.name) + '</h2><p class="sub">' + esc(a.developer || a.pkg) + (a.rating ? ' · ' + esc(a.rating) + ' stars' : '') + '</p></div></div>' +
    (a.aiGuess ? '<p class="guess">This is an AI guess from the app name. It was not read from the Play Store.</p>' : '') +
    '<div class="card"><div class="lbl">What it does</div><p>' + esc(a.summary || 'No summary yet.') + '</p></div>' +
    (a.bestAt ? '<div class="card"><div class="lbl">Best at</div><p>' + esc(a.bestAt) + '</p></div>' : '') +
    (a.features.length ? '<div class="card"><div class="lbl">Key features</div><div class="tags">' + a.features.map(f => '<span class="pill">' + esc(f) + '</span>').join('') + '</div></div>' : '') +
    '<div class="card"><div class="lbl">Category</div><div class="tags"><button class="pill" data-cat="' + esc(a.category) + '">' + esc(a.category) + '</button></div></div>' +
    (a.tags.length ? '<div class="card"><div class="lbl">Tags</div><div class="tags">' + a.tags.map(t => '<button class="pill" data-tag="' + esc(t) + '">#' + esc(t) + '</button>').join('') + '</div></div>' : '') +
    (a.note ? '<div class="card"><div class="lbl">Note</div><p>' + esc(a.note) + '</p></div>' : '') +
    (a.storeCategory && a.storeCategory !== a.category ? '<div class="card"><div class="lbl">Store Category vs AI Category</div><p>Store: ' + esc(a.storeCategory) + '<br>AI: ' + esc(a.category) + '</p></div>' : '') +
    (a.aiReason ? '<div class="card" id="whyCategoryCard" style="cursor:pointer"><div class="lbl">Why this category?</div><p class="hint">Tap to see explanation</p></div>' : '') +
    (added ? '<p class="sub" style="margin:4px 2px 0">Added ' + esc(added) + '</p>' : '') +
    '<div class="actions"><button class="btn ghost" id="dEdit">Edit</button><button class="btn ghost" id="dRefresh">Refresh info</button><button class="btn" id="dOpen">Open in Play Store</button></div>' +
    '<div class="actions" style="grid-template-columns:1fr"><button class="btn danger" id="dMove">Move to another category</button><button class="btn danger" id="dDel">Remove from shelf</button></div>';
  $('dEdit').onclick = () => openEdit(a);
  $('dOpen').onclick = () => openUrl(storeUrl(a));
  $('dMove').onclick = () => openMove(a);
  $('dDel').onclick = () => removeApp(a);
  if ($('whyCategoryCard')) {
    $('whyCategoryCard').onclick = () => {
      actionSheet('Why this category?', a.aiReason, [{ label: 'Close', fn: () => {} }]);
    };
  }
  if ($('dRefresh')) {
    // Manual-only apps (no real Play Store link) have nothing to re-scrape (#6).
    $('dRefresh').hidden = a.pkg.startsWith('manual.');
    $('dRefresh').onclick = () => {
      actionSheet('Refresh ' + a.name + '?', 'This re-reads the Play Store page and asks AI again. It uses your Gemini quota.', [
        { label: 'Refresh now', fn: () => doRefreshApp(a) },
        { label: 'Cancel', fn: () => {} }
      ]);
    };
  }
}
/* Re-scrape the store page and re-run AI for one existing app, replacing its store-derived
 * fields with fresh results (#6). Name, tags, note, favourite and any edits the person made
 * are left untouched - only fields the store/AI actually supply are overwritten. */
async function doRefreshApp(a) {
  toast('Refreshing ' + a.name + '…');
  try {
    const d = await buildDraft(a.pkg, a.name);
    a.developer = d.developer || a.developer;
    a.icon = d.icon || a.icon;
    a.rating = d.rating || a.rating;
    a.summary = d.summary || a.summary;
    a.bestAt = d.bestAt || a.bestAt;
    a.features = d.features.length ? d.features : a.features;
    a.storeCategory = d.storeCategory || a.storeCategory;
    a.aiReason = d.aiReason || a.aiReason;
    saveApps();
    if (nav.screen === 'detail' && nav.appPkg === a.pkg) renderDetail();
    toast(d.degraded ? a.name + ' refreshed, but some details could not be read' : a.name + ' refreshed');
  } catch (e) {
    toast('Refresh failed: ' + (e && e.message || 'unknown error'));
  }
}
function toggleFav(a) {
  a.fav = !a.fav; saveApps(); render();
  toast(a.fav ? a.name + ' pinned' : a.name + ' unpinned');
}

/* ---------- Stats ---------- */
function renderStats() {
  if (!apps.length) {
    $('statsBody').innerHTML = '<div class="empty"><strong>Nothing to show yet</strong>Add a few apps and your stats appear here.</div>';
    return;
  }
  const now = new Date();
  const thisMonth = apps.filter(a => { const d = new Date(a.added); return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(); }).length;
  const cats = categoryNames().map(c => [c, apps.filter(a => a.category === c).length]);
  const max = Math.max.apply(null, cats.map(c => c[1]));
  const tags = tagCounts();
  const health = shelfHealth();

  $('statsBody').innerHTML =
    '<div class="tiles">' +
    '<div class="tile"><div class="big">' + apps.length + '</div><div class="cap">Apps saved</div></div>' +
    '<div class="tile"><div class="big">' + groupNames().length + '</div><div class="cap">Groups</div></div>' +
    '<div class="tile"><div class="big">' + apps.filter(a => a.fav).length + '</div><div class="cap">Favourites</div></div>' +
    '<div class="tile"><div class="big">' + thisMonth + '</div><div class="cap">Added this month</div></div></div>' +
    '<div class="card health-card"><div class="lbl">Shelf health</div><div class="health-pct">' + health.pct + '%</div>' +
      '<p class="hint">' + health.curated + ' of ' + health.total + ' apps are pinned, have your note, or were opened in the last ' + RECENT_DAYS + ' days (' +
      health.pinned + ' pinned, ' + health.noted + ' with notes, ' + health.recent + ' opened lately).</p></div>' +
    '<div class="section-title">Apps per category (' + cats.length + ')</div><div class="card"><div class="bars">' +
    cats.map(([c, n]) => '<button class="bar-row" data-cat="' + esc(c) + '"><div class="top2"><span>' + esc(c) + '</span><span>' + n + '</span></div>' +
      '<div class="track"><div class="fill" style="width:' + Math.max(6, Math.round(n / max * 100)) + '%;background:' + colorFor(c) + '"></div></div></button>').join('') +
    '</div></div>' +
    (tags.length ? '<div class="section-title">Top tags</div><div class="chips">' + tags.slice(0, 12).map(([t, n]) => '<button class="chip" data-tag="' + esc(t) + '">#' + esc(t) + '<b>' + n + '</b></button>').join('') + '</div>' : '');
}

/* ---------- Remove with Undo ---------- */
function removeApp(a) {
  const idx = apps.findIndex(x => x.pkg === a.pkg);
  if (idx < 0) return;
  apps.splice(idx, 1); saveApps();
  rememberRemoved(a); // so re-adding this app later restores its name/category/tags/note (#12)
  toast(a.name + ' removed', 'Undo', () => {
    apps.splice(Math.min(idx, apps.length), 0, a); saveApps();
    forgetRemoved(a.pkg);
    render();
  });
  if (nav.screen === 'detail') goBack(); else render();
}

/* ---------- Edit ---------- */
function openEdit(a) {
  editing = a;
  $('editName').value = a.name; $('editNote').value = a.note || ''; $('editTags').value = a.tags.join(', ');
  $('editCat').innerHTML = catOptionsHtml(a.category);
  $('editNewWrap').hidden = true; $('editNew').value = '';
  openSheet('sheetEdit');
}
$('editCat').addEventListener('change', e => { $('editNewWrap').hidden = e.target.value !== '__new'; });
$('btnSaveEdit').addEventListener('click', () => {
  if (!editing) return;
  let cat = $('editCat').value;
  if (cat === '__new') cat = exactCategory($('editNew').value);
  if (!cat || cat === '__new') { $('editNew').focus(); return; }
  editing.name = $('editName').value.trim() || editing.name;
  editing.category = cat; editing.note = $('editNote').value.trim(); editing.tags = parseTags($('editTags').value);
  saveApps(); closeSheets(); toast('Changes saved');
  render();
});

/* ---------- Move ---------- */
function openMove(a) {
  moving = a;
  $('moveSub').textContent = a.name + ' is in ' + a.category + '.';
  $('moveNew').value = ''; $('moveNewWrap').hidden = true; $('btnMoveNew').hidden = true;
  const cats = categoryNames();
  $('moveList').innerHTML = cats.map(c => '<button data-mc="' + esc(c) + '"' + (c === a.category ? ' aria-checked="true"' : '') + '>' + esc(c) + '</button>').join('') +
    '<button data-mc="__new">New category…</button>';
  $('moveList').querySelectorAll('[data-mc]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.mc === '__new') { $('moveNewWrap').hidden = false; $('btnMoveNew').hidden = false; $('moveNew').focus(); return; }
    doMove(b.dataset.mc);
  }));
  openSheet('sheetMove');
}
function doMove(cat) {
  if (!moving) return;
  const a = moving, before = a.category;
  if (cat === before) { closeSheets(); return; }
  a.category = cat; saveApps(); closeSheets();
  autoMergeDuplicateCategories();
  autoPromoteGroups();
  toast(a.name + ' moved to ' + cat, 'Undo', () => { a.category = before; saveApps(); render(); });
  if (nav.screen === 'list' && nav.mode === 'category' && !listItems().length) show('home'); else render();
}
$('btnMoveNew').addEventListener('click', () => {
  if (!$('moveNew').value.trim()) { $('moveNew').focus(); return; }
  doMove(exactCategory($('moveNew').value));
});

/* ---------- Categories: rename and delete ---------- */
function openRename(name) {
  renaming = name; $('renameInput').value = name; openSheet('sheetRename');
  setTimeout(() => $('renameInput').select(), 60);
}
$('btnDoRename').addEventListener('click', () => {
  const next = $('renameInput').value.trim().slice(0, 24);
  if (!renaming) return;
  if (!next) { $('renameInput').focus(); return; }
  const old = renaming;
  const target = categoryNames().find(c => c.toLowerCase() === next.toLowerCase() && c !== old) || next;
  const moved = apps.filter(a => a.category === old);
  if (target === old) { closeSheets(); return; }
  moved.forEach(a => { a.category = target; }); saveApps(); closeSheets();
  toast(old + ' renamed to ' + target, 'Undo', () => { moved.forEach(a => { a.category = old; }); saveApps(); render(); });
  if (nav.mode === 'category' && nav.value === old) nav.value = target;
  render();
});
function deleteCategory(name) {
  const moved = apps.filter(a => a.category === name);
  moved.forEach(a => { a.category = UNCAT; }); saveApps();
  toast(name + ' deleted. ' + plural(moved.length, 'app') + ' moved to ' + UNCAT, 'Undo', () => { moved.forEach(a => { a.category = name; }); saveApps(); render(); });
  if (nav.screen === 'list' && nav.mode === 'category' && nav.value === name) show('home'); else render();
}

/* ---------- Long-press and "more" menus ---------- */
function openItemMenu(token) {
  const i = token.indexOf(':'), kind = token.slice(0, i), val = token.slice(i + 1);
  if (kind === 'app') {
    const a = findApp(val); if (!a) return;
    actionSheet(a.name, a.category, [
      { label: a.fav ? 'Unpin from favourites' : 'Pin to favourites', fn: () => toggleFav(a) },
      { label: 'Edit', fn: () => openEdit(a) },
      { label: 'Move to category', fn: () => openMove(a) },
      { label: 'Open in Play Store', fn: () => openUrl(storeUrl(a)) },
      { label: 'Remove from shelf', danger: true, fn: () => removeApp(a) }
    ]);
  } else if (kind === 'cat') {
    const n = apps.filter(a => a.category === val).length;
    const items = [
      { label: 'Open', fn: () => show('list', { mode: 'category', value: val }) },
      { label: 'Rename', fn: () => openRename(val) }
    ];
    if (val !== UNCAT) items.push({ label: 'Delete category', sub: 'Apps move to ' + UNCAT, danger: true, fn: () => deleteCategory(val) });
    actionSheet(val, plural(n, 'app'), items);
  }
}

let lpFired = 0;
function initLongPress() {
  let timer = null, sx = 0, sy = 0;
  const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
  const fire = token => {
    if (Date.now() - lpFired < 800) return;
    lpFired = Date.now();
    try { if (navigator.vibrate) navigator.vibrate(12); } catch {}
    openItemMenu(token);
  };
  document.addEventListener('touchstart', e => {
    const el = e.target.closest && e.target.closest('[data-lp]');
    if (!el || anySheetOpen()) return;
    const t = e.touches[0]; sx = t.clientX; sy = t.clientY;
    cancel(); timer = setTimeout(() => { timer = null; fire(el.dataset.lp); }, 480);
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    const t = e.touches[0];
    if (timer && (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10)) cancel();
  }, { passive: true });
  document.addEventListener('touchend', cancel);
  document.addEventListener('touchcancel', cancel);
  document.addEventListener('contextmenu', e => {
    const el = e.target.closest && e.target.closest('[data-lp]');
    if (!el) return;
    e.preventDefault(); cancel(); fire(el.dataset.lp);
  });
  /* Swallow the tap that follows a long-press so it does not open the item. */
  document.addEventListener('click', e => {
    if (Date.now() - lpFired < 700 && e.target.closest && e.target.closest('[data-lp]')) { e.stopPropagation(); e.preventDefault(); }
  }, true);
}

/* ---------- Delegated clicks ---------- */
function initViewClicks() {
  document.addEventListener('click', e => {
    const t = e.target.closest ? e.target : null;
    if (!t) return;
    let el;
    if ((el = t.closest('[data-close]'))) { closeSheets(); return; }
    if ((el = t.closest('[data-more]'))) { openItemMenu(el.dataset.more); return; }
    if ((el = t.closest('[data-open]'))) { nav.from = nav.screen === 'list' ? 'list' : 'home'; nav.appPkg = el.dataset.open; show('detail'); return; }
    if ((el = t.closest('[data-cat]'))) { show('list', { mode: 'category', value: el.dataset.cat }); return; }
    if ((el = t.closest('[data-group]'))) { show('list', { mode: 'group', value: el.dataset.group }); return; }
    if ((el = t.closest('[data-category]'))) { show('list', { mode: 'category', value: el.dataset.category, groupFrom: nav.value }); return; }
    if ((el = t.closest('[data-tag]'))) { show('list', { mode: 'tag', value: el.dataset.tag }); return; }
    if ((el = t.closest('[data-favs]'))) { show('list', { mode: 'favs', value: null }); return; }
    if ((el = t.closest('[data-all]'))) { show('list', { mode: 'all', value: null }); return; }
    if ((el = t.closest('[data-stale]'))) { show('list', { mode: 'stale', value: null }); return; }
  });
  $('btnBackList').addEventListener('click', goBack);
  $('btnBackDetail').addEventListener('click', goBack);
  $('btnBackStats').addEventListener('click', goBack);
  $('btnStats').addEventListener('click', () => show('stats'));
  $('btnSort').addEventListener('click', openSortMenu);
  $('btnFav').addEventListener('click', () => { const a = findApp(nav.appPkg); if (a) toggleFav(a); });
  $('searchInput').addEventListener('input', e => { nav.query = e.target.value; if (nav.screen !== 'home') show('home'); else render(); });
  $('btnStats').innerHTML = ICON.chart;
  $('btnSettings').innerHTML = ICON.gear;
  $('btnBackList').innerHTML = ICON.back;
  $('btnBackDetail').innerHTML = ICON.back;
  $('btnBackStats').innerHTML = ICON.back;
  $('fabIco').innerHTML = ICON.plus;
  $('searchIco').innerHTML = svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 18);
}
