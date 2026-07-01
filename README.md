# Fund Factsheet Analyzer

Upload a fund factsheet PDF → the server extracts the key metrics, **validates** them, and renders a
polished, responsive, accessible summary. Built for the A2B2 assessment (Option A —
Document-to-Insight).

## The problem & user story

Financial advisors receive fund factsheets (PDFs) from many fund houses, each with a different
layout. Manually pulling out the expense ratio, holdings, sector weights, and performance to compare
funds is slow and error-prone.

> **As** a financial advisor (persona: *Sarah*, who reviews 10–20 factsheets a week),
> **I want to** drop a factsheet PDF and get its key metrics extracted into a clear, validated
> summary, **so that** I can shortlist promising funds at a glance — without retyping numbers, and
> without the tool ever acting on my behalf.

**The task** (assessment Option A): ingest a financial document → extract it to a validated schema →
render a polished, responsive, accessible summary, with reliability guards, an explicit "never
auto-act" boundary, and a visible "verify before you act" cue.

## Guarantees

The product is built around three guarantees, each enforced structurally rather than by copy:

1. **Never auto-act** — enforced at *both* ends. Dropping a file only stages it; the ~15s,
   credit-costing extraction runs only on an explicit "Analyze this document" click. And the one
   downstream action ("Add to watchlist") is disabled until the user confirms review, and even then
   only flips local UI state — there is no network call.
2. **Verify before you act** — a persistent banner states the data is AI-extracted and must be
   reviewed; it is wired to the action gate.
3. **Validate before display** — Claude's output is constrained by a JSON Schema *and* re-validated
   with Zod on the server before it can reach the UI.

These map to A2B2's platform principle that *agents analyze, they never execute — the line is
enforced at the architecture layer*.

---

## Live demo / key states

- **Live app:** <https://a2b2-demo.vercel.app/>
- **Walkthrough:** ▶ [Watch the demo (Google Drive)](https://drive.google.com/file/d/12U1McknLnRcNuIJwXvO_7gxncJGf_TMJ/view)

The key states are also captured below (`doc/screenshots/`), each at desktop **and** 390 px mobile.

| State | Desktop | Mobile |
|---|---|---|
| Upload (idle) | [`idle-desktop`](doc/screenshots/idle-desktop.png) | [`idle-mobile`](doc/screenshots/idle-mobile.png) |
| Confirm before analyze (preview) | [`preview-desktop`](doc/screenshots/preview-desktop.png) | — |
| Result — HIGH confidence | [`result-high-desktop`](doc/screenshots/result-high-desktop.png) | [`result-high-mobile`](doc/screenshots/result-high-mobile.png) |
| Result — degraded / MEDIUM (real QQQ, incomplete doc) | [`result-degraded-qqq-desktop`](doc/screenshots/result-degraded-qqq-desktop.png) | [`result-degraded-qqq-mobile`](doc/screenshots/result-degraded-qqq-mobile.png) |

![Result — HIGH confidence](doc/screenshots/result-high-desktop.png)

The result view is a fintech-style dashboard: fund header (name, ticker, Morningstar rating,
inception), key-metric cards, a total-return row, a sector allocation bar chart, a collapsible
top-holdings table (top 5, expandable to 10), and a confidence badge with capped flagged-field chips.
When a document is incomplete (e.g. the older QQQ factsheet), empty sections are hidden, missing fee
& yield merge into one note, and shortfalls are attributed to the source document — see the
degraded / MEDIUM screenshots above.

---

## Run locally

```bash
cp .env.example .env.local     # then add your ANTHROPIC_API_KEY
npm install
npm run dev                    # http://localhost:3000
```

`ANTHROPIC_API_KEY` is used **only** on the server (`lib/claude.ts`) and is never exposed to the
browser bundle.

```bash
npm run lint        # eslint
npm run typecheck   # tsc --noEmit
npm test            # jest — unit tests for the validation logic
```

### Continuous integration

`.github/workflows/ci.yml` runs **lint → typecheck → test** on every push and pull request to
`main`. Production deploys are handled by Vercel's Git integration (a preview URL per PR, production
on merge to `main`); `ANTHROPIC_API_KEY` lives in the Vercel project's environment, never in the repo
or CI.

---

## How it works

```
Browser ──POST /api/extract (PDF)──▶ Next.js route handler (Node runtime, server-only)
                                       ├─ validate file: MIME + %PDF magic bytes + ≤ 10 MB
                                       ├─ extract text: unpdf (serverless-safe PDF.js)
                                       ├─ < 100 chars ? → 422 (scanned / image PDF)
                                       ├─ extract schema: Claude structured outputs (server-only key)
                                       ├─ re-validate: Zod safeParse → arithmetic / range checks
                                       └─ respond: { valid, warnings, data }
                                     ◀── React renders the validated summary
```

- **PDF extraction uses [`unpdf`](https://github.com/unjs/unpdf)**, not `pdf-parse` — the latter is
  unmaintained and crashes in serverless bundles (reads a bundled test file at import, pulls native
  `canvas`). Text-first keeps token cost low; scanned/image PDFs degrade gracefully to a clear 422.
- **Extraction is constrained by a JSON Schema** (Claude structured outputs) and then re-validated
  with Zod — no fragile "return only JSON + regex-strip + unsafe cast".
- **Model:** `claude-sonnet-4-6` — the right cost/quality point for structured extraction; the design
  documents an optional escalation to `claude-opus-4-8` on low confidence.

Full engineering rationale (and every deviation from the PM PRD, with reasons) is in
[`TECHNICAL_DESIGN.md`](TECHNICAL_DESIGN.md).

### Reliability guards

- **Timeout + retry** via the Anthropic SDK (`{ timeout: 30_000, maxRetries: 2 }`) — retries only
  transient errors (408/409/429/5xx/network), never permanent 4xx like a bad file.
- **Graceful degradation** — every schema field is nullable; missing values render `—`, never
  `undefined`, and `validateFactsheet` warns instead of throwing.
- **Data checks** — sector weights that don't sum to ~100 %, or an out-of-range expense ratio,
  surface as visible warnings.
- **Observability** — every request is traced end to end with a correlation id
  (`request_received → file_received → pdf_parsed → claude_request → claude_response →
  request_completed`, plus per-branch rejections/errors) via a structured JSON logger. It logs
  **metadata only** — sizes, timing, model, token counts, status — never PDF content, extracted
  values, or secrets, so the service stays stateless and leak-free.

### Accessibility

Keyboard-operable upload (Enter/Space), `aria-live` status announcements, confidence conveyed by
text + icon (not colour alone, WCAG 1.4.1), AA contrast, semantic tables, `aria-expanded` on the
holdings toggle, and `prefers-reduced-motion` support.

---

## Test / eval harness

`__tests__/schema.test.ts` (Jest) covers the validation core — the logic the brief cares about
("validate structured output before display"):

- a fully valid factsheet passes with zero warnings;
- sector weights that don't sum to ~100 % raise a warning;
- an out-of-range expense ratio raises a warning;
- a null `fund_name` / empty holdings warn **without throwing** (the degradation contract).

These are deterministic and API-free, so they run in CI at zero cost. An extraction-accuracy eval
against a golden factsheet is the natural next harness but needs live API calls.

---

## Who this is for (and how it would change for a first-time investor)

This UI is **advisor-facing** by design — the PRD persona is a financial advisor who already knows
what an expense ratio is and wants density, confidence signals, and flagged fields to cross-check an
extraction quickly. That maps to A2B2's **Decoder** (advisor/RIA) surface.

A first-time investor is a **different product**, not a skin of this one — A2B2's **Arcus** surface.
The design philosophy would flip from *data display* to *guided interpretation*: plain language,
progressive disclosure (one or two numbers first), benchmark context, and term explanations. Two
signals that these are genuinely different products:

- **The confidence badge is ambiguous across segments.** An advisor reads "MEDIUM CONFIDENCE" as
  *AI extraction confidence* (the whole point of verify-before-act); a first-timer would misread it
  as *fund quality*. One component cannot serve both.
- **Guided interpretation edges toward advice.** Benchmarks ("vs S&P 500") and "you invested
  $10,000, today worth…" move from presenting facts toward implied advice — a compliance boundary
  given A2B2's no-advice / no-conflict principle, and a reason retail interpretation must be its own
  regulated surface. It also costs more per session (explanations + benchmark data + generation),
  which matters for a credit-billed product.

Keeping this build cleanly advisor-facing is deliberate; it is not a limitation of the UI.

---

## AI-use disclosure

This project was built with **Claude (Claude Code)** pair-programming with the author (Zyron Ho).
Claude drafted the code, the design document, and this README; the author directed every
architectural decision and reviewed each milestone before the next began. Specifically, the author
chose the persona and product framing, selected the model / PDF library / structured-output
approach, and hand-verified behaviour by driving the running app on **real factsheets** (SPY, QQQ,
IYF) — catching and correcting real issues along the way (serif numerals on metrics, cramped mobile
performance columns, the collapsible-holdings pattern, human-readable flagged-field labels, and the
incomplete-document handling proven on the older QQQ sheet). The author also hand-verified the
security- and reliability-relevant claims: that the API key never reaches the client bundle, that
timeout/retry is actually wired (SDK-side, plus a client abort/retry — the first draft's
`AbortController` was non-functional), that logging records metadata only, and that `pdf-parse` was
replaced with `unpdf` for serverless safety.

---

## What's in this repo

Docs & assets (part of the submission, not source):

- [`README.md`](README.md) — this file.
- [`TECHNICAL_DESIGN.md`](TECHNICAL_DESIGN.md) — full engineering design and every deviation from the PRD, with reasons.
- [`doc/PRD.md`](doc/PRD.md) — the product requirements this build implements.
- [`doc/screenshots/`](doc/screenshots) — key-state captures (idle, preview, HIGH, degraded/MEDIUM) at desktop **and** 390 px mobile.
- `doc/*.pdf` — sample factsheets used to test real extraction (SPY, QQQ, IYF).
- **Demo walkthrough** — screen recording on [Google Drive](https://drive.google.com/file/d/12U1McknLnRcNuIJwXvO_7gxncJGf_TMJ/view) (also linked at the top).

Source — **Next.js 14 (App Router) · TypeScript (strict) · Tailwind CSS · Zod · unpdf · Anthropic SDK · Jest**:

```
app/
  layout.tsx                 root layout + header (logo, brand tokens)
  page.tsx                   [1] IDLE → PREVIEW → LOADING → RESULT / ERROR + client timeout/retry
  api/extract/route.ts       [2] validate → unpdf → Claude → Zod → checks, per-step logging
components/
  UploadZone.tsx             [3] accessible upload + confirm-before-analyze
  FactsheetSummary.tsx       [4] the dashboard result view (handles incomplete documents)
  VerifyBanner.tsx           [5] verify-before-act + gated action
lib/
  schema.ts                  [6] Zod schema, types, validateFactsheet
  claude.ts                  [7] Anthropic client + structured extraction (server-only)
  log.ts                     [8] structured request logger (metadata only)
__tests__/schema.test.ts     test harness — validation unit tests
.github/workflows/ci.yml     CI: lint → typecheck → test
```

The eight numbered files are the reviewable source. The brief lists the test harness separately, so
`schema.test.ts` is that harness rather than one of the eight. Framework/config files (`layout.tsx`,
`globals.css`, `*.config.*`, `.eslintrc.json`, `.env.example`, the CI workflow) are boilerplate.
