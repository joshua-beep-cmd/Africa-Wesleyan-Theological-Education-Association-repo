# Africa Wesleyan Theological Education Association — School EMIS

A web-based Education Management Information System (EMIS) for the **Africa Wesleyan Theological Education Association** (`school-emis-web` in `package.json`). Built with React, TypeScript, Vite, Tailwind CSS v4, and Supabase, it centralizes institution directories, academic programmes and courses, leadership and faculty profiles, accreditations, sustainability programs, annual student/graduation statistics, and role-based user management.

---

## Features & Modules

Navigation uses hash routing (synced between the sticky left icon rail and horizontal pill tabs) for straightforward static hosting.

| Route | Component | Description |
| --- | --- | --- |
| *(unauthenticated)* | `src/pages/LoginPage.tsx` | Email/password sign-in backed by Supabase Auth, with light/dark theme toggle. |
| `#/overview` | `src/pages/OverviewPage.tsx` | Network-wide overview showing institutions by country, student demographics, faculty employment mix, and institution snapshot. |
| `#/directory` | `src/pages/InstitutionsPage.tsx` | Manage institutions (name, country, state/county, governing body, phone, email, P.O. Box, and logo). |
| `#/institutions/:id` | `src/pages/InstitutionDetailPage.tsx` | Per-institution view covering academic programmes, leaders, teachers, student demographics & graduations, accreditations, and sustainability programs. |
| `#/programmes` | `src/pages/ProgrammesPage.tsx` | Manage academic programmes across institutions, including course counts and revision dates. |
| `#/programmes/:id` | `src/pages/ProgrammeDetailPage.tsx` | Programme detail view managing courses and semester mappings, assigned teachers, accreditations, and `last_revised_on` dates. |
| `#/leaders` | `src/pages/LeadersPage.tsx` | Leadership directory (`Principal`, `Chancellor`, `Vice Chancellor`, `Rector`, `Academic Dean`, `Student Dean`) with portrait detail modal, private photo uploads, `PhoneInput`, and reusable person profiles. |
| `#/accreditations` | `src/pages/AccreditationsPage.tsx` | Track accreditation bodies and levels linked to institutions and programmes. |
| `#/teachers` | `src/pages/TeachersPage.tsx` | Faculty directory (`Full-Time`, `Adjunct`, `Missionary`) with `PhoneInput`, reusable person profiles, and same-institution programme assignments. |
| `#/students` | `src/pages/StudentsPage.tsx` | Annual male/female student enrollment and graduation records with PostgreSQL-computed totals and yearly network summaries. |
| `#/users` | `src/pages/UsersPage.tsx` | Admin-only user management to list accounts, change roles, create/invite staff accounts, ban/unban users, and delete accounts. |

---

## Key Architecture Details

### Shared Person Profiles
Personal details (`full_name`, `highest_qualification`, `email`, `phone`, `photo_path`) live in a single `persons` table. When adding a leader or teacher, you can choose **New Person** or **Link Existing Person**:
- Updating a person's name, contact details, or photo updates them across both **Leaders** and **Teachers**.
- Removing a leader or teacher deletes only the appointment row while keeping the underlying `persons` profile and photo.

### International Phone Handling
- Country and dial-code data plus helpers live in `src/lib/countries.ts`:
  - `CountryOption`, `COUNTRIES`, `AFRICA_COUNTRIES`, `OTHER_COUNTRIES`
  - `findCountryByName`, `getDialCodeForCountry`, `stripDialCodeForEdit`, `formatInternationalPhone`
- `src/components/PhoneInput.tsx` is used in `LeadersPage.tsx` and `TeachersPage.tsx`:
  - Defaults the dial code to the selected institution's country.
  - Supports overriding the dial code inline via `onCountryChange`.
  - Shows a live `Saves as:` preview and warns when a local number starts with `0`.
  - On edit, matches and strips existing dial codes (checking the institution's country first for shared prefixes like `+1`).
- `InstitutionsPage.tsx` and `InstitutionDetailPage.tsx` import the `src/lib/countries.ts` helpers directly for institution phone fields.

### Private Media Storage
Two private Supabase Storage buckets are configured in `src/lib/types.ts`:
- **`leader-photos`** — staff portraits (`createSignedPhotoMap`).
- **`institution-logos`** — institution logos (`createSignedLogoMap`).

Both accept **JPEG, PNG, or WebP** up to **5 MB** (`MAX_PHOTO_BYTES`) and serve images through signed URLs expiring after **3600 seconds (1 hour)**. Pages detect missing `photo_path` / `logo_path` columns (`isMissingPhotoColumnError`, `isMissingLogoColumnError`) and fall back gracefully with an alert banner if migrations haven't been applied yet.

### Light / Dark Theme
Theme variables and `.emis-*` component classes live in `src/index.css` (using Tailwind CSS v4). The selected mode is applied to `<html data-theme="...">` and persisted in `localStorage` under the key `school-emis-theme`.

### Role-Based Access Control (RBAC)
Permissions are checked in the UI and should be enforced in PostgreSQL with Supabase Row Level Security (RLS):

| Role | View | Create / Edit | Delete | Users & Roles (`/users`) |
| --- | :---: | :---: | :---: | :---: |
| **`admin`** | Yes | Yes | Yes | Yes |
| **`editor`** | Yes | Yes | No | No |
| **`viewer`** | Yes | No | No | No |

User roles are loaded from the `profiles` table (`user_id`, `role`).

---

## Supabase Backend Requirements

SQL migration files and Edge Function code are **not stored in this repository**; ensure the following exist in your Supabase project:

### Database Tables
| Table | Purpose |
| --- | --- |
| `profiles` | Maps authenticated `user_id` to app `role` (`admin`, `editor`, `viewer`). |
| `institutions` | Institution records (`institution_id`, `name`, `country`, `state`, `governing_body`, `official_phone`, `email`, `po_box`, `logo_path`). |
| `persons` | Shared profiles for leaders and teachers (`person_id`, `full_name`, `highest_qualification`, `email`, `phone`, `photo_path`). |
| `institution_leaders` | Links institutions and persons with a leadership `role`. |
| `teachers` | Links institutions and persons with an `employment_type`. |
| `programmes` | Academic programmes per institution (includes optional `last_revised_on`). |
| `courses` | Course catalog per institution (`course_id`, `institution_id`, `code`, `name`). |
| `programme_courses` | Maps courses to programmes and `semester` numbers. |
| `teacher_programmes` | Many-to-many link between teachers and programmes. |
| `accreditations` | Accreditation records (`accreditation_id`, `institution_id`, `programme_id`, `body_name`, `level`). |
| `institution_annual_stats` | Yearly male/female enrollment and graduate counts with computed `total_students` and `total_graduates`. |
| `sustainability_programs` | Sustainability program entries (`name`, `description`) displayed on `InstitutionDetailPage`. |

### RPC Functions & Edge Function (`UsersPage`)
- **RPCs:**
  - `admin_list_users` — loads user accounts and roles.
  - `admin_set_user_role` — updates a user's app role.
- **Edge Function:**
  - `manage-users` — invoked with `{ action }` supporting `create`, `invite`, `set_banned`, and `delete`.

### Storage Buckets
- `leader-photos` (private)
- `institution-logos` (private)

### SQL Migrations Referenced by In-App Alerts
If a table or column is missing, the UI displays an alert referencing these migrations:
- `003_leader_photos.sql` — adds `persons.photo_path` and leader portrait storage setup.
- `004_user_management.sql` — sets up `admin_list_users`, `admin_set_user_role`, and user management permissions.
- `004_institution_logos_courses_students.sql` — adds institution logos, `courses` / `programme_courses`, and `institution_annual_stats`.
- `005_programme_last_revised.sql` — adds programme revision tracking (`last_revised_on`).

*(Two migrations share the `004_` prefix—run them in the order required by their SQL dependencies after your base schema is created.)*

---

## Tech Stack

- **UI & Build:** React 19 (`^19.3.1`), TypeScript (`~6.0.3`), Vite 8 (`^8.4.5`)
- **Styling:** Tailwind CSS v4 (`^4.3.5` with `@tailwindcss/vite`) and CSS custom properties in `src/index.css`
- **Backend & Auth:** `@supabase/supabase-js` (`^2.121.0`) — Auth, PostgreSQL, RLS, RPCs, private Storage, Edge Functions
- **Linting:** ESLint 10 (`^10.17.0`) with `typescript-eslint`, `eslint-plugin-react-hooks`, and `eslint-plugin-react-refresh`
- **Hosting:** Static build (`dist/`) deployed to Cloudflare Workers

---

## Project Structure

```text
.
├── .gitignore                  # Ignores node_modules, dist, dist-ssr, *.local
├── eslint.config.js            # ESLint flat config (ignores dist)
├── index.html                  # App HTML entry point
├── package.json                # Package name: school-emis-web
├── package-lock.json
├── tsconfig.json               # TypeScript project references
├── tsconfig.app.json
├── tsconfig.node.json
├── vite.config.ts              # Vite + React + Tailwind v4 plugins
├── public/
│   ├── favicon.svg
│   ├── icons.svg
│   └── wesleyan-logo.jpeg      # App icon & rail logo
└── src/
    ├── main.tsx                # React root mounting App.tsx and index.css
    ├── index.css               # Tailwind import, theme variables & .emis-* styles
    ├── App.tsx                 # Auth session, role loading, layout, theme & hash routing
    ├── App.css                 # Unused Vite starter stylesheet
    ├── assets/                 # Unused Vite starter assets (hero.png, react.svg, vite.svg)
    ├── components/
    │   ├── Icons.tsx           # Inline SVG icon components
    │   ├── PhoneInput.tsx      # Shared international dial-code + phone input
    │   └── Tooltip.tsx         # Hover/focus tooltip component
    ├── lib/
    │   ├── countries.ts        # Country dial codes & phone formatting helpers
    │   ├── supabase.ts         # Supabase client initialization
    │   └── types.ts            # Shared types, labels, validation & signed URL helpers
    └── pages/
        ├── AccreditationsPage.tsx
        ├── InstitutionDetailPage.tsx
        ├── InstitutionsPage.tsx
        ├── LeadersPage.tsx
        ├── LoginPage.tsx
        ├── OverviewPage.tsx
        ├── ProgrammeDetailPage.tsx
        ├── ProgrammesPage.tsx
        ├── StudentsPage.tsx
        ├── TeachersPage.tsx
        └── UsersPage.tsx
```

---

## Getting Started

### Prerequisites
- Node.js (LTS recommended) and `npm`
- A Supabase project configured with the tables, RLS policies, private storage buckets, RPCs, and `manage-users` Edge Function listed above

### 1. Clone and install
```bash
git clone [https://github.com/joshua-beep-cmd/africa-wesleyan-theological-education-association-repo.git](https://github.com/joshua-beep-cmd/africa-wesleyan-theological-education-association-repo.git)
cd africa-wesleyan-theological-education-association-repo
npm install
```

### 2. Configure environment variables
Create a `.env.local` file in the repository root (`.gitignore` already ignores `*.local`):

```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-supabase-anon-key>
```

The client in `src/lib/supabase.ts` throws immediately at startup if either variable is missing.

> **Security:** Never commit `.env.local` or put a Supabase `service_role` key in the frontend. Any `VITE_` variable is embedded in the compiled browser bundle; keep `service_role` strictly inside server-side Edge Functions.

### 3. Run locally
```bash
npm run dev
```

---

## Scripts

Run from the repository root:

```powershell
# Start local development server
npm run dev

# Type-check project references and build production bundle into dist/
npm run build

# Run ESLint across TypeScript/TSX files
npm run lint

# Preview the production dist/ build locally
npm run preview
```

---

## Deployment (Cloudflare Workers)

With manual static uploads to a Cloudflare Worker, pushing to GitHub updates the repository only—it does **not** automatically update the live site.

1. Run `npm run build` locally so your `.env.local` values (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) are compiled into `dist/`.
2. Upload the updated `dist/` folder to your Worker in the Cloudflare dashboard.
3. Hard-refresh the live site (`Ctrl+Shift+R`) to load the latest hashed assets.

`dist/` is gitignored and does not need to be committed to GitHub.

### Optional: Automatic Deploys or CLI
- **CLI:** With Wrangler installed, deploy directly from the terminal using `wrangler deploy dist`.
- **Git-connected builds:** If you enable automatic builds in Cloudflare Workers Builds, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as **build-time** variables (not runtime variables) so Vite can inline them during `npm run build`.

---

## Git Workflow & Rollbacks

### Feature Branch & Pull Request
```powershell
git checkout -b feat/your-change-name
npm run lint
npm run build
git status
git add .
git commit -m "Describe your change"
git push -u origin feat/your-change-name
```
Open a Pull Request against `main` on GitHub. After merging, sync locally with `git checkout main` and `git pull`.

### Safe Rollback
- **Already pushed to `main`:**
  ```powershell
  git log --oneline -5
  git revert <commit-hash>
  git push origin main
  ```
  *(Add `-m 1` for merge commits: `git revert -m 1 <merge-commit-hash>`.)*
- **Committed locally, not yet pushed:**
  ```powershell
  git reset --soft HEAD~1
  ```

`git revert` rolls back repository code only—it does not undo Supabase SQL migrations or database records.

---

## Security Checklist

- Keep **Row Level Security (RLS)** enabled on all Supabase tables.
- Keep `leader-photos` and `institution-logos` buckets **private** and serve assets via signed URLs.
- Keep `.env.local` untracked and keep `service_role` keys strictly inside the `manage-users` Edge Function.
- Restrict `admin_list_users`, `admin_set_user_role`, and `manage-users` to authenticated `admin` users.
