# App Shelf

An Android app that organises your Play Store apps into categories, with short AI-written summaries. Everything stays on your phone.

<!-- Add a screenshot or 30-second GIF here: ![App Shelf](docs/screenshots/home.png) -->

## Features
- **Three ways to add apps:** paste Play Store links, enter manually, or scan apps installed on the phone.
- **Share to add:** tap Share in the Play Store and pick App Shelf.
- **Quick-sort quiz:** answer a few taps (swipe to skip or go back) or let it sort automatically.
- **AI summaries** using the Gemini API with your own free key. The key is stored on the device and is never included in exports.
- **Pin, rename and long-press menus**, plus JSON **export/backup**.
- Local-first: no account and no server.

## Tech
Capacitor (Android), vanilla JavaScript (`www/js`), a small native Java plugin (`native/`), Gemini 2.5 Flash API, Node-based test suite (242 checks, no phone needed).

## Install (no coding needed)
Download the latest APK from the **Releases** page of this repository, open it on your Android phone and allow "Install unknown apps" when asked. Only install APKs from sources you trust.

## Build it yourself (for developers)
```bash
npm install
npm run android:add
npm run assets
npm run open        # opens Android Studio, then Build > Build APK
```
Install the APK, open the app, tap the gear icon, paste a Gemini key (free at https://aistudio.google.com) and tap **Test key**.

After editing `www/`: `npm run android:setup`.
Tests: `npm test`. See `BUILD.md` for the real-device checklist and `docs/` for the PRD, architecture and design rules.

## Known limitations
Play Store page scraping can break when Google changes its markup; the fix lives in `scrapeStore()` in `www/js/ai.js`.

## About
Built by **Ansh**, founder of [Ansh Infotech](https://anshinfotech.odoo.com), a laptop and PC repair shop in Ghaziabad. I design the product, test it on real devices and make the decisions; AI coding tools help me write the code.

<!-- CHECK: draft text, edit so it is true for you -->
## Why I built it
My phone had hundreds of apps and the Play Store gives no way to organise what you have found or want to try. App Shelf is a personal shelf for them.

## Disclaimer
This project is provided "as is", without warranty of any kind. It is made by an individual for learning and personal use. If anything goes wrong, including bugs, data loss, device or account problems, or misuse, the author is not responsible. Use it at your own risk and keep backups of anything important.
