# Rules: App Shelf (instructions for the AI)

Read this file, PRD.md, Architecture.md, Design.md, and Memory.md before making any change. If a request conflicts with these rules, say so and ask before proceeding.

## 1. Scope
- Do only what the current phase in Phases.md asks. No extra features.
- Do not refactor unrelated code while fixing something.
- Ask when a requirement is unclear. Never guess and build.
- Never promise data the app cannot get. Store details come from a page that Google can change.

## 2. Tech rules
**Use**
- Vanilla HTML, CSS and JavaScript in `www/`, split as in Architecture.md.
- Capacitor 7 with `CapacitorHttp` for store and Gemini requests.
- `localStorage` wrapped in `try/catch`.
- The Gemini `generateContent` endpoint with the user's own key.
- Inter with a system fallback.

**Do not use**
- Frameworks or build tools unless the user approves.
- `<form>` tags. Use click and change handlers.
- `eval`, `document.write`, or inline event attributes in the app code.
- Any remote script, tracker, or analytics library.
- Any third-party proxy or paid scraping service.
- Hard-coded API keys anywhere.
- Emojis in the UI.
- The `QUERY_ALL_PACKAGES` permission. The `<queries>` block is enough.

## 3. AI call rules
- Use `responseMimeType: application/json` and say "return only valid JSON" in the prompt.
- Strip code fences before `JSON.parse`.
- Every AI call needs a non-AI fallback. The user must never hit a dead end.
- Never invent a developer name. Leave it empty when unknown.
- Do not invent facts the store text does not support.
- Quiz length is 10, 12 or 15 questions with 3 to 4 short options.
- Send only public store text and quiz answers. Nothing else about the user.

## 4. Error handling
- Show errors inline in plain language: what went wrong and how to fix it.
- Never use `alert()`. Use the inline message or the toast.
- Remove debug `console.log` calls before finishing.
- A failure in one app in a batch must not stop the rest.

## 5. Security rules
- Escape all user, store and AI text with `esc()` before `innerHTML`.
- Validate every link with `extractIds()` or `safeUrl()` before use.
- Open external links through the Capacitor Browser plugin, or `window.open(..., 'noopener')` on the web.
- Never log or display the API key after it is saved. Never put it in an export.

## 6. Code style
- Small functions with one job. Descriptive names.
- Reuse `esc`, `colorFor`, `toast`, `saveApps`, `render`, `exactCategory`, `matchCategory`. Use `matchCategory` only for AI suggestions and `exactCategory` for names the user typed.
- Comment the why, not the what.
- Keep colours in CSS variables. Never hard-code a colour that has a token.
- Keep everything usable at 360px wide.
- Top-level names are shared across script files. Do not reuse a name.

## 7. UI rules
- Follow Design.md exactly. No new colours, fonts or radii.
- Copy is plain and short, in sentence case. Buttons say what they do.
- Every destructive action offers Undo.
- Every long-press action also has a visible button.
- Keep visible focus and respect `prefers-reduced-motion`.

## 8. Data rules
- Storage keys are `appshelf.v2.apps` and `appshelf.v2.settings`. A schema change means a version bump and a migration.
- `pkg` is the unique key. No duplicates.
- Never delete user data without a clear user action.
- Importing a backup never overwrites or wipes existing apps.

## 9. Testing before saying "done"
- `node --check` every JS file.
- Run `npm test`. Add a test for every bug fixed and every feature added.
- After any change to how the tests are written, break the code on purpose once to confirm a test fails.
- Run `node tests/visual.js` after UI changes.
- After native or manifest changes, run `npm run android:setup` and build.
- Say plainly what was not tested (real device, live Play Store, Java compile).

## 10. Workflow rules
- Work one phase at a time.
- At the end of every session, update Memory.md.
- Summarise changes in a few bullets. Do not paste whole files back.
- Use Memory.md first for context. Do not re-read the whole codebase.
