# UI audit: Social Planner web app

Date: 2026-12-07. Branch: `ui/restructure`. Scope: everything under `web/src`.

Method: read every component, ran the app against a local PostgREST mock (260 synthetic posts, some with
absurdly long text and URLs), and clicked through every view and dialog at 1440px and 375px.
Each item has an ID so the fix commits can reference it. See "Status" at the end for where each was fixed.

## Stack (detected, not assumed)

| Area | Finding |
|---|---|
| Framework | React 18 + Vite 5 + TypeScript (strict). Single page, no router. |
| Routing | None. `view` lives in React state and is mirrored to `?view=` with `history.replaceState`, so Back/Forward never moves between views. |
| Styling | One 826-line global `index.css` (BEM-ish class names) plus `MediaUpload.css`. Tailwind is *installed but broken*: `tailwindcss@3.4` with the `@tailwindcss/postcss@4` plugin and a v3 `tailwind.config.js`. No utility class is generated (the `w-3 h-3` etc. in `PlatformIcon` are dead). |
| State | `PostContext` (useReducer) for posts; everything else is ~60 `useState` calls in `App.tsx` (1042 lines). |
| UI libraries | None. No shadcn, Radix, icon library or toast library. Every button, modal, select, toast, tab and popover is hand-rolled. |
| Theme | Dark only (`<html data-theme="dark">`, `color-scheme: dark`). There is no light theme, so none is added. |
| Fonts | Bricolage Grotesque from Google Fonts, declared twice (Tailwind config and `body`). |
| Tests | `node --test` files in `web/tests` (pure lib tests). No lint config. `bulk-json.test.cjs` fails on `main` (stale expectation after the carousel feature). |

## Z-index

| ID | Issue | Where |
|---|---|---|
| Z1 | Header is `z-index: 1000`, modal overlay is `100`: the sticky top bar paints **over** every dialog backdrop, so the backdrop looks like it covers only half the page and dialog titles slide under the header. | `.topbar`, `.overlay` |
| Z2 | Ten unrelated ad-hoc values: 1, 2, 20, 100, 1000, `1000 !important`, 9999, 10000, `2147483647 !important`. | `index.css` |
| Z3 | Calendar hover preview uses `z-index: 2147483647 !important` and per-cell `z-index` juggling to escape the grid's stacking context. | `.cal-preview`, `.cal-cell-open` |
| Z4 | Toast stack (10000) and boot pill (9999) are unrelated to the rest of the scale. | `.toast-stack`, `.app-boot` |

## Overlays (dialogs, popovers, sheets)

| ID | Issue | Where |
|---|---|---|
| O1 | Seven hand-rolled modals, each with its own `.overlay` div rendered inline (not portaled): edit post, export, reuse, create single, create JSON, create strategy, calendar day. | `App.tsx`, `Calendar.tsx`, `CreatePost/*`, `BulkImport/*`, `ReuseScheduler/*` |
| O2 | No focus trap, no focus return, no body scroll lock. Tab escapes the dialog into the page behind it. | all modals |
| O3 | Esc handling is a global `keydown` chain in `App.tsx` plus a second listener in `Calendar.tsx`; Esc on the day panel also fires the App handler. | `App.tsx`, `Calendar.tsx` |
| O4 | Overlays do not close when the view changes (keyboard shortcut, URL change). Back button does not change view at all. | `App.tsx` |
| O5 | Dirty forms close without warning: clicking the backdrop of Edit post, Reuse or Create discards typed content instantly. | all form modals |
| O6 | Edit/Create/JSON/Strategy are mounted conditionally by three state variables; switching tabs inside Create unmounts and remounts a different modal (flash, lost state). | `App.tsx` |
| O7 | Calendar hover preview is a fixed-position div positioned by hand with `getBoundingClientRect`; dismissed on any scroll; not keyboard reachable (hover only, click pins). | `Calendar.tsx` |
| O8 | Strategy delete uses `window.confirm`. | `StrategyWorkflow.tsx` |
| O9 | Dialogs are centered boxes on mobile with `max-height: 88vh`; at 375px the Create dialog footer overlaps the calendar and the header sits on top of it. | `.panel` |

## Truncation and wrapping

| ID | Issue | Where |
|---|---|---|
| T1 | Literal escape sequences render on screen: `·` in the table subtitle, `…` in the search placeholder, `—` in empty social URL cells (JSX text does not process `\u` escapes). | `Tables.tsx` |
| T2 | `escapeHtml()` is applied to React text, so `&`, `<`, quotes render as `&amp;`, `&lt;`, `&#39;` (React already escapes). | `Tables.tsx`, `App.tsx` published view |
| T3 | "Metrics updated" column calls `Number(isoString)` and renders `Invalid Date` for every synced post. | `relativeTime` in `Tables.tsx` and `lib/metrics.ts` |
| T4 | Table forces `min-width: 1380px`; long unbroken captions and URLs blow out preview cells; truncated cells use the native `title` attribute only (not keyboard accessible). | `.data-table` |
| T5 | Calendar grid forces `min-width: 1050px`, so at 375px the month needs horizontal scrolling with a 7-column grid of 150px cells. | `.cal-grid`, `.cal-weekdays` |
| T6 | Analysis y-axis labels are clipped: "136,328" renders as "36,328" because the left margin is fixed at 52px. | `Analysis.tsx` `Chart` |
| T7 | `truncate()` helpers slice strings by character count instead of using CSS, so text is cut mid-word at every width and never uses available space. | `Calendar.tsx`, `Tables.tsx` |
| T8 | Header wraps into four uneven rows at 375px; view nav buttons wrap their labels ("Media / Upload"). | `.topbar` |
| T9 | Metrics sync bar at 375px stacks 10 pill buttons vertically next to a floating Sync button. | `.cal-sync-bar` |

## Animation

| ID | Issue | Where |
|---|---|---|
| A1 | Durations and curves are scattered (`.15s ease`, `.16s`, `.18s`, `.2s cubic-bezier(.2,.8,.2,1)`, `.24s`, `.28s`, `.35s`, `.45s`). No tokens. | `index.css` |
| A2 | Overlays appear with a CSS fade but vanish instantly (no exit animation). Toasts have an `out` class that is never applied. | `.overlay`, `Toast.tsx` |
| A3 | No button press feedback, no validation shake, no success feedback beyond a toast. | global |
| A4 | Fake 600ms "Loading..." boot pill that is shown regardless of real loading state, with a white background on the dark theme. | `App.tsx` `.app-boot` |
| A5 | Reduced-motion rule exists (good) but is the only motion policy. | `index.css` |

## Loading, empty, error

| ID | Issue | Where |
|---|---|---|
| L1 | Loading is a plain text bar ("Loading posts from the database..."); the calendar and table are not rendered at all while loading (layout jumps when data arrives). | `App.tsx` |
| L2 | Error state reloads the whole page as its only retry. | `App.tsx` |
| L3 | Empty states are one dashed hint line; Tables shows "No posts match" inside a table cell with an unstyled `.empty-note` class. | `App.tsx`, `Tables.tsx` |
| L4 | Async buttons swap their label text ("Rebuilding cache…", "Saving…") and change width. No spinner. | header, Reuse, Media upload |
| L5 | Delete is immediate and permanent, with a toast saying it can be undone via Ctrl+Z; Ctrl+Z only restores local React state, the row is already gone from Supabase (data desync). | `PostContext`, `App.tsx` |
| L6 | Duplicate toasts: delete and move both toast in `PostContext` **and** in `App.tsx`; bulk delete toasts once per row. | `App.tsx` |
| L7 | Toasts use a white card (`rgba(255,255,255,.98)`) with white title text on the dark theme: titles are invisible. | `.toast` |

## Consistency

| ID | Issue | Where |
|---|---|---|
| C1 | Six button classes (`btn-primary`, `btn-secondary`, `btn-danger`, `btn-import`, `btn-mini`, raw `<button>`), three different radii (6, 7, 8px) and four font sizes for buttons. | `index.css` |
| C2 | Five tab implementations: view nav, table tabs, metrics tabs, reuse tabs, create workflow tabs. | various |
| C3 | Three segmented "chip" pickers built differently: sync options, export options, create mode picker. | various |
| C4 | Edit post offers LinkedIn and X, which cannot publish; Reuse and Create offer only the four supported platforms. | `App.tsx` |
| C5 | Header shows Prev/Today/Next month controls on every view, including Tables, Analysis and Media upload where they do nothing. | `App.tsx` |
| C6 | Title Case and sentence case mixed ("Bulk Import JSON", "Rebuild Posts Cache", "Create Post", "Add post", "Validate & Preview"). | everywhere |
| C7 | Terminology: "Reuse & Schedule", "Reuse", "Create Post", "Bulk Import JSON" (which opens Create Post on its JSON tab), "Analysis" vs "metrics". | everywhere |
| C8 | Hard-coded colors outside the palette: light-theme greens/ambers in `.storage-status`, `#D9D9D9` border on `.bulk-errors`, `#2563eb` in toasts, `#e5e5e5` / `#fafafa` in charts, a second token set redefined inside `.media-upload`. | `index.css`, `Analysis.tsx` |
| C9 | Inline style objects in JSX for spacing and typography (`style={{ marginTop: 8 }}`, `fontSize: ".68rem"` etc.). | `App.tsx`, `Tables.tsx` |
| C10 | Dates shown as `2026-12-07`, `Dec 7`, `Oct 8 · 15:15`, `12/07/2026` (native input), and times as `12:30:00` with seconds. No timezone shown next to scheduled times. | various |

## Forms and inputs

| ID | Issue | Where |
|---|---|---|
| F1 | 13 native `<select>` elements; one uses `selected` on `<option>` (React warning). | Tables, Analysis, Edit post, Strategy, Reuse, Create (reply target) |
| F2 | 11 native `type="date"` inputs with the OS date UI; each only accepts one format. | Edit, Export, Sync, Create, Strategy, Reuse, Analysis |
| F3 | Edit post validates only "platform and date" via toast; no inline errors. Reuse shows all errors in one list at the bottom. | `App.tsx`, `ReuseSchedulerModal.tsx` |
| F4 | Poll options are four loose text inputs with "Remove" buttons; no duplicate guard. | `CreatePostWorkflow.tsx` |
| F5 | Media URL fields reject URLs without a protocol; captions and IDs are not trimmed before validation. | Edit, Reuse, Create |
| F6 | Create Post, Multiple images: "Next" always fails with "Validate the media URL before continuing" even after two images upload (checks single `media`). | `CreatePostWorkflow.tsx` `goToPlatforms` |
| F7 | Tables delete mode: row checkboxes are `readOnly` with no handler and rows have no click handler in selection mode, so nothing can be selected; "Select all visible" does nothing. | `Tables.tsx` |

## Accessibility

| ID | Issue | Where |
|---|---|---|
| X1 | Icon-only close buttons render "×" with no `aria-label`. | all modals, toasts, calendar preview |
| X2 | No visible focus style on most controls (`outline: none` on inputs, default on buttons). | `index.css` |
| X3 | Status shown by color in sync results and media status. Status badges have text (good). | `Calendar.tsx`, `MediaUpload.tsx` |
| X4 | Hit areas under 32px: calendar platform chips (21px), close buttons, `btn-mini` (≈26px), checkboxes (15px). | various |
| X5 | View nav and table tabs are buttons without tab semantics; create tabs claim `role="tab"` without `tabpanel` or arrow-key support. | various |
| X6 | Muted text `#777` on `#111` is 4.1:1, below AA for small text. | `--subtle` |

## Duplicated or hand-rolled components

| Component | Copies | Where |
|---|---|---|
| Button | 6 classes + raw buttons | `index.css` (`btn-*`, `.month-nav button`, `.view-nav button`, `.table-tab`, `.metrics-tab`, `.cal-sync-options button`, `.create-mode-picker button`, `.reuse-tabs button`, `.analysis-pagination button`, `.platform-pick-btn`) |
| Modal / dialog | 7 | listed in O1 |
| Popover | 1 hand-positioned | calendar hover preview |
| Select | 13 native | listed in F1 |
| Date input | 11 native | listed in F2 |
| Tabs | 5 | listed in C2 |
| Segmented picker | 3 | listed in C3 |
| Badge | 2 (`.status-badge`, `.cal-preview-type`) | Tables, Calendar |
| Card | 6 (`.kpi-card`, `.chart-card`, `.analysis-card`, `.destination-card`, `.review-card`, `.reuse-item`) | various |
| Toast | 1 custom provider + 1 dead duplicate `<div className="toast-stack">` in `App.tsx` | `Toast.tsx`, `App.tsx` |
| Progress | 4 (`.create-upload-progress`, `.bulk-progress`, `.progress-bar`, native `<progress>`) | various |
| Table | 4 styles (`data-table`, `analysis-table`, `preview-table`, media results) | various |
| Platform picker | 2 (`.platform-picker`, `.destination-options`) | Edit, Reuse, Create |
| Post modal | 1 dead (`Post/PostModal.tsx`, 603 lines, imported nowhere) plus `common/index.ts` barrel that is imported nowhere | `components/Post`, `components/common/index.ts` |
| Helpers | `escapeHtml`, `truncate`, `relativeTime`, `metricNumber`, `prettyDateShort` each defined twice | `Tables.tsx`, `lib/metrics.ts` |
| Icons | Hand-drawn SVG brand icons only; UI glyphs are text characters (×, ▶, ▼, ✓, ↗, →) | everywhere |

## Status (after `ui/restructure`)

Every item above is fixed on the branch. Commit per item:

| IDs | Fixed in |
|---|---|
| Stack: Tailwind not running | `db466ff` build(web): make Tailwind actually run (v4) |
| Z1–Z4, C8, X6, L7 (colors) | `3916ba0` refactor(ui): design tokens and z-index scale |
| L6, L7 | `c9da967` feat(ui): toasts through Sonner, duplicates removed |
| O1–O6, O8, O9, C4, C5, L5, F3, F5 (edit/export) | `66160e2` feat(ui): modals to shadcn Dialog, overlays close on route change |
| F6 | `6185822` fix(web): multiple-image posts continue past the content step |
| O7, T5, T8, T9, X3 | `138e797` feat(ui): calendar popovers, day sheet, compact mobile grid |
| F7 | `98a668e` fix(web): row selection in posts delete mode |
| T1–T4, T7, C2, L3, X5 (table) | `7948b75` feat(ui): posts table on shadcn Table, Select, Tabs |
| F1–F5, C3 | `8f498e0` feat(ui): replace native selects, dates and inputs in every form |
| T6, C9 | `24cd48a` fix(ui): truncation and layout for Analytics and Media |
| A1–A5 | `f58d24c` feat(motion): motion system and reduced-motion support |
| L1, L2, L4 | `23dc3c6` feat(ui): skeletons, retryable errors, optimistic reschedule |
| (shortcuts) | `f9f3dea` feat(ui): command palette and keyboard shortcuts |
| X1, X2, X4, X5 | `0d85000` fix(a11y): no nested interactive cells; axe reports zero violations |
| C6, C7, C10 | `42f1e03` refactor(ui): sentence case, plain copy, no filler |
| Final sweep | `cce04ed` (320px), `6d0b03b` (1440px) |

Found while fixing (not in the first pass):

- F8: imported Facebook posts keep their text in `caption`, but the old edit modal only showed
  `content`, so the text was invisible and could not be edited. Fixed in `66160e2`.
- Threads and X brand icons were black on black. Fixed in `138e797`.
- Bulk JSON test failed on `main` (stale expectation). Fixed in `2d511b0`.

Duplicates deleted: `Post/PostModal.tsx` (dead, 603 lines), `common/index.ts` (dead barrel),
`CreatePost/CreateWorkflowTabs.tsx`, `MediaUpload/MediaUpload.css`, the second toast stack,
six button classes, five tab bars, three segmented pickers, four progress bars, four table styles,
and about 700 lines of `index.css`.
