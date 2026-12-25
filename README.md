# TAYA - sino ang taya?

> Walang gulatan sa bayaran. Fair, simple, at transparent ang hatian.

Group expense-sharing for Filipinos: restaurant bills, Airbnb stays, trips, gas, groceries. Next.js 14 · TypeScript · Tailwind · Supabase (Postgres, Auth, Storage, RLS) · Vercel.

## Run it locally

```bash
npm install
cp .env.example .env.local      # fill in your Supabase URL + anon key
npm test                        # money, splits, nights, settlements, ledger
npm run test:db                 # migrations + integrity/RLS checks on a throwaway local Postgres
npm run dev                     # http://localhost:3000
```

### 1. Create the Supabase project
1. Create a project at supabase.com.
2. SQL editor → paste and run `supabase/migrations/0001_init.sql` (tables, constraints, indexes, RLS, RPC functions, storage buckets + policies).
   Then run `supabase/migrations/0002_pending_bills_multi_payer.sql` (pending bills, several payers, "covered by"). Run it BEFORE deploying code that uses it; it is additive and safe to re-run.
   Then run `supabase/migrations/0003_payment_methods.sql` (payment methods, QR codes, receipts; private storage buckets).
   Then run `supabase/migrations/0004_favorites_simple_categories.sql` (favorites + the 6 simple categories; existing items are remapped).
   Then run `supabase/migrations/0005_group_photos.sql` (group photos). Run it before deploying code that uses it.
   Then run `supabase/migrations/0006_group_management.sql` (archive / restore / delete / leave rules and audit log; needs 0002).
   Then run `supabase/migrations/0007_balance_integrity.sql` (balance integrity rules; needs 0002 and 0006, safe to re-run). Afterwards run `supabase/audit.sql` (read-only): each query should return no rows.
   Then run `supabase/migrations/0008_notifications_and_receipts.sql` (notification wording and preferences, delete alerts, receipt size and type limits; safe to re-run). The app works before it is run, but without those notification features.
3. **Authentication → URL Configuration**: set *Site URL* to your deployed URL (and add `http://localhost:3000/auth/callback` and `https://YOUR-DOMAIN/auth/callback` to *Redirect URLs*).
4. **Authentication → Providers → Email**: keep email confirmation on for production.
5. **Settings → API**: copy the Project URL and the **anon** key into `.env.local`.

### 2. Deploy to Vercel
1. Push the repo to GitHub, import it in Vercel (framework preset: Next.js, no build overrides).
2. Add environment variables (Production + Preview):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_SITE_URL` → your Vercel/production URL
3. Deploy. Then update the Supabase Site URL / Redirect URLs to the production domain.

**Never** put the `service_role` key in Vercel env vars for this app. It isn't needed; every write goes through RLS or a `security definer` function that checks `auth.uid()`.

## Project layout

```
supabase/migrations/0001_init.sql   schema, RLS, RPCs, storage policies
supabase/migrations/0002_pending_bills_multi_payer.sql   pending bills, multi-payer, covered-by
supabase/migrations/0003_payment_methods.sql   payment methods, private QR + receipt storage
src/lib/engine/                     pure, tested money logic (no React, no DB)
  money.ts          centavos, parsing, largest-remainder allocation
  split.ts          equal · unequal · percentage · shares · itemized · custom
  accommodation.ts  night-weighted Airbnb/hotel split
  settle.ts         net balances + debt simplification
src/lib/ledger.ts                   the one place balances/totals are derived for every screen
src/lib/expense-draft.ts            form state → engine input (shared client/server)
src/app/actions.ts                  server actions (re-validate everything)
src/app/(app)/…                     dashboard, groups, expenses, alerts, settings
src/components/                     design-system components, app shell, expense form
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for decisions, user journeys and the design system.

## Screens added for the brand update
- `/welcome`: skippable four-screen tour (new accounts land there; also linked from the landing and login pages). No database change.
- `/analytics`: spending, shares, trends, categories, groups, contributions, balances and settlement history. Calculations are in `src/lib/analytics.ts`; balances come from the same ledger as the dashboard. All queries run as the signed-in user, so RLS applies. No database change.
- Brand: coin graphics in `src/components/brand.tsx`, colours in `src/app/globals.css` (`--chart-1` / `--chart-2` are the chart series).

## Receipt scanning

Receipts are read in the browser with [Tesseract.js](https://github.com/naptha/tesseract.js): no outside service, no API key, no per-scan fee, and the photo only leaves the device if it is saved with an expense (private `receipts` bucket, group members only). `npm run dev` and `npm run build` first copy the reader files (about 14 MB) into `public/ocr`. Expect mistakes on crumpled, faded or handwritten receipts, which is why every scan must be reviewed before saving.

## Push notifications

Web push, with no per-message fee. Sending runs in a Supabase Edge Function, so the service-role key never goes to Vercel or the browser.

1. Run `supabase/migrations/0008_notifications_and_receipts.sql`, `0009_web_push.sql`, then `0010_push_config.sql`, in the SQL Editor.
2. Deploy `supabase/functions/send-push` as `send-push` with **Verify JWT off** (the function checks the push secret itself).
3. SQL Editor (replace both values):
   ```sql
   select vault.create_secret('https://YOUR-PROJECT.supabase.co/functions/v1/send-push', 'taya_push_url');
   select vault.create_secret('https://YOUR-APP-ADDRESS', 'taya_push_subject');
   ```
4. Make the keys once. The function creates them and keeps the private key in Vault:
   ```sql
   select net.http_post(
     url := (select decrypted_secret from vault.decrypted_secrets where name = 'taya_push_url'),
     body := '{"setup": true}'::jsonb,
     headers := jsonb_build_object('Content-Type', 'application/json', 'x-taya-push-secret',
       (select decrypted_secret from vault.decrypted_secrets where name = 'taya_push_secret')));
   -- a few seconds later, the public key is in:
   select content from net._http_response order by id desc limit 1;
   ```
5. Vercel → Environment Variables: `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (the public key only), then redeploy.

Each person turns it on per device from the Alerts page. On iPhone and iPad, Taya must be added to the Home Screen first.
