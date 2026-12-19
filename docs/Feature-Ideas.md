# 30 feature ideas and the one question each needs

None of these are built yet. Each is a real, buildable idea with a specific decision
attached — answer the question (or just say "build #4, #9 and #17" or similar) and I will
build exactly that, nothing more.

## Organising and browsing
1. **Custom group order.** Drag the 8 group cards on Home into whatever order you want, instead of most-apps-first.
   *Q: Should the order be remembered per-device, or should there also be a "pin this group to the top" option per group?*

2. **A ninth group you define yourself.** Right now Other catches anything the keyword list misses. Let you promote "Other" into a real named group once it has enough apps in it.
   *Q: Should this happen automatically once Other passes a certain size (e.g. 4+ apps), or only when you tap a button to do it?*

3. **Group icons instead of letter badges.** Each of the 8 groups gets a small purpose-drawn icon (a shopping bag for Shopping & Finance, a dumbbell for Health & Lifestyle) instead of a single letter.
   *Q: Simple line icons matching the current minimal style, or a bit more illustrated/playful?*

4. **Recently used, not just recently added.** Track when you last *opened* an app's detail page and show a "Recently opened" section separate from "Recently added."
   *Q: Should opening the detail screen count as "used," or should it only count apps you actually tap "Open in Play Store" on?*

5. **Collapse a group's cards on Home when it has only 1 app.** A group with a single app currently still gets its own full card. Could instead fold single-app groups into a compact "Other apps" row.
   *Q: Do you want this, or do you like seeing every group represented equally on Home even with 1 app?*

## AI and data quality
6. **A "Refresh info" button on the detail screen.** Re-run the store scrape and AI analysis for one app, for when the Play Store listing has changed since you added it.
   *Q: Should this cost nothing extra (just re-run silently) or should it ask for confirmation since it uses your Gemini quota?*

7. **Confidence flag when the AI subcategory disagrees with the store's own category.** E.g. store says "Shopping," AI says "Coupon Finder" — show both quietly, or just the AI's.
   *Q: Do you want to see when they disagree, or is showing just the sharper AI answer (current behavior) enough?*

8. **Bulk re-categorize with AI.** Select several apps at once and have the AI re-suggest subcategories for all of them together, useful after this taxonomy change for apps added before it existed.
   *Q: Should this touch apps you've already manually corrected, or only ones you haven't edited since adding?*

9. **Let the AI read more than the Play Store page** — e.g. paste in the app's own "About" screen text (exactly what you did manually for Zave) as an optional extra source.
   *Q: A paste-in text box in Edit, or a way to import a screenshot of the About screen and have Gemini read the text off it?*

10. **Detect and merge near-duplicate subcategories.** "Coupon Finder" and "Coupon Finders" ending up as two separate shelves.
    *Q: Should merging happen automatically the moment it's detected, or only suggested to you with a one-tap confirm?*

## Adding apps
11. **Add straight from a Play Store search**, typing a name and picking from real search results, instead of needing the exact link.
    *Q: Are you comfortable with the app making a Play Store search request (same technique as the current store-page reader), or should this stay link-only for reliability?*

12. **Batch share.** Select multiple apps in the Play Store's own multi-select (where supported) and share them all to App Shelf at once.
    *Q: Is this something your phone's Play Store app actually supports, or should I look into Android's batch-share intent instead?*

13. **Remember apps you removed**, so re-adding the same app later pre-fills the name/category you'd already given it instead of starting fresh.
    *Q: Keep that memory forever, or only for a set number of days after removal?*

14. **Detect apps you have installed but haven't added to the shelf**, and gently surface them (not auto-add) next time you open the app.
    *Q: How often should this check run — every time you open the app, or only when you tap "On phone" yourself?*

## Personal use and habits
15. **"Haven't opened in a while" nudge.** Apps not marked opened (see #4) in 60+ days get a quiet flag, maybe on the Stats screen.
    *Q: Should this ever be a push notification, or strictly something you only see when you open the app and check Stats?*

16. **Personal rating**, separate from the Play Store's rating — your own 1–5 star opinion on whether the app is actually worth keeping.
    *Q: Should this replace the store rating on the app card, or sit alongside it?*

17. **"Why I keep this" note prompt.** When adding an app, optionally answer one quick question — why did you install it — stored as the note.
    *Q: Should this be a required step in the quiz, or stay fully optional like Note already is?*

18. **Spending-linked apps get a small money icon.** Apps in Shopping & Finance could optionally track "apps I've saved money through," a simple tally you update manually.
    *Q: Just a manual tally you tap to increment, or should it actually store amounts (e.g. "saved ₹150 via this coupon")?*

19. **A "shelf health" score on Stats** — percentage of apps with a favourite, a note, or opened recently, as a rough measure of how curated your shelf actually is.
    *Q: Is this something you'd actually look at, or does Stats already have enough on it?*

## Visual and interaction
20. **Custom accent color per group**, instead of the shared hash-based palette, so Shopping & Finance is always the same color across every device.
    *Q: Should this be user-editable per group, or should I just pick a fixed, sensible color for each of the 8 groups once?*

21. **A compact list view toggle** for the app list screens — smaller rows, more visible at once, for people with many apps in one subcategory.
    *Q: Should this be a per-screen toggle, or a global setting under Settings?*

22. **Swipe-to-pin or swipe-to-remove directly on app rows**, instead of needing the long-press menu every time.
    *Q: Swipe right to pin, swipe left to remove — does that direction feel right, or the reverse?*

23. **Group cards show the top app's icon as a small preview**, not just a letter badge, so Shopping & Finance visually hints "Zave" at a glance.
    *Q: The most recently added app in the group, or the one you use most (once #4 exists)?*

24. **A "just added" animation or badge** on an app for the first day after adding it, so recent adds are easy to spot without opening Recently Added.
    *Q: A small badge on the row, or is the existing "Recently added" section on Home already enough?*

## Data, backup, and trust
25. **Scheduled backup reminders.** A gentle nag if you haven't exported a backup in 30+ days, since data only lives in local storage.
    *Q: Should this be a banner inside the app, or would you want it as an actual Android notification (needs a new permission)?*

26. **Backup to Google Drive directly**, instead of the current share-sheet export.
    *Q: Are you comfortable granting Drive access for this, or does the current "export and save it yourself" flow already feel fine?*

27. **Show exactly what data would be sent to Gemini before the first AI call**, a one-time transparency screen (store text, quiz answers — nothing else).
    *Q: Worth a dedicated screen, or is documenting it in Settings/BUILD.md enough for you personally?*

28. **A "why this category" explanation on the detail screen** — show the one sentence Gemini used to justify the subcategory, so mistakes are easy to spot and fix.
    *Q: Should this show automatically, or only when you tap something like "Why this category?"*

## Bigger, later ideas
29. **A home-screen widget** showing your Pinned apps or a shortcut into a specific group, so App Shelf is useful without opening the app itself.
    *Q: More useful as a Pinned-apps widget, or a "jump straight into [group]" shortcut widget?*

30. **Multiple shelves/profiles** — e.g. a separate shelf for work apps vs personal apps, switchable from Settings.
    *Q: Is this actually a problem you have today, or is it a "maybe eventually" idea rather than something to prioritize now?*

---

**How to use this list:** reply with the numbers you want (e.g. "do 4, 9, 17, and 25") and,
where a question matters, your answer to it. I will build only what you ask for, follow
the same testing standard as everything above (write tests, prove they catch real
breakage, run the real-browser check), and report back honestly about what was and
wasn't verified.
