# Specrate AI — Construction Automation

AI-assisted specification drafting and rate-analysis system for building/office construction
projects. See [Development_Plan.md](Development_Plan.md) for the full architecture, schema,
and phased plan (grounded in `IEV Concept note.pdf`, `Specrate UI draft.pdf`, and
`SSR_2022-23.pdf`).

## Status

- Database: created and seeded on `AKVP\SQLEXPRESS` (`construction-automation`) — 15 tables,
  seed data transcribed from SSR_2022-23 (material rates, floor-lift rule, area premiums).
- Backend: Express API covering Projects (+ Wings/Floors), Reference Data, Specifications
  (template-based drafting), Rate Analysis (deterministic engine) — verified end-to-end.
- Frontend: React (Vite) + Tailwind + shadCN-style components, pages matching the UI draft
  (Login, Dashboard, Projects, Specifications, Rate Analysis, Analytics, Reference Data).

## Database

```bash
sqlcmd -S "AKVP\SQLEXPRESS" -U SA -P "SA@11" -i backend/db/create_database.sql
```

Re-running is safe — every table/seed statement is guarded with `IF NOT EXISTS`.

## Backend (Node + Express)

```bash
cd backend
npm install
cp .env.example .env   # already points at AKVP\SQLEXPRESS / construction-automation
node index.js
```

Runs on `http://localhost:4000`. Key endpoints: `/api/projects`, `/api/reference/*`,
`/api/specifications/generate`, `/api/rate-analysis/calculate` — see Development_Plan.md
section 5 for the full surface.

## Frontend (React + Vite + Tailwind + shadCN)

```bash
cd frontend
npm install
npm run dev
```

Runs on `http://localhost:5173` (or next free port) and proxies `/api` to the backend.

## Open items

See Development_Plan.md section 7 — AI provider for spec generation, additional SOR/DSR
sources, area-category UX, auth/SSO, export format priority (Excel vs PDF).
