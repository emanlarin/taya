# TAYA - sino ang taya?

> Walang gulatan sa bayaran. Fair, simple, at transparent ang hatian.

Group expense-sharing for Filipinos: restaurant bills, Airbnb stays, trips, gas, groceries. Next.js 14 · TypeScript · Tailwind · Supabase (Postgres, Auth, Storage, RLS) · Vercel.

## Run it locally

```bash
npm install
cp .env.example .env.local      # fill in your Supabase URL + anon key
npm test                        # 27 engine tests (money, splits, nights, settlements)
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
3. **Authentication → URL Configuration**: set *Site URL* to your deployed URL (and add `http://localhost:3000/auth/callback` and `https://YOUR-DOMAIN/auth/callback` to *Redirect URLs*).
4. **Authentication → Providers → Email**: keep email confirmation on for production (set the code length to 6). Then **Authentication → Emails → Templates → Confirm signup** and add the code to the email body, e.g. `<p>Your Taya code: <strong>{{ .Token }}</strong></p>` (you can keep the `{{ .ConfirmationURL }}` link too). Sign-up now asks for this 6-digit code on the `/verify` page. For real users, set up your own SMTP under **Authentication → Emails → SMTP Settings**, because Supabase's built-in sender allows only a few emails per hour.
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
src/lib/expense-draft.ts            form state → engine input (shared client/server)
src/app/actions.ts                  server actions (re-validate everything)
src/app/(app)/…                     dashboard, groups, expenses, alerts, settings
src/components/                     design-system components, app shell, expense form
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for decisions, user journeys and the design system.
