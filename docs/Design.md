# Design: App Shelf (Android)

## 1. Direction
Clean, modern, card-based. One sans-serif font. Each theme has its own colour identity instead of one accent swapped between light and dark.
- **Light:** sage paper with a deep emerald accent.
- **Dark:** violet ink with a lavender accent.

## 2. Colour tokens
Defined in `:root` in `www/styles.css`. Never hard-code a colour that has a token.

| Token | Light | Dark |
|---|---|---|
| `--bg` | `#F1F4F0` | `#141020` |
| `--surface` | `#FFFFFF` | `#1D1830` |
| `--ink` | `#142019` | `#F1EDFB` |
| `--muted` | `#5D6B63` | `#A79DC2` |
| `--line` | `#DDE4DC` | `#2E2748` |
| `--accent` | `#0F7B5F` | `#B79CFF` |
| `--on-accent` | `#FFFFFF` | `#1A1030` |
| `--accent-soft` | `#DDF0E8` | `#2B2450` |
| `--danger` | `#C0392B` | `#FF8A80` |
| `--fav` | `#C77D0A` | `#FFC857` |

Category badges and app tiles without an icon use a 10-colour palette (`PALETTE` in `core.js`) picked from a hash of the name, so a name always gets the same colour. White text sits on all of them.
The theme follows the phone by default. Settings can force light or dark. `theme-color` is `#F1F4F0` or `#141020`.

## 3. Typography
Inter only, bundled at `www/fonts/inter.woff2` so it works offline. System sans-serif is the fallback. No serif.
- Screen title 30px, weight 700. Sub-screen title 22px. Sheet title 20px.
- Body 15px. Secondary text 13 to 14px in `--muted`.
- Quiz question 23px, weight 650.

## 4. Layout
- One column, max width 640px, 18px side padding.
- Bottom sheets for add, settings, edit, move, rename and menus.
- The quiz is a full-screen layer above everything.
- A floating Add app button on home and list screens. It is hidden on detail and stats.
- Bottom padding leaves room so the button never covers the last item.
- Safe-area insets are respected at top and bottom.
- Must work at 360px wide with no horizontal scroll.

## 5. Shape and spacing
- Cards and rows: 18px radius. Inputs and buttons: 12 to 14px. Sheets: 24px on top. Quiz card: 26px. Pills and the floating button: fully round.
- App tiles: 46px with 13px radius. Detail hero 66px with 18px radius.
- Borders are 1px `--line`. No shadows, except on the floating button and the active quiz card, which need to lift off what is behind them.

## 6. Components
- **Category card:** coloured letter badge, name, app count, three-dot button. Long-press opens the menu.
- **App row:** tile, name (with ellipsis), one-line summary, a small star if pinned, three-dot button. Long-press opens the menu.
- **Pinned strip:** horizontally scrolling tiles under a "Pinned" heading with "See all".
- **Chips and pills:** rounded, `--accent-soft` for pills, outlined for chips.
- **Segmented control:** used for Add tabs and Theme.
- **Action menu:** stacked full-width buttons in a sheet. The danger action is red.
- **Quiz:** a stack of cards with two faint cards behind the active one. Progress bar above. Back and Skip below.
- **Stats:** four tiles and horizontal bars coloured per category.
- **Toast:** ink-coloured pill above the button, with an underlined Undo.

## 7. Motion
Minimal. Sheet slide-up, quiz card fly-out and fade-in, skeleton shimmer while loading, small transitions from user actions. All motion is removed with `prefers-reduced-motion`.

## 8. Copy voice
Plain, short, sentence case. Buttons say what they do: "Save to shelf", "Sort automatically, skip the quiz". Errors say what went wrong and how to fix it. No emojis.

## 9. Accessibility
- Visible focus ring in the accent colour.
- Icon buttons have `aria-label`s. Toggles use `aria-pressed`, `aria-checked` or `aria-selected`.
- Touch targets at least 42px.
- Text contrast is high in both themes. The toast's Undo uses the toast's own text colour, not the accent, so it stays readable in both.
- Every long-press action also has a visible three-dot button.

## 10. Do not
- Add new colours, fonts, or radii without updating this file.
- Use emojis, serif type, gradients, or extra shadows.
- Put text over a photo or icon.
- Rely on colour alone to show state.
