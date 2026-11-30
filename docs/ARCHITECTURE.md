# Taya — Architecture, Journeys & Design System

## 1. Key architectural decisions

| Decision | Why |
|---|---|
| **Integer centavos everywhere** (`bigint` in Postgres, `number` ints in TS) | Floats can't represent ₱0.10 exactly. Parsing happens once (`toCentavos`); display happens once (`formatPHP`). |
| **Largest-remainder allocation** | ₱100 ÷ 3 → 33.34 / 33.33 / 33.33. The sum always equals the total; leftover centavos rotate (by index/item/night) so nobody is always the one who pays the extra centavo. |
| **One engine, three checks** | The same pure engine powers the live preview (client), the server action (recomputes from the raw draft; the browser's numbers are never trusted) and Postgres (`save_expense` re-sums, plus a *deferred constraint trigger* that makes it impossible for splits ≠ expense amount to be committed). |
| **Settlements are claims until confirmed** | Payer marks "Nabayaran ko na" → `pending`. Only the **receiver** can confirm (RLS enforces `to_user = auth.uid()`). Only `confirmed` rows change balances. Nothing is auto-marked paid. |
| **Balances are derived, never stored** | Net = Σ paid − Σ shares ± confirmed settlements, recomputed from source rows. No drift, no stale totals, easy to audit. |
| **RLS-first security** | Every table has RLS. Membership checks use `security definer` helpers (`is_group_member`, `is_group_admin`) to avoid recursive policies. Invite codes are only usable through `join_group_by_code()`; they're never exposed to non-members. Receipts live in a private bucket scoped by `<group_id>/…` folder and are served via short-lived signed URLs. |
| **Server actions + RPC, no service-role key** | Atomic multi-row writes (`create_group`, `save_expense`) happen in SQL functions that run as the caller's `auth.uid()`. |
| **Self-hosted font (`@fontsource`)** | No build-time dependency on Google Fonts; faster, more private. |

### Debt simplification — honest note
Minimising payments exactly is NP-hard (it's a zero-sum partition problem). Taya cancels exact matches first, then greedily pairs the largest debtor with the largest creditor. This guarantees ≤ n−1 payments for n people with non-zero balances and every balance reaches exactly zero (verified by a 200-run randomized test). It's optimal in the common cases (one person fronted most costs; exact matches) and near-optimal otherwise.

## 2. Data model

`auth.users` → `profiles` (1:1, auto-created by trigger) → `group_members` (role: owner/admin/member) → `groups` → `expenses` → `expense_splits`; plus `settlements`, `notifications`, `categories`.
`expenses.split_meta` (jsonb) keeps the original inputs (items, percentages, stays…) so any expense can be re-opened and edited exactly as entered.

Future-ready columns: `groups.currency` (multi-currency), `profiles.gcash_number` (GCash/Maya), `settlements.method`, `expenses.receipt_path` (OCR), `invite_code` (QR invites).

## 3. User journeys

1. **First run:** Landing → Sign up → Dashboard (empty state) → *Gumawa ng unang grupo* → group opens on the **Members** tab with the invite code/link front-and-centre.
2. **Invite:** Share `/join/CODE` → friend signs in (redirected back via `?next=`) → confirms → in the group.
3. **Add expense:** Group → *+ Gastos* → name, amount, who paid → pick method → live "Bahagi ng bawat isa" preview → save → everyone else gets a notification.
4. **Settle up:** *Balanse* tab → "Sino ang taya?" lists the minimal payments → payer taps *Nabayaran ko na* (+ GCash/Maya/Cash) → receiver sees it under *Naghihintay ng confirmation* → *Natanggap ko* → balances update, payer is notified.

## 4. Design system

**Brand idea:** *taya* (the one who fronts / bets / "it") — a woven mark of four squares (ivory, gold, terracotta, forest): a shared weave, like a banig where every strand carries part of the load.

**Filipino identity, expressed through system, not clip-art**
- **Inabel band** (`.inabel-band`): thin warp-stripe pattern used as a divider / header accent.
- **Banig** (`.banig`, `.banig-light`): woven-diamond texture at very low contrast on hero surfaces and empty states.
- **Capiz** (`.capiz`): soft, warm, translucent shell-pane surfaces for the mobile top/bottom bars.
- Language: Taglish microcopy ("Sino ang taya?", "Nabayaran ko na", "Okay na").

**Tokens** (see `tailwind.config.ts`)
- Ivory `#FAF6EC` background · Forest `#1F4D3A` primary · Terracotta `#C4553A` accent / "you owe" · Gold `#E3B341` highlight · Charcoal `#26231F` text.
- Type: Plus Jakarta Sans (variable); tabular numerals on for peso alignment. Display weight 800 for headings.
- Radius: 20px cards (`xl2`), 28px hero (`xl3`), pill buttons. Shadows are soft and warm (`card`, `lift`), no heavy gradients, no glassmorphism blur-fests.
- Targets: ≥44px touch targets, visible focus rings, labelled inputs, `aria-live` on the split preview, `role="radiogroup"` for the method picker.
- Colour is never the only signal: owed/owing always carries a text label.

**Navigation:** mobile = capiz bottom tab bar (Home · Grupo · Alerts · Ako) with sticky save bar on forms; ≥ md = left sidebar.

## 5. Known limits / next steps
- PWA: manifest + icon are in; **no service worker / offline mode yet**, and no PNG icon set (needed for best iOS/Android install icons).
- `group_invite` notification type exists in the enum but isn't emitted yet (joining is by link/code, not by targeting an existing user).
- Notifications are in-app only (no email/push).
- Settlement reminders are rate-limited to one per pair per 24h.
- Roadmap: OCR receipts, GCash/Maya deep links, QR invites, multi-currency, PDF/Excel export, analytics, recurring expenses.
