# Build the APK

You need: Node 18 or newer, and Android Studio (it includes the Android SDK and Java 17+).

## One-time setup
```bash
npm install
npm run android:add     # creates android/, installs the native plugin, patches the manifest, syncs
npm run assets          # makes the launcher icon and splash screens from assets/
```
`android:add` does three things you would otherwise do by hand:
1. `npx cap add android`
2. `node scripts/setup-android.js` copies `native/AppShelfNativePlugin.java` and `native/MainActivity.java` into the Android project, adds a `<queries>` block (so the app can list your installed apps), and adds a share intent-filter (so "Share" in the Play Store can send a link to App Shelf).
3. `npx cap sync android`

## Every time you change files in `www/`
```bash
npm run android:setup   # re-applies the native setup (safe to repeat) and syncs
npm run open            # opens Android Studio
```
In Android Studio: Build > Build Bundle(s) / APK(s) > Build APK(s).
The APK is at `android/app/build/outputs/apk/debug/app-debug.apk`.

Or from the terminal in one step:
```bash
npm run build:apk
```

## Run the tests
```bash
npm test                # 242 headless checks, no phone needed
```
Optional layout check in a real browser (360px wide, light and dark, saves screenshots):
```bash
npm i -D playwright && npx playwright install chromium
node tests/visual.js
```

## Things to check if something does not work
1. `capacitor.config.json` has `"CapacitorHttp": { "enabled": true }`. This lets the app read Play Store pages without browser CORS blocks. Do not remove it.
2. The manifest has the internet permission (Capacitor adds it). `setup-android.js` warns if it is missing.
3. Scanning installed apps shows "plugin may not be installed"? Run `npm run android:setup`, then rebuild. `MainActivity.java` must register `AppShelfNativePlugin`.
4. Sharing a Play Store link does nothing? Check the manifest has the `appshelf:share` intent-filter and that `MainActivity` is `singleTask`.
5. Change `appId` in `capacitor.config.json` before `android:add` if you want your own package name. The setup script follows it.

## First run on the phone
1. Open the app, tap the gear icon.
2. Paste your Gemini API key from https://aistudio.google.com and tap Test key.
3. Tap Add app. Use Link, Manual, or On phone.

## What to test on a real device
None of this has been run on a real phone yet. Please check:
- Add one app from a link with the key set. Confirm the name, icon, developer and summary appear. This is the first real test of the Play Store page reader.
- Add one with airplane mode on. It should fall back without crashing.
- On phone tab: scan, pick a few apps, import with "Sort automatically" on and off.
- Open an app in the Play Store, tap Share, choose App Shelf. The quiz should open for that app.
- Press and hold an app row and a category card. Swipe the quiz cards left and right.
- Android back button: closes sheets, then screens, then exits from the home screen.
- Export a backup, delete all, then import it.
- Rotate the phone. Check light and dark mode.

## Known risks
- **Play Store markup changes.** The reader uses `og:title`, `og:description`, `og:image` and the `ld+json` block. If Google changes them, the app falls back to a guessed name and a generic summary. The fix is in `scrapeStore()` in `www/js/ai.js`.
- **The native plugin has not been compiled.** There is no Java compiler in the environment where it was written. Every Capacitor method it calls was checked against the real Capacitor 7 source, but a compile error on your machine is still possible. It is one small file: `native/AppShelfNativePlugin.java`.
- **The Gemini key lives in the phone's local storage.** Fine for personal use. Never publish an APK with a key inside it.
- **Model name.** `gemini-2.5-flash` is set as `GEMINI_MODEL` at the top of `www/js/ai.js`. If Google retires it, change that one line.
- **Free Gemini keys have a low per-minute limit.** Scanning and auto-sorting many apps can hit it. The app waits and retries once, then falls back to the store category for that app.
