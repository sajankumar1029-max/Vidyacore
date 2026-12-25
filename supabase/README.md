# Supabase + Vercel Deployment Checklist

1. **Create a Supabase project** (note your project ref & region).
2. **Initialize the database schema** — either:
   - Paste [supabase/schema.sql](./schema.sql) into **Supabase → SQL Editor → Run**, **OR**
   - From your terminal run:
     ```bash
     DATABASE_URL="<pooler_6543_url>" DIRECT_URL="<pooler_5432_url>" npx prisma db push
     DATABASE_URL="<pooler_6543_url>" DIRECT_URL="<pooler_5432_url>" npx tsx prisma/seed.ts
     ```
3. **Seed demo accounts** (if you used SQL Editor, run `npx tsx prisma/seed.ts` once with `DATABASE_URL` and `DIRECT_URL` pointed at Supabase).
4. **Create a private Storage bucket** named `vidyacore-assets` in **Supabase → Storage**.
5. **Set Vercel Environment Variables** (**Settings → Environment Variables**, Production + Preview):
   - `DATABASE_URL` — Supabase **Transaction pooler** URL (`aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true`) — **do NOT use `db.<ref>.supabase.co` on Vercel** (IPv6-only on free plans)
   - `DIRECT_URL` — Supabase **Session pooler** URL (`aws-0-<region>.pooler.supabase.com:5432/postgres`)
   - `JWT_SECRET` — random 64-char secret (`openssl rand -hex 32`)
   - `APP_URL` — your Vercel deployment URL (e.g. `https://vidyacore.vercel.app`)
   - `STORAGE_DRIVER` — `supabase`
   - `NEXT_PUBLIC_SUPABASE_URL` — `https://<ref>.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY` — from **Supabase → Settings → API** (server-only, never expose publicly)
   - `SUPABASE_STORAGE_BUCKET` — `vidyacore-assets`
6. **Redeploy** in Vercel (**Deployments → ⋯ → Redeploy**).
7. **Verify live status** by opening `https://<your-app>.vercel.app/api/health` (returns JSON with `ok: true`, host type, schema status, and seeded user count — never exposes secrets).
