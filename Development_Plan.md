# Development Plan — SPECRATE AI
## AI-Driven Specification Drafting & Rate Analysis for Construction Projects

**Client:** IEV Project (Advanced Construction Management)
**Reference documents used to derive this plan:**
- `IEV Concept note.pdf` — objectives, 3-module scope, methodology
- `Specrate UI draft.pdf` — approved UI/IA reference (Login, Dashboard, Projects, Specifications, Rate Analysis, Analytics, Reference Data)
- `SSR_2022-23.pdf` — Maharashtra PWD State Schedule of Rates (sample standard; more SOR/DSR documents expected later per client)

**Current focus (per client email, discussion of 3 Aug 2026):** Module 1 — Specification Drafting, built on a correct, standards-driven reference-data foundation. Module 2 (Rate Analysis) and Module 3 (Dashboard/Analytics) proceed in parallel where they share the same reference-data spine, since Rate Analysis cannot be validated without it.

---

## 1. What the source documents actually establish

Reading the SSR line-by-line (not just skimming) changes two structural decisions from the first draft of this plan:

1. **SOR rates are not flat numbers — each item carries a `completed_rate` (material+labour+equipment, all-in) and a `labour_rate` sub-component.** e.g. Item `21.02` (Excavation, mechanical, lift 1.5m): completed ₹207, labour ₹116 → implied material+equipment ₹91. The SSR shows the outcome of a rate analysis, not the analysis itself (that lives in a separate "Analysis of Rates" annexure — `BDA1`, `BDSS`, etc. — which the client has not yet supplied). So **`SOR_Items` must store both figures**, and the engine should treat "material+equipment" as a derived remainder until/unless a real breakdown document arrives.
2. **Floor-lift and transportation are *rules*, not master-data rows** — they're formulas the engine applies, not values a user picks from a table:
   - **Floor lift** (SSR p.11 §ii): rate multiplier = `1 + 0.01 × floor_number` for floors 1–4 (Ground = 0%, 1st = +1%, 2nd = +2%, 3rd = +3%, 4th = +4%); above the 4th floor the percentage is at the Superintending Engineer's discretion — we model this as an override-capable rule, not a hard cap.
   - **Transportation/lead charges** (SSR p.11 §iii): banded by distance — 30–50 km @ 5 km steps, 50–100 km @ 10 km steps, 100–200 km @ 25 km steps — with **linear interpolation** for distances that fall between band points. This is a lookup-and-interpolate function, not a single rate.
   - **Area-category premiums** (SSR p.1, Section A): Corporation area +5%, Municipal Council +4%, Notified Tribal/Hilly/Inaccessible +10–15%, Naxalite-affected +20%, etc. — applied as a multiplier on the completed rate net of any Schedule-A issued material cost.

This means the Rate Analysis engine is **rule-based/deterministic** for everything derived from the SSR — no AI/LLM is needed to compute a rate correctly, which removes the single biggest reliability risk in the "instant rate calculation" requirement. AI is appropriately scoped to **Module 1 (specification drafting)** only, where natural-language generation is actually the point.

---

## 2. Response to the client's Module 1 review questions

**"The proposed approach for automated specification drafting"**
Recommend a **template + retrieval** approach rather than free-form generation: the engine retrieves the matching SOR item(s) (by chapter/work-item/keyword), pulls the linked IS Code and "Additional Specification" reference (SSR embeds these already, e.g. "Bd.A.1 Page No. 259"), and an LLM composes the prose (Detailed/Semi-detailed/Concise) *strictly from that retrieved data* rather than from open knowledge. This keeps every generated spec traceable to a source clause — important given the client's stated concern about disputes/claims from inconsistent specs. The Specrate UI draft's "Error generating specification" screenshot (spec `#36b2473b`) shows the current prototype calling an external LLM gateway with no fallback — that's the first robustness gap to close (see below).

**"Improvements/refinements — process, data structure, UI"**
- **Data structure:** the current prototype's Reference Data screen stores SOR rows as a single opaque JSON blob (`{"unit":"cum","rate":250}`). Once floor-lift and lead-charge rules exist, a flat blob can't express them — they need first-class tables (see schema below), and the SOR rate itself needs the completed/labour split shown above, or every downstream rate analysis is silently wrong.
- **Process:** version every generated specification (the draft UI shows `v1` tags but no diff/revision view) — engineers will edit AI output, and losing the edit trail undermines the traceability goal.
- **UI:** the draft is otherwise close to production-ready information architecture; the main gap is no visible link from a Specification back to the SOR items/IS codes it drew from — surfacing that (a "Sources" panel) directly answers the "industry-ready" ask, since it's what a QS/reviewing engineer will check first.

**"Making the module more robust and industry-ready"**
- Never let LLM failure produce a saved spec (the `36b2473b` error card in the draft is currently persisted as if it were a real spec — this needs a status field so retry/regeneration is possible without polluting history).
- Constrain generation with a JSON-schema/structured-output contract per spec type, then render — don't store raw model prose as the source of truth.
- Multi-SOR-source support from day one in the data model (client flagged "a few more documents" will follow CPWD/MORTH/etc.) — `source` needs to be a managed dimension (code, name, applicable region/authority, effective date range), not a free-text tag.

---

## 3. Architecture (confirmed)

- **Frontend:** React (Vite) + TailwindCSS + shadCN/ui — matches `Specrate UI draft.pdf` (dark theme, cyan/teal accents, left sidebar nav: Dashboard / Projects / Specifications / Rate Analysis / Analytics / Reference Data).
- **Backend:** Node.js + Express, `mssql` driver (raw parameterized T-SQL — full control needed for the rule-based rate engine; an ORM would just get in the way of the interpolation/percentage logic).
- **Database:** SQL Server `AKVP\SQLEXPRESS`, database `construction-automation` — stays the system of record. A vector database (pgvector/Qdrant/Chroma — TBD) is added *alongside* it only once semantic item matching (§8.4) is actually built; SQL Server is never migrated or replaced to get there.
- **AI:** used only inside Module 1 (spec drafting), constrained by retrieved reference data. Provider TBD (see open questions).
- **ETL for reference data:** Node/JS only — no Python, no PDF parsing pipeline. New SOR/DSR sources arrive as Excel or CSV; ingestion extends the CSV import already built into Reference Data (§8.1), not a separate service.

## 4. Database schema (revised)

**Project structure**
- `Projects` — id, name, project_type, location, area_category (drives the SSR area premium), description, created_at
- `ProjectWings` — id, project_id, wing_name
- `ProjectFloors` — id, wing_id, floor_number (0 = ground, negative = basement), floor_label, built_up_area_sqm — captures per-wing floor counts and area, which the flat "wings/floors" integer fields could not

**Reference data (masters, standards-sourced)**
- `SORSources` — id, code (e.g. `PWD-MH`), name, authority, region, effective_from, effective_to
- `SOR_Items` — id, source_id, chapter, item_no, analysis_ref, description, additional_spec_ref, unit, completed_rate, labour_rate, effective_year
- `Materials` — id, name, unit, basic_rate, excludes_gst, source_id, effective_year (seeded from SSR p.8 §iii)
- `LabourConstants` — id, category, unit_productivity, rate
- `EquipmentConstants` — id, name, hourly_rate, productivity
- `FloorLiftRules` — id, source_id, floor_number, percent_increase, is_se_discretionary (for floors > 4)
- `TransportBands` — id, source_id, material_type, from_km, to_km, rate, statement_ref (C1/C2) — engine interpolates within a band
- `AreaCategoryPremiums` — id, source_id, category_name, percent_increase

**Work product**
- `Specifications` — id, project_id, sor_item_id (nullable), type (concise|semi|detailed), status (draft|generated|error|approved), content, source_refs (JSON list of SOR/IS references used), version, generated_at
- `RateAnalyses` — id, project_id, specification_id (nullable), floor_number, area_category_id, distance_km, computed_at
- `RateAnalysisItems` — id, rate_analysis_id, sor_item_id, quantity, base_rate, floor_lift_pct, transport_charge, area_premium_pct, computed_unit_rate, computed_amount
- `BOQ_Items` — id, project_id, rate_analysis_item_id, item_code, description, unit, quantity, rate, amount

## 5. API surface (MVP)

- `GET/POST /api/projects`, `GET/PUT/DELETE /api/projects/:id`
- `GET/POST /api/projects/:id/wings`, `/api/wings/:id/floors`
- `GET /api/reference/sor?source=&chapter=&q=`
- `GET/POST /api/reference/materials`, `/labour`, `/equipment`, `/floor-lift`, `/transport-bands`, `/area-premiums`
- `POST /api/specifications/generate` — { project_id, sor_item_id | query, type }
- `GET /api/specifications/:project_id`
- `POST /api/rate-analysis/calculate` — { project_id, items:[{sor_item_id, quantity}], floor_number, area_category_id, distance_km } → deterministic breakdown per item
- `GET /api/rate-analysis/:project_id/export` — BOQ Excel export

## 6. Phase-wise plan

| Phase | Scope | Status |
|---|---|---|
| 0 | Kickoff, document review, schema/architecture decisions | **Done** |
| 1 | Repo scaffold (backend, frontend) | **Done** |
| 2 | DB schema + seed data from SSR (materials, floor-lift, transport bands, area premiums); extended with `is_active`, `created_by/updated_by` audit columns on all reference tables, `Users`, `ProjectsHistory` | **Done** |
| 3 | Backend API: Projects (incl. soft-delete via status + full history log), Wings/Floors, Reference Data CRUD, Auth (JWT, login by email or mobile), admin-only User CRUD | **Done** |
| 4 | Rate computation engine (deterministic: SOR + floor-lift + transport + area premium) | **Done** — verified against real SSR figures |
| 5 | Frontend scaffold: Vite + Tailwind + shadCN, layout/nav matching UI draft, light/dark theme, responsive collapsible sidebar | **Done** |
| 6 | Projects UI — dashboard stats + paginated/sortable/searchable grid, create/edit form (incl. wings/floors, Active/Inactive), status badges, history viewer, duplicate, detail page (wings elevation diagram, linked specs/rate analyses) | **Done** |
| 7 | Reference Data admin UI — 7 tabs, full CRUD, Active toggle, bulk select/activate/deactivate/delete, per-tab + global search, CSV import/export, source comparison view | **Done** |
| 8 | **Module 1** — Specification Drafting UI + retrieval-constrained template generation, Sources panel, markdown editor with live preview, versioning | **Done** (template-based; upgrading to LLM-backed generation is still gated on the AI provider decision below) |
| 9 | Rate Analysis UI — BOQ item entry → instant computed rate → breakdown table + stacked-bar chart | **Done** |
| 10 | BOQ export (Excel/CSV), Dashboard with real charts (status/type distribution, spec/rate-analysis totals) | **Done** — PDF export and the dedicated Analytics/risk module (Module 3) remain outstanding |
| 11 | Testing against real SSR values, multi-source SOR import, deployment | **Partial** — verified end-to-end against live data repeatedly; only one SOR source loaded so far (Compare Sources UI is built and ready for a second); no formal automated test suite; not yet deployed |
| 12 | Excel/CSV ingestion for new SOR/DSR sources — extend the existing CSV import to accept `.xlsx` via the already-installed `xlsx` library; no PDF parsing, no separate service (see §8) | Pending |
| 13 | Statutory & AOR schema enrichment — Cost Index/area-escalation generalization, GST/Labour-Cess/Seigniorage fields, Material/Labour/M&P/Contractor-Profit/Overhead breakdown (see §8) | Pending client confirmation |

## 7. Open questions for the client

1. **AI provider** for spec generation — API key to use, or should Phase 8 ship with a mocked/template-only generator until one is provided? *(still open — generation today is deterministic template-fill, which doubles as the answer to §8.3's grounding requirement in the meantime)*
2. **Additional SOR/DSR documents** — confirm which will follow (CPWD? MORTH? a rate-analysis annexure with the material/labour/equipment breakdown behind `BDA1`-style refs?) so `SORSources` is modeled correctly from the start. *(narrowed by the decision in §8.1: future documents arrive as Excel/CSV, not PDF — confirm this holds for CPWD/MORTH too)*
3. **Area category** — should this be a field the user sets per project (Corporation/Municipal/Tribal/etc.), or should it be inferred from location? SSR treats it as a manual classification. *(still open)*
4. ~~**Auth**~~ — **Resolved.** Email-or-mobile-number login with JWT sessions, admin-only user management, shipped. No SSO integration requested to date.
5. **Export priority** — **Resolved for Excel/CSV** (BOQ and every grid export both formats today). PDF export is still outstanding — confirm if/when it's needed.
6. **GST/Labour-Cess/Seigniorage rates** *(new, from §8.2)* — these are statutory, not SSR-defined. Confirm the source of truth (should they be admin-configurable reference-data rows like everything else, or hardcoded to current government-notified rates with a review date)?
7. **AOR breakdown depth** *(new, from §8.2)* — is splitting `completed_rate` into Material/Labour/M&P/Contractor-Profit/Overhead worth the modeling effort now, or does the current Material+Equipment-as-remainder split (§1) cover what Module 2 actually needs? This is materially easier to answer once the Analysis-of-Rates annexure behind the `BDA1`-style refs (question 2) is in hand.

---

## 8. Gap analysis vs. an "Enterprise Planning & Rate Automation" blueprint (2026-08-10)

A separate technical brief (community-sourced SOR aggregation, Python ETL, vector-search item matching, WBS/Gantt planning, ML resource leveling, deviation-order automation) was reviewed against what's actually built. Full item-by-item comparison lives in conversation history; this section records the decisions that came out of it.

**8.1 — ETL for new SOR/DSR sources: Node/JS only, no Python, no PDF.**
The brief assumed Python tooling (pdfplumber, camelot-py) for scraping locked PDFs. Two decisions changed the shape of this entirely:
- New source documents will arrive as **Excel or CSV**, not scanned/formatted PDF — so the hard problem (reliable table extraction from PDF layout) doesn't need solving.
- Ingestion must live **inside the existing backend**, not a separately hosted service.
Net effect: Phase 12 extends the CSV import already shipped on every Reference Data tab (`ReferenceCrudTable`'s Import CSV button, `lib/exportData.js` parser) to also accept `.xlsx`, using the `xlsx` (SheetJS) library already installed for exports. No new runtime, no new deployment unit, no Python.

**8.2 — Schema enrichment candidates (Phase 13, pending client confirmation on open questions 6–7).**
The brief's data-modeling instincts were mostly things we'd already independently arrived at (the completed/labour rate split, per-table audit columns, `SORSources` as a managed dimension). Two gaps are real and worth closing if the client confirms scope:
- **Statutory additions** — GST, Labour Cess, Seigniorage are currently invisible to the rate engine (`Materials.excludes_gst` is just a flag, nothing computes with it). Source of truth needs deciding (open question 6) before this is built.
- **AOR breakdown** — `completed_rate`/`labour_rate` doesn't distinguish Material from Machinery & Plant from Contractor Profit/Overhead. Only worth the schema change if Module 2 actually needs that granularity (open question 7) — likely blocked on the same Analysis-of-Rates annexure that's already an open ask (question 2).
- **Cost Index / regional escalation** — SSR's `area_category` premium already *is* a regional escalation mechanism, just SSR-specific and manually classified (open question 3) rather than a generic, pin-code-driven Cost Index table. Generalizing it is only worth doing if a second SOR source with a different escalation model (e.g. CPWD) actually arrives.

**8.3 — Hard-grounding pattern: already the strictest possible version.**
The brief asks for a RAG pattern that prevents an LLM from inventing item codes or outturn coefficients. Current specification generation makes **zero LLM calls** — every generated spec is template-filled from a SOR row the user explicitly selected from the database, so hallucination is structurally impossible right now, not just constrained. When an LLM is eventually introduced (open question 1), this constraint should carry forward unchanged: generation may only ever compose prose around retrieved, verified rows — never invent a code, rate, or coefficient that isn't already in `SOR_Items`/`Materials`/etc.

**8.4 — Semantic item matching (vector search): infra decided, feature not scheduled.**
If/when free-text-to-SOR-item matching is built (a real capability gap — today the user picks the SOR item explicitly), it runs against a vector database added *alongside* SQL Server (pgvector, Qdrant, or Chroma — TBD at build time), never a database migration. Not scheduled — depends on the AI provider decision (question 1) and isn't something the client has asked for yet.

## 9. Deferred roadmap (not current scope — flagged for visibility only)

These come from the same blueprint reviewed in §8 but sit outside Module 1/Module 2 and outside the original `IEV Concept note.pdf`'s three-module scope. They are **not** committed work — listed here so they're visible on the map without implying they're scheduled. Moving any of these into the Phase table above requires an explicit client decision, since it would expand scope beyond what the 3 Aug email asked for.

| Capability | What it would need to start |
|---|---|
| **BOQ → WBS/Gantt scheduling**, task durations from labour outturn norms | `LabourConstants.unit_productivity` already exists but is unconsumed — this is the module that would consume it. New data model (tasks, dependencies, timeline), new UI (Gantt view), client confirmation this is in scope (it wasn't in the original 3-module concept note). |
| **Predictive resource leveling** (weather/supply-chain/labour-seasonality ML) | An ML layer and external data feeds (weather API, market data) that don't exist yet; depends on the WBS/scheduling module existing first. |
| **Deviation order simulator** (site variance → substituted-item rate analysis + approval memo) | A contract-clause-aware rate-substitution workflow; would reuse the existing audit-trail pattern (`ProjectsHistory`) but needs its own data model and legal/contractual rules input from the client. |
| **Specification gap analysis** (LLM diff of tender doc vs. official standard) | Document ingestion + an AI provider (question 1) + the semantic matcher (§8.4) to find the "official standard" being deviated from in the first place. |
| **Live market-to-SOR variation engine** (steel/cement/bitumen index monitoring, risk alerts) | An external market-data feed integration and an alerting mechanism; no such feed is connected today. |
| **Semantic item matcher** (free-text → nearest SOR item) | Covered in §8.4 — infra approach decided, feature itself not scheduled. |
