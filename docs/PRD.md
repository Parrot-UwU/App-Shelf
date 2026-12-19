# PRD: App Shelf (Android)

## 1. Summary
App Shelf is an Android app that organises the apps a person uses into categories. Each app gets a plain summary written from its Play Store page. Everything is stored on the phone. The person supplies their own Gemini API key.

## 2. Problem
People install many apps and forget what each one is for or why they kept it. Play Store lists and phone folders give no context. This app keeps a personal, searchable shelf with short notes on what each app does and how the person uses it.

## 3. Target users
- Main user: the owner (Ansh), a Class 12 student who also runs a repair shop and tests many tools.
- Anyone who keeps a lot of apps and wants them sorted without effort.
- Comfortable pasting an API key once. No account, no server.

## 4. Goals
- Add an app in under 30 seconds by link, share, manual entry, or a scan of the phone.
- Useful info with no typing: name, icon, developer, summary, best at, features.
- Sorting that feels personal: a short swipeable quiz, or automatic sorting for bulk adds.
- Works offline for everything already saved. Data never leaves the phone except the store lookup and the AI call.

## 5. Non-goals
- No accounts, sync between phones, or backend.
- No ratings, reviews, or price tracking. Ratings shown are whatever the store page gave.
- No launching or uninstalling apps from inside App Shelf.
- No Play Store publishing. It is a sideloaded personal APK.
- No iOS.

## 6. Features
### F1. Add by link
Paste one or more Play Store links. Optional "sort automatically" skips the quiz.
### F2. Share into the app
Use Share in the Play Store and pick App Shelf. Works when the app is closed or already open. Several shares queue up.
### F3. Scan installed apps
Lists launchable apps on the phone. Filter, hide system apps, select many, import. Already-added apps are marked.
### F4. Manual add
Name, category, optional summary, tags and link. "Fill with AI" writes a summary from the name and marks it as a guess.
### F5. Auto app info
Reads the store page on the phone, then Gemini writes a summary, best-at line and features. If either fails, the app still saves with a fallback.
### F6. Organising quiz
Swipeable cards, 10, 12 or 15 questions. Tap an answer to advance. Swipe left to skip, right to go back. Then name, category and tags.
### F7. Home
Category cards, a Pinned strip, tag chips, and recently added apps.
### F8. Search
Matches name, summary, category, note, features and tags.
### F9. Favourites and sorting
Pin an app. Pinned apps float to the top. Sort by recent or A to Z.
### F10. Tags and notes
Free tags on any app, and a short note. Tags open a filtered list.
### F11. Edit, move, remove
From the detail screen or by long-press on a row (or the three-dot button). Every removal and move can be undone.
### F12. Manage categories
Long-press a category card to rename or delete. Renaming to an existing name merges. Deleting moves its apps to Uncategorised. Both can be undone.
### F13. Stats
Totals, apps per category, top tags.
### F14. Backup
Export to a JSON file and share it. Import merges without overwriting. The API key is never exported.
### F15. Settings
Theme (system, light, dark), Gemini key with a test button, quiz length, delete all with undo.
### F16. Android back button
Closes sheets first, then screens, then exits from the home screen.

## 7. User flow
Add (link, share, manual, or phone) → app info is read → quiz or automatic sort → saved on the shelf → find it by category, tag, pin, or search.

## 8. Success metrics
- A link becomes a saved, categorised app in under 30 seconds.
- Fewer than 1 in 10 imports fall back to a guessed name (once tested against the live store).
- The person still opens it a month later.

## 9. Constraints and assumptions
- Store details come from a public page that Google can change.
- Free Gemini keys have a low per-minute limit.
- Android 8 and newer. Built with Capacitor 7.

## 10. Open questions
- Does the live Play Store page still expose `og:` tags and the `ld+json` block? Needs a real-device test.
- Is a compile-clean native plugin enough, or does Android 14 or newer need extra manifest changes for the share intent?
