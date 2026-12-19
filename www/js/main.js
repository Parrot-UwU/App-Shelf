/* App Shelf boot: wires everything together and handles the Android back button. */
'use strict';

/* Returns true if the back press was used up by the app. */
function handleBack() {
  if (!$('quizWrap').hidden) {
    if (qs && qs.phase === 'questions' && qs.step > 0) swipeRight();
    else toast('Tap Skip quiz to sort automatically');
    return true;
  }
  if (anySheetOpen()) { closeSheets(); return true; }
  if (nav.screen !== 'home') { goBack(); return true; }
  if (nav.query) { nav.query = ''; $('searchInput').value = ''; render(); return true; }
  return false;
}

async function initBackButton() {
  const appPlugin = isNative() ? nativePlugin('App') : null;
  if (!appPlugin) return;
  try {
    await appPlugin.addListener('backButton', () => {
      if (!handleBack()) { try { appPlugin.exitApp(); } catch {} }
    });
  } catch { /* plugin missing: the system back button keeps its default behaviour */ }
}

function boot() {
  loadAll();
  applyTheme();
  initViewClicks();
  initLongPress();
  initAdd();
  initSettings();
  $('btnAcceptDisclosure').addEventListener('click', () => {
    settings.disclosure = true;
    saveSettings();
    $('sheetDisclosure').hidden = true;
    if (window._pendingAiCall) {
      window._pendingAiCall();
      window._pendingAiCall = null;
    }
  });
  try {
    if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  } catch {}
  show('home');
  initBackButton();
  initShareIntake();
}
boot();
