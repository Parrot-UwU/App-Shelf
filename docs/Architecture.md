# Architecture: App Shelf (Android)

## 1. Overview
A Capacitor 7 Android app. The UI is plain HTML, CSS and JavaScript in `www/`. A small Java plugin adds two things the web layer cannot do: list installed apps and receive links shared from the Play Store. There is no backend. Data lives in `localStorage`.

## 2. Tech stack
- Vanilla JS, no bundler, no framework. Scripts load in order from `index.html` and share one global scope.
- Capacitor 7: `@capacitor/core` (vendored as `www/js/vendor/capacitor.js`), app, browser, filesystem, share, and `CapacitorHttp`.
- Gemini `gemini-2.5-flash` with the user's own key.
- Inter font, bundled.
- Tests: jsdom (headless) and optional Playwright (visual).

## 3. File structure
```
www/
  index.html            all screens, sheets, quiz layer
  styles.css            tokens and components
  fonts/inter.woff2
  js/vendor/capacitor.js   Capacitor web runtime (plain script build)
  js/core.js            state, storage, helpers, theme, native bridge, network
  js/ai.js              Play Store reader, Gemini calls, draft builder
  js/views.js           navigation, home/list/detail/stats, menus, edit, move, categories, long-press
  js/quiz.js            swipeable quiz and commit
  js/add.js             link, manual, phone scan, share intake, import pipeline
  js/settings.js        theme, key, backup and restore
  js/main.js            back button, boot
native/
  AppShelfNativePlugin.java, MainActivity.java   copied into android/ by the setup script
scripts/
  setup-android.js      installs native files, patches the manifest (idempotent)
  sync-web.js           refreshes the vendored Capacitor runtime
assets/                 icon and splash sources for @capacitor/assets
tests/
  app.test.js           242 headless tests (npm test)
  visual.js             optional real-browser layout check
docs/                   this folder
```

## 4. Data model
```
App = { pkg, url, name, developer, icon, rating, summary, bestAt,
        features[], category, tags[], note, fav, aiGuess, added }
Settings = { key, qCount (10|12|15), theme (system|light|dark), sort (recent|az) }
```
- Storage keys: `appshelf.v2.apps`, `appshelf.v2.settings`.
- `pkg` is the unique key. Manually added apps without a link get `manual.<slug>.<time>`.
- `aiGuess` is true when the summary came from a name only, not from the store page.
- `UNCAT = 'Uncategorised'` is the fallback category and cannot be deleted.
- Every app passes through `normaliseApp()` on load and on import. It fixes types and drops unsafe icon or link URLs.
- **Groups (added 1.2.0):** `app.category` is always a specific subcategory (e.g. "Coupon
  Finder"), never a group name. The 8 fixed top-level groups (`GROUPS` in core.js) are a
  *derived* view: `groupFor(category)` maps any subcategory to a group by keyword match,
  computed fresh every render, never stored. This means the taxonomy can be edited freely
  without any data migration.

## 5. Screens and navigation
`nav = { screen, mode, value, appPkg, query, from, groupFrom }`. Screens: home, list (mode: category, group, tag, favs or all), detail, stats. `mode: 'group'` shows subcategory cards for a group with more than one in use, or falls straight to the flat app list if it only has one. `mode: 'all'` is the flat "Browse all apps" list. `nav.from` records whether detail was opened from a list or from home, so Back returns to the right place; `nav.groupFrom` does the same for a subcategory opened from inside its group screen. `show()` clears `groupFrom` by default so it never leaks into an unrelated navigation. Sheets: add, settings, edit, move, rename, menu. The quiz is a layer above all of them.

## 6. App flow
1. **Import** (`importIds`): ids → read store pages 3 at a time (`mapPool` + `buildDraft`) → either commit directly (auto-sort) or append to `queue`.
2. **Quiz:** `nextInQueue` → `makeQuiz` (or `fallbackQuiz`) → cards → `suggestFromAnswers` → name step → `commitDraft`.
3. **Share:** the native plugin stores cold-start text (`getSharedText`) or fires `shareReceived` → `handleSharedText` → `importIds`.
4. **Scan:** `getInstalledApps` → pick list → `importIds` with the phone's app names as fallback names.
5. **Back button:** `handleBack` closes the quiz step, then sheets, then screens, then the search, then exits.

## 7. Module responsibilities
- `core.js`: no UI beyond `toast`. Owns `apps` and `settings`.
- `ai.js`: the only place that talks to the store or Gemini.
- `views.js`: the only place that renders screens and runs long-press and delegated clicks.
- `quiz.js` and `add.js` call into `views.js` helpers (`icoHtml`, `catOptionsHtml`, `show`).

## 8. External calls
- `GET https://play.google.com/store/apps/details?id=<pkg>&hl=en&gl=US` through `CapacitorHttp` (no CORS).
- `POST https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent` with header `x-goog-api-key`. One retry after a 429.
- Sent to Gemini: public store text and quiz answers only.

## 9. Error handling
Every AI or store call has a non-AI fallback, and one failure in a batch never stops the rest. Errors show inline or as a toast. Missing native plugins produce a plain message instead of a crash.

## 10. Security and privacy
- All user, store and AI text goes through `esc()` before `innerHTML`. Icon URLs pass `safeUrl` (https only) and `cssUrl`.
- The key is stored only in `localStorage` and never exported.
- Backups are sanitised on import: fields capped, URLs checked, junk skipped.
- Installed-app scanning uses a `<queries>` block for launcher apps, so it needs no broad package-visibility permission. The list stays on the phone.

## 11. Known limitations
- The Play Store page is not an API. Markup changes will break the reader (fallbacks apply).
- The Java plugin was checked against Capacitor source but never compiled or run on a device.
- Data lives in `localStorage`. Clearing app data deletes it, so back up.
