# UI rules (web)

**Use `components/ui` first. Never recreate a component that exists.**

Before writing any UI element, check these folders in this order:

1. `web/src/components/ui` — shadcn/ui primitives (Button, Input, Textarea, Label, Select, Command,
   Dialog, AlertDialog, Sheet, Popover, DropdownMenu, Tooltip, Tabs, ToggleGroup, RadioGroup,
   Checkbox, Badge, Card, Table, Calendar, Skeleton, Progress, Form, Sonner).
2. `web/src/components/app` — app-level wrappers built once and reused everywhere:
   `PageHeader`, `EmptyState`, `ConfirmDialog`, `FormDialog`, `FormField`, `StatusBadge`,
   `PlatformLabel`, `TruncatedText`, `DatePicker`, `TagInput`, `CommandPalette`, `LoadingSkeletons`.

If neither has it, add a shadcn component to `components/ui` (copy the shadcn source and style it
with the tokens). One component per job, imported from one place.

## Tokens

`web/src/styles/tokens.css` is the single source of truth for color, type scale, spacing (4px),
radius, shadow, z-index and motion. Use Tailwind utilities generated from it (`bg-panel`,
`text-muted-foreground`, `rounded-md`, `shadow-md`, `z-modal`, `duration-standard`, `ease-out`)
or `var(--token)`. No hex colors, no `z-[n]`, no one-off font sizes in components.

The app is dark-only by design.

### Layering (only these values)

| Token | Value | For |
|---|---|---|
| `z-sticky` | 10 | sticky table cells, bulk bar |
| `z-header` | 20 | app header |
| `z-dropdown` | 30 | reserved for in-flow menus (none today) |
| `z-overlay` | 40 | dialog and sheet backdrops |
| `z-modal` | 50 | dialogs and sheets |
| `z-popover` | 60 | popovers, selects, menus (they can open inside dialogs), confirm dialogs |
| `z-toast` | 70 | toasts |
| `z-tooltip` | 80 | tooltips |

Overlays are portaled (Radix). Do not add `transform`, `filter` or `z-index` to layout parents.

## Overlays

- Forms in dialogs use `FormDialog`: it blocks closing while busy, asks "Discard changes?" when
  dirty, and closes at once when clean. Cancel buttons call `useRequestClose()`.
- Only one dialog at a time (App holds a single `overlay` state). A `ConfirmDialog` is the only
  thing allowed to stack on top.
- Every view change closes overlays.

## Forms and text

- No native `<select>` or `type="date"`. Use `Select` (short lists), a `Command` combobox (long or
  searchable lists), `DatePicker`, `TagInput` for multi-value fields.
- Errors go under the field (`FormField` / `FormMessage`), never only in a toast.
- Accept loose input, store strict output (`normalizeUrl`, `parseDateInput`).
- Single-line text in flex rows: `min-w-0` on the parent and `TruncatedText` (tooltip when cut).
  Long text: `TruncatedText lines={2|3}`. URLs and IDs: `[overflow-wrap:anywhere]`.
- Sentence case. Dates via `formatDate` / `formatTime` / `formatDateTime` from `lib/dates.ts`.

## Motion

Use the hooks in `web/src/styles/motion.css` (`enter-fade`, `stagger`, `row-enter`, `check-pop`,
`field-error`, `success-pulse`, `delete-dip`, `launch-dip`, …). Durations come from tokens
(micro 120ms, standard 220ms, large 340ms); nothing in the UI path runs over 500ms; animate
`transform` and `opacity` only. `prefers-reduced-motion` is handled globally.

## Feedback

- Async buttons: `<Button loading>` (keeps its width, shows a spinner, disables itself).
- Reversible deletes and moves: do it at once and offer Undo in the toast. `AlertDialog` only for
  things that cannot be undone.
- Every async surface has loading (skeleton shaped like the result), empty, error with retry and
  success states.

## Accessibility

Icon-only buttons need `aria-label`. Keep visible focus rings. Do not convey status by color
alone. Hit areas: 40px desktop, 44px touch (use `size="icon"`, `.icon-btn`, or an `::after`
extension).
