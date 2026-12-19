/* App Shelf quiz: swipeable question cards, then name, category and tags. */
'use strict';

let queue = [];
let qs = null;               // { app, questions, answers, step, phase, result, busy, swiped }
let QUIZ_ANIM_MS = 210;

function commitDraft(a, name, category, tags) {
  // Restore remembered info from a previously removed app with the same pkg (#12),
  // unless the caller already supplied a specific name/category/tags to use instead.
  const remembered = a.pkg ? removedApps[a.pkg] : null;
  const app = normaliseApp({
    pkg: a.pkg, url: a.url, name: name || (remembered && remembered.name) || a.name,
    developer: a.developer, icon: a.icon, rating: a.rating,
    summary: a.summary, bestAt: a.bestAt, features: a.features,
    category: category || (remembered && remembered.category) || a.suggested || UNCAT,
    storeCategory: a.storeCategory || '', aiReason: a.aiReason || '',
    tags: (tags && tags.length ? tags : null) || (remembered && remembered.tags) || [],
    note: (remembered && remembered.note) || '', aiGuess: !!a.aiGuess, added: Date.now()
  });
  apps.unshift(app); saveApps();
  if (remembered) forgetRemoved(a.pkg);
  autoMergeDuplicateCategories(); // silent, background correction (#10) - like autoPromoteGroups
  autoPromoteGroups();
  return app;
}

async function nextInQueue() {
  if (!queue.length) { closeQuiz(); render(); return; }
  const app = queue.shift();
  qs = { app, questions: null, answers: [], step: 0, phase: 'loading', result: null, busy: false, swiped: 0 };
  $('quizWrap').hidden = false;
  document.body.style.overflow = 'hidden';
  renderQuiz();
  const current = qs;
  try { current.questions = await makeQuiz(app); } catch { current.questions = fallbackQuiz().slice(0, settings.qCount || 12); }
  if (qs !== current) return;              // the user skipped while loading
  current.phase = 'questions';
  renderQuiz();
}
function closeQuiz() {
  $('quizWrap').hidden = true; document.body.style.overflow = ''; qs = null;
}
function skipQuiz() {
  if (!qs) return;
  const a = qs.app;
  const app = commitDraft(a, a.name, a.suggested || UNCAT, []);
  toast(app.name + ' added to ' + app.category);
  nextInQueue();
}

function quizHeader() {
  const a = qs.app;
  return '<div class="qtop"><span class="sub">' + (queue.length ? plural(queue.length, 'more app') + ' after this' : 'Last one') +
    '</span><button class="btn ghost small" id="qSkip">Skip quiz</button></div>' +
    '<div class="qapp">' + icoHtml(a) + '<div style="min-width:0"><div class="n">' + esc(a.name) + '</div><div class="d">' + esc(a.summary) + '</div></div></div>';
}

function animateOut(dir, cb) {
  const card = $('qcard');
  if (card) { card.classList.remove('drag', 'snap'); card.style.transform = ''; card.style.opacity = ''; card.classList.add(dir === 'left' ? 'out-left' : 'out-right'); }
  setTimeout(cb, QUIZ_ANIM_MS);
}
function stepNext() {
  if (!qs) return;
  qs.busy = false;
  if (qs.step < qs.questions.length - 1) { qs.step++; renderQuiz(); } else finishQuestions();
}
function stepBack() {
  if (!qs) return;
  qs.busy = false;
  if (qs.step > 0) { qs.step--; renderQuiz(); }
}
function swipeLeft() {          // skip or go forward
  if (!qs || qs.busy || qs.phase !== 'questions') return;
  qs.busy = true;
  if (qs.answers[qs.step] == null) qs.answers[qs.step] = null;
  animateOut('left', stepNext);
}
function swipeRight() {         // go back
  if (!qs || qs.busy || qs.phase !== 'questions' || qs.step === 0) return;
  qs.busy = true;
  animateOut('right', stepBack);
}
function pickOption(i) {
  if (!qs || qs.busy || Date.now() - qs.swiped < 400) return;
  const q = qs.questions[qs.step];
  qs.answers[qs.step] = q.options[i];
  document.querySelectorAll('#quiz .opt').forEach((o, idx) => o.setAttribute('aria-checked', String(idx === i)));
  qs.busy = true;
  setTimeout(() => animateOut('left', stepNext), 170);
}

async function finishQuestions() {
  const s = qs; if (!s) return;
  s.phase = 'thinking'; renderQuiz();
  let result;
  try { result = await suggestFromAnswers(s.app, s.questions, s.answers); }
  catch { result = { name: s.app.name, category: s.app.suggested, reason: '' }; }
  if (qs !== s) return;
  s.result = {
    name: String(result.name || s.app.name).slice(0, 40),
    category: matchCategory(result.category || s.app.suggested || UNCAT),
    reason: String(result.reason || '')
  };
  s.phase = 'name'; renderQuiz();
}

/* Swipe handling: horizontal drag on the card stack. */
function bindSwipe(stack) {
  const card = $('qcard');
  if (!card) return;
  let sx = 0, sy = 0, dx = 0, tracking = false, dragging = false;
  stack.addEventListener('pointerdown', e => { if (qs && qs.busy) return; tracking = true; dragging = false; sx = e.clientX; sy = e.clientY; dx = 0; });
  stack.addEventListener('pointermove', e => {
    if (!tracking) return;
    const mx = e.clientX - sx, my = e.clientY - sy;
    if (!dragging) {
      if (Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.4) {
        dragging = true; card.classList.remove('snap'); card.classList.add('drag');
        try { stack.setPointerCapture(e.pointerId); } catch {}
      } else if (Math.abs(my) > 12) { tracking = false; return; }
    }
    if (dragging) {
      dx = mx;
      card.style.transform = 'translateX(' + dx + 'px) rotate(' + (dx / 26) + 'deg)';
      card.style.opacity = String(1 - Math.min(Math.abs(dx) / 420, 0.5));
    }
  });
  const end = () => {
    if (!tracking) return;
    tracking = false;
    if (!dragging) return;
    dragging = false; card.classList.remove('drag');
    if (qs) qs.swiped = Date.now();
    if (dx < -80) swipeLeft();
    else if (dx > 80 && qs && qs.step > 0) swipeRight();
    else { card.classList.add('snap'); card.style.transform = ''; card.style.opacity = ''; }
  };
  stack.addEventListener('pointerup', end);
  stack.addEventListener('pointercancel', end);
}

function renderQuiz() {
  const s = qs; if (!s) return;
  const a = s.app, root = $('quiz');
  let html = quizHeader();

  if (s.phase === 'loading') {
    html += '<div class="sk" style="height:260px;border-radius:26px"></div><p class="sub" style="margin-top:16px">Preparing questions…</p>';
    root.innerHTML = html;
  } else if (s.phase === 'questions') {
    const q = s.questions[s.step], total = s.questions.length, sel = s.answers[s.step];
    html += '<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + s.step + '"><div style="width:' + Math.round(s.step / total * 100) + '%"></div></div>' +
      '<div class="stack" id="stack"><div class="qcard in" id="qcard">' +
      '<div class="qnum">Question ' + (s.step + 1) + ' of ' + total + '</div><div class="qtext">' + esc(q.q) + '</div>' +
      '<div class="opts" role="radiogroup" aria-label="' + esc(q.q) + '">' +
      q.options.map((o, i) => '<button class="opt" role="radio" aria-checked="' + (sel === o) + '" data-i="' + i + '">' + esc(o) + '</button>').join('') +
      '</div></div></div>' +
      '<p class="swipehint">Tap an answer, or swipe left to skip and right to go back</p>' +
      '<div class="qfoot"><button class="btn ghost" id="qBack"' + (s.step === 0 ? ' disabled' : '') + '>Back</button>' +
      '<button class="btn ghost" id="qNext">' + (sel != null ? 'Next' : 'Skip') + '</button></div>';
    root.innerHTML = html;
    root.querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => pickOption(+b.dataset.i)));
    $('qBack').onclick = swipeRight;
    $('qNext').onclick = swipeLeft;
    bindSwipe($('stack'));
  } else if (s.phase === 'thinking') {
    html += '<div class="sk" style="height:96px;border-radius:20px"></div><p class="sub" style="margin-top:14px">Finding the best category…</p>';
    root.innerHTML = html;
  } else if (s.phase === 'name') {
    const r = s.result || {};
    const suggested = r.category || a.suggested || UNCAT;
    html += (r.reason ? '<div class="suggest"><b>Suggested: ' + esc(suggested) + '.</b> ' + esc(r.reason) + '</div>' : '') +
      '<div class="block"><label for="qName">Name it</label><input id="qName" maxlength="40" value="' + esc(r.name || a.name) + '"></div>' +
      '<div class="block"><label for="qCat">Category</label><select id="qCat">' + catOptionsHtml(suggested) + '</select></div>' +
      '<div class="block" id="qNewWrap" hidden><label for="qNew">New category</label><input id="qNew" maxlength="24" placeholder="e.g. Reading"></div>' +
      '<div class="block"><label for="qTags">Tags</label><input id="qTags" maxlength="80" placeholder="work, daily (optional)"></div>' +
      '<div class="qfoot"><button class="btn ghost" id="qBack2">Back</button><button class="btn" id="qSave">Save to shelf</button></div>';
    root.innerHTML = html;
    $('qCat').onchange = e => { $('qNewWrap').hidden = e.target.value !== '__new'; };
    $('qBack2').onclick = () => { s.phase = 'questions'; s.step = s.questions.length - 1; s.busy = false; renderQuiz(); };
    $('qSave').onclick = () => {
      let cat = $('qCat').value;
      if (cat === '__new') cat = exactCategory($('qNew').value);
      if (!cat || cat === '__new') { $('qNew').focus(); return; }
      const app = commitDraft(a, $('qName').value.trim() || a.name, cat, parseTags($('qTags').value));
      toast(app.name + ' saved to ' + app.category);
      nextInQueue();
    };
  }
  const skip = $('qSkip'); if (skip) skip.onclick = skipQuiz;
}
