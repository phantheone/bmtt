# BMT Lifeprint — Booking & Payments Demo

Streetwear barbershop appointment booking for **BMT Lifeprint, Shillong** — pick a service, choose an IST slot, hold it for 5 minutes, pay 100% upfront, and get a printable cinema-style booking pass.

Built with **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS v4**, **Supabase**, and **Razorpay**.

---

## Features

- **3-step booking flow** — Service → Calendar (IST) → Morning / Afternoon / Evening slots.
- **2 switchable themes** (saved in `localStorage`): Dark (pitch-black `#09090B` + warm bone `#F4F4F0` with ember accents) and a warm-bone editorial Light mode.
- **Precision Street type system**: Space Grotesk 600–700 for headings, Plus Jakarta Sans 400–500 for UI/body copy, and Geist Mono 500–600 for slot times, prices and compact labels.
- **5-minute atomic slot holds** — pending holds block double-booking; expired holds release automatically. Every timer is real.
- **Razorpay Checkout** — server-created orders, HMAC-SHA256 signature verification, idempotent confirmation.
- **Demo mode out of the box** — no keys required. Uses an in-memory seeded database and a simulated Razorpay test checkout that exercises the exact same hold → order → verify flow.
- **Supabase live mode** — `supabase/schema.sql` creates tables, RLS policies and the `create_booking_hold` RPC that serializes concurrent requests with an advisory lock.
- **Barber Admin Dashboard (`/admin`)** — PIN login, today/upcoming bookings, revenue, active holds, reference photos lightbox, block full days or single slots.
- **WhatsApp sharing** — send a booking summary from the ticket, or tap the customer's number from the admin dashboard.
- **Haircut reference photos** — up to 3 images, compressed in the browser before upload.
- **Portfolio strip** — drop `work-1.jpg` … `work-8.jpg` and `logo.png` into `public/images/`.

---

## Quick Start (zero config)

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The app boots in **demo mode**:

| Integration | Demo default | How to go live |
| --- | --- | --- |
| Database / holds | In-memory seeded store | Add Supabase keys + set `NEXT_PUBLIC_APP_MODE=live` |
| Payments | Simulated Razorpay test checkout | Add `NEXT_PUBLIC_RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` |
| Admin | PIN `2026` | Set `ADMIN_PIN` + `ADMIN_SESSION_SECRET` |

The integration status pills under the header show exactly which mode is active.

---

## Razorpay Setup (Test Mode)

Razorpay keys work independently of Supabase — you can use real Razorpay **test** checkout while still running the local demo database.

1. Open the [Razorpay Dashboard](https://dashboard.razorpay.com/) in **Test Mode** → *Account & Settings → API Keys → Generate Test Key*.
2. Add the keys to `.env.local` (never commit this file):

   ```env
   NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxxx
   RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxxxxxx
   ```

3. Restart `npm run dev` and reload the page. The payment chip changes to **Razorpay Test Mode**, and the checkout step opens the real Razorpay Checkout window.

### How the payment flow is verified

1. `POST /api/bookings` creates a pending hold (5-minute expiry, conflict-checked).
2. `POST /api/razorpay/order` creates the Razorpay order for the exact booking amount and stores the order id on the hold.
3. Razorpay Checkout returns `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature`.
4. `POST /api/razorpay/verify` checks the order belongs to the booking, verifies `HMAC_SHA256(order_id + "|" + payment_id, key_secret)`, then confirms the booking.

When keys are **not** configured, step 2 returns a simulated `order_sim_*` order and step 4 confirms it in demo mode. Once keys are configured, simulated confirmation is rejected with `403`.

Test credentials: use Razorpay's standard test card `4111 1111 1111 1111` (any future expiry, any CVV) or test UPI `success@razorpay`.

---

## Supabase Setup (Live Database)

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run the contents of [`supabase/schema.sql`](supabase/schema.sql). This creates:
   - `barbers`, `services`, `bookings`, `blocked_slots`
   - Row Level Security (server-only writes)
   - `create_booking_hold(...)` RPC with an advisory lock and overlap checks, executable only by `service_role`

   The schema is idempotent — safe to run again after updates.
3. Copy keys from **Project Settings → API** into `.env.local` (leave `NEXT_PUBLIC_APP_MODE=demo` for now):

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...
   ```

4. Run the readiness check:

   ```bash
   npm run db:check
   ```

   It verifies the keys, all four tables, the `create_booking_hold` RPC, the seeded services/barber, and that RLS blocks anonymous reads of `bookings`. Until the schema is applied it exits with the exact next step.

5. Once `db:check` reports **READY**, set `NEXT_PUBLIC_APP_MODE=live` in `.env.local` and restart `npm run dev`. The header pills switch to **SUPABASE LIVE** (and **RAZORPAY TEST** if Razorpay test keys are set).

> Set `NEXT_PUBLIC_APP_MODE=live` only after the schema is in place and `npm run db:check` passes. Leave it as `demo` to keep using the local seeded store.

### What the live path does

- **Availability** (`GET /api/bookings`): reads `bookings` + `blocked_slots` for the date, then computes slots in IST (Mon–Sat, 10:00–19:00, 45-minute grid). Confirmed bookings and unexpired `pending` holds block every occupied slot, so 90m (2 slots) and 135m (3 slots) services reserve back-to-back windows and reject any overlap.
- **5-minute hold** (`POST /api/bookings`): calls the `create_booking_hold` RPC. It takes a per-barber/date advisory lock, marks stale holds `expired`, rejects blocked or overlapping slots (`SLOT_BLOCKED` / `SLOT_CONFLICT`), and inserts a `pending` row with `expires_at = now() + 5 minutes`.
- **Confirm / release**: `POST /api/razorpay/verify` flips `pending → confirmed` only while `expires_at > now()`; cancelling checkout calls `DELETE /api/bookings/:id`, which flips the hold to `cancelled` immediately.
- **Admin blocks** (`/api/admin/blocks`): inserts/deletes rows in `blocked_slots`; a unique index on `(barber_id, block_date, slot_time)` keeps taps idempotent.

---

## Environment Variables

Copy `.env.example` to `.env.local` and fill in what you need.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_APP_MODE` | `demo` (local in-memory store) or `live` (Supabase) |
| `NEXT_PUBLIC_SITE_URL` | Canonical site URL (optional) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key (public) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** Supabase service role key |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Razorpay Key ID (`rzp_test_...` or `rzp_live_...`) |
| `RAZORPAY_KEY_SECRET` | **Server-only** Razorpay Key Secret |
| `ADMIN_PIN` | PIN to unlock `/admin` (default `2026`) |
| `ADMIN_SESSION_SECRET` | Optional secret for signing the admin session cookie |

---

## Admin Dashboard

Go to [`/admin`](http://localhost:3000/admin) and enter the PIN (default `2026`).

- **Quick Controls** (always visible):
  - **Walk-in Now** — one tap blocks the next free slot today (or the slot currently in progress) as a walk-in.
  - **Today's slot chips** — tap any open slot to block it for a walk-in, tap a blocked slot to reopen it; booked/held/past slots are locked.
  - **Emergency: Close Today** — one tap closes all of today for bookings; the same button becomes **Reopen Today**.
- **Today / Upcoming** tabs list confirmed bookings with customer contact, style notes, home address and reference photos.
- **Block Slots / Days** lets the barber close a full day or a single 45-minute slot for any date; availability updates immediately on the booking page.
- The header shows the live integration chips (database + payment mode).

---

## Project Structure

```text
src/
  app/
    page.tsx                 Booking site
    admin/page.tsx           Barber dashboard
    layout.tsx               Fonts, metadata, theme bootstrap
    globals.css              Theme tokens for dark/light themes + print styles
    api/
      bookings/route.ts      GET availability (month/date), POST create hold
      bookings/[id]/route.ts GET booking, DELETE release hold
      razorpay/order/route.ts  Create Razorpay (or simulated) order
      razorpay/verify/route.ts Verify signature & confirm booking
      admin/login/route.ts   Admin PIN session
      admin/bookings/route.ts Admin booking list
      admin/blocks/route.ts  Add / remove manual blocks
  components/                BookingStudio, CalendarPane, TimeSlotPane,
                             CheckoutModal, BookingPass, ShopHeader,
                             PortfolioStrip, AdminDashboard, BrandLogo
  lib/
    config.ts                Shop, services, slot grid, integration flags
    store.ts                 Demo + Supabase data layer
    slots.ts                 Slot availability & hold conflict logic
    razorpay.ts              Razorpay client & signature verification
    supabase.ts              Server-side Supabase admin client
    time.ts                  IST date/time helpers
    validation.ts            Zod schemas
    admin-auth.ts            Signed admin cookie
supabase/schema.sql          Tables, RLS, atomic hold RPC, grants
public/images/               Logo + portfolio photos
```

---

## Deploying to Vercel

Vercel automatically detects Next.js. The project targets Node.js 20.9+ in
`package.json`; the included `package-lock.json` lets Vercel install the same
dependency versions as local builds.

### 1. Push the project to GitHub

If it is not already a GitHub repository:

1. Create an empty repository on GitHub (do not initialize it with a README).
2. In a terminal opened in this project folder, run:

   ```bash
   git init
   git add .
   git commit -m "Prepare BMT Lifeprint for Vercel"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
   git push -u origin main
   ```

   Never add `.env.local` to GitHub. It is ignored by Git; verify before pushing
   that no credentials are staged.

### 2. Import into Vercel

1. Sign in at [vercel.com](https://vercel.com) and choose **Add New → Project**.
2. Connect GitHub, select the repository, and click **Import**.
3. Confirm **Framework Preset: Next.js** and the correct root directory.
   Leave the build command and output directory at their defaults.
4. Before the first deploy, expand **Environment Variables** and add:

   ```env
   NEXT_PUBLIC_APP_MODE=live
   NEXT_PUBLIC_SITE_URL=https://YOUR-PROJECT.vercel.app
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_publishable_or_anon_key
   SUPABASE_SERVICE_ROLE_KEY=your_server_secret_key
   NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_...
   RAZORPAY_KEY_SECRET=your_razorpay_test_secret
   ADMIN_PIN=use-a-strong-private-pin
   ADMIN_SESSION_SECRET=use-a-long-random-secret
   ```

   Keep `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, and `ADMIN_SESSION_SECRET`
   server-only. Do not commit `.env.local`. Set each variable for **Production** and
   **Preview** (and Development if you want Vercel's local env workflow).
5. Click **Deploy**. Wait for the build and deployment to complete. Vercel will show
   the generated `*.vercel.app` URL.
6. Open **Project → Settings → Environment Variables** and confirm the values and
   environments. If you changed variables after deploying, go to **Deployments** and
   redeploy the latest commit so the build uses them.

### 3. Verify the deployed site

1. Open the Vercel URL on desktop and mobile.
2. Confirm the booking page says **SUPABASE LIVE** and **RAZORPAY TEST MODE**.
3. Verify the light/dark switch, service selection, calendar, and available times.
4. Make a test booking using Razorpay test card `4111 1111 1111 1111` (any future
   expiry and CVV) or test UPI `success@razorpay`.
5. Confirm the booking pass appears and the booking is visible in `/admin`.
6. Use the admin PIN to verify the dashboard; test a walk-in block and reopen it.

Do not switch to Razorpay live keys until the complete test flow succeeds. To use a
custom domain, add it under **Project → Settings → Domains**, complete Vercel's DNS
instructions, then update `NEXT_PUBLIC_SITE_URL` to the custom HTTPS URL and redeploy.

### Mobile deployment smoke test

- Open the site over cellular data, not only Wi-Fi.
- Verify the header says **SUPABASE LIVE** and **RAZORPAY TEST MODE**.
- Select a service, date, and slot; submit a test customer and confirm the five-minute hold.
- Complete Razorpay test checkout with `4111 1111 1111 1111` or `success@razorpay`.
- Confirm the booking pass appears and the booking is visible at `/admin`.
- Test `/admin` on the phone using the configured PIN, then reopen any test slot/block.

If the deploy shows `LOCAL DEMO DATABASE`, check the Vercel environment variables are
enabled for the deployment's environment and redeploy. Environment variable changes do
not retroactively update an existing deployment.
#   b m t t  
 