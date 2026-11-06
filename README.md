# Daily Bread

A responsive bakery counter app built with React and Vite. With Supabase configured, sales, inventory, and day records are shared between signed-in devices in a hosted PostgreSQL database. Without Supabase configuration it runs in local IndexedDB mode, which is device-specific.

## Run locally

1. Install Node.js 20 or newer.
2. In this folder, run `npm install`.
3. Run `npm run dev`, then open the local URL shown in the terminal.
4. Export daily PDF reports regularly and keep them somewhere safe; clearing browser storage removes this device's database.

Staff open/close the shop day, manage daily stock, and record or correct sales. Admins land on a live, read-only daily dashboard, can review date-based reports and stock, and can manage menu names, categories, and prices; they cannot record sales, edit reports, close the day, or change stock. Sale/stock writes run through database functions with role checks; staff receive saved in-app notifications for menu changes. Keep regular PDF backups. Without Supabase configuration, the app uses IndexedDB on that device only. Existing IndexedDB sales are not automatically copied to Supabase.

## Set up shared Supabase storage

1. Create a Supabase project. In **Project Settings → API**, copy the Project URL and the public **publishable/anon** key. Never put a `service_role` key in this frontend.
2. In the Supabase **SQL Editor**, run [`20261106000000_daily_bread_shared.sql`](./supabase/migrations/20261106000000_daily_bread_shared.sql). This creates the tables, role-checked functions, row-level security policies, and starter menu. The shared app requires this schema.
3. In **Authentication → Users**, create these users. Use the specified email aliases (confirmation can be disabled for these non-mailbox aliases):

   | App username | Supabase email | Role |
   | --- | --- | --- |
   | `@staff1m` | `staff1m@dailybread.local` | `staff` |
   | `@staff2a` | `staff2a@dailybread.local` | `staff` |
   | `@admindb` | `admindb@dailybread.local` | `admin` |

   Assign the requested passwords in the Supabase user creation form. Then, in SQL Editor, run:

   ```sql
   insert into public.profiles (id, username, role)
   select id, '@staff1m', 'staff' from auth.users where email = 'staff1m@dailybread.local'
   on conflict (id) do update set username = excluded.username, role = excluded.role;

   insert into public.profiles (id, username, role)
   select id, '@staff2a', 'staff' from auth.users where email = 'staff2a@dailybread.local'
   on conflict (id) do update set username = excluded.username, role = excluded.role;

   insert into public.profiles (id, username, role)
   select id, '@admindb', 'admin' from auth.users where email = 'admindb@dailybread.local'
   on conflict (id) do update set username = excluded.username, role = excluded.role;
   ```

4. For local development, create `.env.local` from [`.env.example`](./.env.example), fill in the Project URL and public key, and restart `npm run dev`. The app uses shared storage only when both values are present; otherwise it explicitly indicates local device mode.
5. To deploy on GitHub Pages, add repository **Settings → Secrets and variables → Actions → Variables** named `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then deploy again. These values are public browser configuration; database security comes from Supabase Auth and RLS.
6. To inspect sales as the project owner, open Supabase **Table Editor → `transactions`** and **`transaction_items`**. The admin screen also polls and displays today’s sales and stock every three seconds. Historical reports in the app can be filtered by date.

Existing local IndexedDB records remain on the device where they were entered and are not auto-migrated. Export local reports before switching if you need to retain those records.

## Build and GitHub Pages

Run `npm run build`; the production site is written to `dist/`. Vite uses relative asset paths with hash-based routing, so this build can be hosted from a GitHub Pages project subpath. The included GitHub Actions workflow builds and deploys `dist/` whenever you push to `main`. In the repository's **Settings → Pages**, set **Build and deployment → Source** to **GitHub Actions**; serving the repository root instead will show the unbuilt source and the app will not load.

## Folders

```text
daily-bread/
├── index.html
├── public/
│   └── logo.svg
├── src/
│   ├── components/
│   │   ├── Layout.jsx
│   │   └── ProtectedRoute.jsx
│   ├── hooks/
│   │   └── useAuth.jsx
│   ├── pages/
│   │   ├── DayPage.jsx
│   │   ├── InventoryPage.jsx
│   │   ├── LoginPage.jsx
│   │   ├── ReportPage.jsx
│   │   └── SalePage.jsx
│   ├── services/
│   │   └── localDb.js
│   ├── utils/
│   │   └── format.js
│   ├── App.jsx
│   ├── main.jsx
│   └── styles.css
├── tailwind.config.js
├── postcss.config.js
└── vite.config.js
```

## Included

- Regular, promotional, and receivable transactions
- B1T1 and percentage discounts, cash/GCash split, and change calculation
- Tracked daily stock, stock validation, and sale correction/deletion with stock adjustments and an audit record
- Day-opening checklist for starting cash and opening bread counts, plus end-of-day cash reconciliation and live leftover counts
- Daily summaries and PDF export
- Live read-only admin overview and historical reports; staff can record, correct, and delete saved sales
- Promotional and receivable transactions have ₱0.00 due while retaining their item value in reports
