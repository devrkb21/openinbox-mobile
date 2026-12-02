# Design

How OpenInbox Mobile looks and moves, and the pieces every screen is built from. The code is in `src/ui/` (import from `@/ui`) and `src/lib/theme.ts`.

## Principles

- **Mail first.** The content is the interface: quiet surfaces, one accent color, no decoration that doesn't help read or act on mail.
- **Calm and dense.** A lot of mail on a screen, but with clear rhythm: consistent spacing, one type scale, strong hierarchy between who, what and when.
- **It answers the touch.** Everything pressable reacts at once (a small sink, a highlight), actions give a light haptic, and anything destructive can be undone.
- **Fast.** Show what's known immediately (cached mail, skeletons), never a blank screen or a lone spinner where a layout is known.
- **For everyone.** Every control has a label and a 44-point target; text scales; contrast holds in light and dark.

## Color (`useTheme()`)

One neutral ramp and one accent. Never hard-code a color in a screen.

| Token | Use |
| --- | --- |
| `bg` | The page behind grouped cards (Settings, admin). |
| `surface` | Lists, cards, bars, sheets. Mail lists and conversations sit directly on `surface`. |
| `surface2` | Fields, chips, icon tiles, a pressed row. |
| `surface3` | Pressed on `surface2`, skeletons, grips. |
| `border` / `borderStrong` | Hairlines between rows / outlines of fields and cards. |
| `text` / `muted` / `faint` | Primary text / secondary / tertiary and placeholders. |
| `primary` / `primaryText` | The accent and text on it: the one main action, unread marks, links. |
| `primarySoft` / `primarySoftText` | A tint of the accent: selected chips and rows, badges. |
| `danger`, `success`, `warning` (+ `…Soft`) | Signals, and their tinted backgrounds. |
| `star` | Starred. |
| `scrim`, `inverse`, `inverseText` | Behind sheets; toasts. |

## Type (`<Txt variant>`)

Inter, in four weights. All text goes through `Txt`; never use React Native's `Text` or `fontWeight` in a screen (a custom font needs a family per weight, which `Txt`'s `weight` prop picks).

| Variant | Size / line | Use |
| --- | --- | --- |
| `display` | 30 / 36 bold | A screen's big title (Inbox, Welcome). |
| `title` | 22 / 28 bold | A conversation's subject, a section's title. |
| `headline` | 17 / 24 semibold | Bar titles, card titles, a sender's name in a message. |
| `body` | 15 / 22 | Reading text, row labels. |
| `callout` | 14 / 20 | Secondary lines, buttons in bars, chips. |
| `caption` | 12.5 / 17 | Times, hints, counts. |
| `overline` | 11.5 caps semibold | Group headings ("TODAY", "ACCOUNTS"). |

Unread is `weight="semibold"` on the sender and subject, never a bigger size.

## Space, shape, motion (`space`, `radius`, `motion`, `shadow`)

- **Spacing** on a 4-point grid: `xs 4, sm 8, md 12, lg 16, xl 20, xxl 24, xxxl 32`. Screen gutters are `lg` (16). Rows are at least 54 tall.
- **Radii:** `sm 8` (small buttons, tiles), `md 12` (buttons, fields), `lg 16` (cards), `xl 22` (sheets), `pill`.
- **Shadows** only under things that float: the compose button, sheets, toasts (`shadow(1|2)`).
- **Motion:** presses use `Tap` (spring `motion.press`). Sheets and drawers settle with `motion.sheet`. Lists animate rows leaving. Keep everything under 250 ms, and nothing moves just to decorate.

## Icons (`<Icon icon={…} />`, `<IconButton>`)

Lucide (`lucide-react-native`), the set the web app uses, at stroke 1.75. Sizes: 20 inline, 22 in bars, 16–18 in buttons and chips. Never emoji or text glyphs (★, 📎, ›) as icons. An icon alone must be an `IconButton` with a `label`.

Common ones: `Inbox, Star, Send, FileText (drafts), Clock (snoozed), Archive, ShieldAlert (spam), Trash2, Search, PenLine (compose), Paperclip, Reply, ReplyAll, Forward, MoreVertical, ArrowLeft, X, Check, ChevronRight, ChevronDown, Settings, Shield (admin), Bell, MailOpen, Mail`.

## Components (`@/ui`)

| Component | What |
| --- | --- |
| `AppBar` | The top bar: back (or `back="close"` / `"none"`), `title`, `subtitle`, `right` actions, or a `center` element. Every screen draws its own; the navigator's headers are off. |
| `Txt` | Text. |
| `Tap` | Anything pressable. `scale={1} highlight={t.surface2}` for rows. |
| `Icon`, `IconButton` | Icons. |
| `Avatar` | Initials on a person's own color; `selected` shows a check. |
| `Button` | `kind`: primary, secondary, ghost, danger, dangerSoft. `size`: lg, md, sm. Optional `icon`. One primary per screen. |
| `Field` | A labelled text field with `hint`, `error`, and a `right` slot. |
| `Chip`, `Badge`, `Segmented`, `Switch` | Filters, statuses, a choice of a few, on/off. |
| `EmptyState`, `ErrorState`, `Skeleton`, `ListSkeleton` | What shows instead of content. |

Also `Sheet` (choices from the bottom, options take an `icon`), `Section` / `Row` (grouped settings rows, rows take an `icon`), and `useToast()` in `src/components/`.

## Patterns

- **Lists of mail** sit on `surface`, edge to edge, with hairlines inset to the text. Group by day with an `overline` heading.
- **Grouped pages** (Settings, admin) sit on `bg`, with `Section` cards and 20 between groups.
- **Loading:** `ListSkeleton` for lists, a skeleton of the layout elsewhere. A spinner only inside a button or for a short wait with no layout.
- **Empty and error:** `EmptyState` with an icon, a sentence, and the way out.
- **Destructive actions** are red, ask first when they can't be undone, and offer Undo when they can.
- **Feedback:** a toast for what just happened, with Undo where possible; a haptic on actions (`haptics.tap/select/success/warning`).
- **Dark mode** is designed, not inverted: check both.
