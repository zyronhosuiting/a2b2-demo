# Technical Design — Fund Factsheet Analyzer

**Brief:** A2B2 Assessment, Option A — Document-to-Insight (full-stack, front-end-strong)
**Author:** Zyron Ho · **Status:** Design frozen for build · **Build cap:** 6 hours / ≤ 8 source files

This document is the engineering source of truth. It supersedes the earlier PM-level PRD
(`doc/PRD.md`) wherever they disagree. Where this document changes a PRD decision, the change and
its rationale are called out explicitly so a reviewer can see the reasoning.

---

## 1. What we are building

A single-page web app. A financial advisor drops a fund factsheet **PDF** onto the page. The server
extracts the text, asks Claude to return a **schema-validated** set of fund metrics, runs
**arithmetic and range checks**, and the client renders a **polished, responsive, accessible**
summary.

Three product guarantees are non-negotiable and are enforced structurally, not by copy:

1. **Never auto-act.** No AI-extracted value ever mutates a downstream system on its own. The only
   action button is disabled until the user explicitly confirms review.
2. **Verify before you act.** A persistent banner states the data is AI-extracted and must be
   checked; the action gate is wired to that confirmation.
3. **Validate before display.** Claude output is constrained to a JSON Schema *and* re-validated
   with Zod on the server before it is allowed to reach the UI.

These map directly to A2B2's platform principle that "agents analyze, they never execute — the line
is enforced at the architecture layer."

---

## 2. Goals and non-goals

**Goals**
- Reliable structured extraction from an unstructured financial PDF.
- Reliability guards: timeout, bounded retry, graceful degradation on partial/failed extraction.
- Accessible (WCAG 2.1 AA-oriented) and responsive React summary.
- One test harness (unit tests for the validation logic).
- Cost-aware model usage — see §9.

**Non-goals (explicitly out of scope for the 6-hour build)**
- Persistence / accounts / real watchlist backend (the "Add to Watchlist" action is a local,
  gated state transition only — nothing leaves the browser).
- OCR pipeline for scanned PDFs (handled by graceful degradation, see §5).
- Multi-model orchestration / confidence-based escalation — **designed** here (§9) so it can be
  discussed, but not implemented in the MVP.

---

## 3. Architecture

```
Browser (React, client components)
  │  POST /api/extract  (multipart/form-data: one PDF file)
  ▼
Next.js Route Handler  (server-only, Node.js runtime)
  ├── 1. Validate file:   MIME allowlist + magic-byte (%PDF) + size ≤ 10 MB
  ├── 2. Extract text:    unpdf (serverless-safe PDF.js build)
  ├── 3. Degrade check:   < 100 chars of text  → 422 (image/scanned PDF)
  ├── 4. Extract schema:  Anthropic SDK, structured outputs (JSON Schema), server-only key
  ├── 5. Re-validate:     Zod safeParse  →  business checks (math / ranges / required)
  └── 6. Respond:         { valid, warnings, data }  |  typed error
  ▼
React Client
  ├── UploadZone        (keyboard + drag/drop, aria-live status)
  ├── FactsheetSummary  (null-safe rendering, confidence not by colour alone)
  └── VerifyBanner      ("verify before you act" + gated action button)
```

### Why these choices

| Decision | Choice | Rationale |
|---|---|---|
| Framework | Next.js 14 App Router | Server route handlers + React in one repo; Vercel-native; standard for FinTech SaaS. |
| PDF extraction | **`unpdf`** (changed from PRD's `pdf-parse`) | See §5 — `pdf-parse` is unmaintained and crashes in serverless bundles. |
| LLM call | Anthropic SDK, **structured outputs** | Guarantees the response matches our JSON Schema; removes the fragile "return only JSON + regex-strip fences + unsafe cast" path in the PRD. |
| Runtime validation | Zod `safeParse` | TypeScript types don't exist at runtime; Zod re-validates untrusted model output as defence-in-depth, then powers business checks. |
| Model | **`claude-sonnet-4-6`** | Accurate enough for structured extraction, lower latency/cost, unlikely to exceed the serverless function budget. See §9 for the cost reasoning and the (optional) escalation path to `claude-opus-4-8`. |
| Reliability | **SDK-native** `timeout` + `maxRetries` | Replaces the PRD's `AbortController` block, which never wired the signal to the SDK and was dead code (see §6). |
| Testing | Jest + ts-jest | Deterministic unit tests over the validation logic; zero API cost; CI-friendly. |

---

## 4. Data model (`lib/schema.ts`)

All extractable fields are **nullable** so a partial extraction still validates and renders (`—`)
instead of failing the whole request — this is the graceful-degradation contract.

```typescript
import { z } from 'zod'

export const HoldingSchema = z.object({
  name: z.string(),
  weight_pct: z.number().nullable(),
})

export const SectorWeightSchema = z.object({
  sector: z.string(),
  weight_pct: z.number(),
})

export const PerformanceSchema = z.object({
  ytd: z.number().nullable(),
  one_year: z.number().nullable(),
  three_year: z.number().nullable(),
  five_year: z.number().nullable(),
  ten_year: z.number().nullable(),
})

export const FactsheetSchema = z.object({
  // fund_name is nullable (relaxed from PRD) so a bad scan degrades instead of crashing.
  fund_name: z.string().nullable(),
  ticker: z.string().nullable(),
  inception_date: z.string().nullable(),
  expense_ratio: z.number().nullable(),   // percent, e.g. 0.0945
  sec_yield: z.number().nullable(),        // percent
  num_holdings: z.number().int().nullable(),
  morningstar_rating: z.string().nullable(),
  top_holdings: z.array(HoldingSchema),
  sector_weights: z.array(SectorWeightSchema),
  performance: PerformanceSchema,
  confidence: z.object({
    overall: z.enum(['high', 'medium', 'low']),
    flagged_fields: z.array(z.string()),
  }),
})

export type FactsheetData = z.infer<typeof FactsheetSchema>

export interface ValidationResult {
  valid: boolean
  warnings: string[]
  data: FactsheetData
}
```

**Business validation** (`validateFactsheet`) — pure, deterministic, and the unit-tested core:

- **Sector weights** should sum to ~100% → warn if `|sum − 100| > 5`.
- **Expense ratio** sanity → warn if `≤ 0` or `> 5`.
- **Required-ish fields** → warn (do not throw) when `fund_name` is null or `top_holdings` is empty.

`validateFactsheet` never throws and always returns the (possibly partial) data plus the warning
list. These warnings are the same signals that would drive confidence-based model escalation in the
full product (§9) — the "sector weights don't add up" check is a *downstream validator*, a far more
reliable escalation trigger than a model's self-reported confidence.

> **JSON Schema note:** structured outputs do not support string-length or numeric-range constraints
> (`minLength`, `minimum`, …). That's fine — those live in `validateFactsheet`, not the schema. The
> schema guarantees *shape*; `validateFactsheet` enforces *plausibility*.

---

## 5. PDF extraction — why `unpdf`, not `pdf-parse` (changed from PRD)

The PRD specified `pdf-parse@1.1.1`. We are not using it. Two hard problems:

1. **It crashes in serverless bundles.** On module load `pdf-parse` runs a debug branch that reads a
   bundled test file (`./test/data/05-versions-space.pdf`), throwing `ENOENT` in Next.js / Vercel /
   Lambda builds. It also pulls `canvas` (native bindings) transitively, which serverless cannot
   compile. This is a well-known, decade-old, still-open issue.
2. **It is unmaintained.**

**`unpdf`** (UnJS) is a maintained, serverless-first redistribution of Mozilla's PDF.js: zero native
dependencies, `canvas` mocked out, TypeScript types, tested on Vercel/Cloudflare. Drop-in for our
needs.

```typescript
import { extractText, getDocumentProxy } from 'unpdf'

const pdf = await getDocumentProxy(new Uint8Array(buffer))
const { text } = await extractText(pdf, { mergePages: true })
```

**Why text extraction and not "send the PDF straight to Claude's vision":** native PDF ingestion
renders every page to an image plus text and costs roughly **2–4× the input tokens** of plain text
extraction. On a credit-billed product with rising token costs, making the most expensive modality
the default contradicts our own cost model (§9). Text-first is cheaper and keeps a clean
graceful-degradation branch:

- If extracted text `< 100 chars`, the PDF is almost certainly scanned/image-based → return **422**
  with a clear, actionable message. This is a *feature* for the brief: it demonstrates graceful
  degradation rather than hiding a failure.

> **Optional stretch (documented, not in MVP):** when the 422 branch fires, fall back to Claude's
> native PDF vision for that one request. This is exactly the "lightweight → frontier escalation"
> pattern applied at the *extraction-modality* layer, and would be the first thing to add post-MVP.

---

## 6. Reliability guards

### 6.1 Timeout + retry (fixed from PRD)

The PRD created an `AbortController` and a `setTimeout(() => controller.abort(), 30_000)` but **never
passed the signal to the Anthropic SDK** — so the timeout did nothing and the `AbortError` catch was
unreachable dead code. We use the SDK's built-in controls instead:

```typescript
const msg = await client.messages.parse(
  { /* request */ },
  { timeout: 30_000, maxRetries: 2 },  // TS timeout is milliseconds
)
```

- `maxRetries: 2` retries **only** transient failures (408/409/429/5xx + connection errors) with
  exponential backoff. It does **not** retry 4xx like a bad file — those are permanent.
- Wall-clock worst case ≈ `timeout × (retries + 1)`, which is why the function's `maxDuration` is set
  generously (§10).

### 6.2 Client retry (fixed from PRD)

The PRD's `UploadZone` retried *every* non-2xx response — including 400 (wrong file type) and 422
(scanned PDF) — which are permanent and must not be retried, and its `finally` block read a stale
`loading` closure. In this design the **server owns timeout/retry via the SDK**; the client makes a
single `fetch` and only retries on a genuine *network-layer* failure (e.g. `TypeError` from a dropped
connection), never on a structured 4xx/5xx JSON error.

### 6.3 Graceful degradation

- Schema fields are nullable (§4); a partial extraction renders `—`, never `undefined` and never a
  crash.
- Zod `safeParse` failure (malformed model output) → a typed 500 with a friendly message, never an
  unhandled exception.
- The UI has an explicit `ERROR` state with a retry button (§8 state machine).

---

## 7. Extraction call (`lib/claude.ts`, server-only)

```typescript
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { FactsheetSchema, type FactsheetData } from './schema'

// Server-only module: never imported by a 'use client' file, so the key can't reach the bundle.
const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

const SYSTEM_PROMPT =
  'You are a financial document parser. Extract structured data from fund factsheets. ' +
  'Use null for any field you cannot find with confidence. Never invent or estimate values. ' +
  'If a value is ambiguous, set it to null and add the field name to confidence.flagged_fields.'

export async function extractFactsheet(pdfText: string): Promise<FactsheetData | null> {
  // Bound the input so an adversarial or huge PDF can't blow the token budget.
  const text = pdfText.slice(0, 40_000)

  const msg = await client.messages.parse(
    {
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      thinking: { type: 'disabled' },        // extraction, not reasoning: cheaper + faster
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: `Extract fund metrics from:\n\n${text}` }],
      output_config: { format: zodOutputFormat(FactsheetSchema, 'factsheet') },
    },
    { timeout: 30_000, maxRetries: 2 },
  )

  return msg.parsed_output  // typed FactsheetData, or null if the model refused / hit max_tokens
}
```

Notes:
- **Structured outputs** guarantee the JSON matches `FactsheetSchema`; we still `safeParse` again in
  the route as defence-in-depth (untrusted output crossing a trust boundary).
- No `temperature` is set — deterministic extraction comes from the constrained schema, and omitting
  sampling params keeps the code forward-compatible if we later swap in `claude-opus-4-8` (which
  rejects `temperature`).
- Structured outputs incur a one-time schema-compilation latency on first use (24h cache after).

---

## 8. Front end

### 8.1 UI state machine

```
IDLE ──drop/select PDF──▶ LOADING
LOADING ──success──▶ RESULT
LOADING ──network fail (retry once)──▶ LOADING
LOADING ──permanent error / retries done──▶ ERROR
RESULT ──"Analyze another"──▶ IDLE
RESULT ──tick checkbox + click action──▶ RESULT (added, one-way)
ERROR ──"Try again"──▶ IDLE
```

### 8.2 Never-auto-act + verify-before-you-act (`VerifyBanner.tsx`)

- A persistent banner: "This data was extracted by AI. Review every field before acting. A2B2 never
  automatically executes trades or modifies your portfolio."
- The **only** action ("Add to Watchlist") is `disabled` until the user ticks
  *"I have reviewed and verified the extracted data."*
- After one click it shows a success state and cannot be clicked again.
- **No network call or external state change happens at any point** — the gate protects a purely
  local state transition. The boundary is structural: the button's `disabled` is bound to the
  checkbox, not to a style.

### 8.3 Accessibility (WCAG 2.1 AA-oriented) — expanded from PRD

The brief explicitly asks for an *accessible* summary; the PRD under-specified this. Requirements:

- **Upload zone is keyboard-operable**: a real `<button>` (or `role="button"` + `tabindex="0"` +
  Enter/Space handlers), visible focus ring, and a `<label>`-associated `<input type="file">`.
  Drag/drop is an enhancement, never the only path.
- **Status is announced**: loading / error / success live in an `aria-live="polite"` region so
  screen-reader users hear state changes.
- **Confidence is never colour-only** (WCAG 1.4.1): the HIGH/MEDIUM/LOW badge carries a text label
  and an icon in addition to colour; flagged fields show a ⚠ + text, not just a hue.
- **Contrast**: body text meets AA (≥ 4.5:1). We avoid low-opacity text (e.g. `text-white/50`) for
  anything that must be read; muted text uses a token that still passes.
- **Semantics**: the performance and holdings tables use real `<table>`/`<th scope>`; the summary
  uses headings in order.
- **Motion**: any transition respects `prefers-reduced-motion`.

### 8.4 Responsive

- Desktop-first, but usable to ~360px: metric rows collapse to stacked cards; wide tables become
  horizontally scrollable within a labelled region (not clipped).

### 8.5 Null-safe rendering (`FactsheetSummary.tsx`)

Every field passes through a `fmt(value, unit?)` helper that returns `—` for `null`/`undefined`.
The UI must never render the string `undefined` or throw on missing data.

---

## 9. Cost & model routing (design note)

A2B2 sells usage as credits and token costs are rising, so model selection is a product decision,
not just a technical one. The governing principle: **match model capability to task complexity;
do not default everything to the most expensive model.**

- **This app is user-facing and quality-visible**, but the task (structured extraction with a
  constrained schema) is well within `claude-sonnet-4-6`. So the MVP uses Sonnet 4.6 — good accuracy,
  lower latency/cost, comfortably inside the serverless timeout. Reaching for Opus here would be
  paying frontier prices for no visible quality gain.
- **Deterministic routing beats content classification.** In the full product, whether a job is
  background (Watch/Flag → lightweight) or user-triggered (Research/Brief → frontier) is known from
  the *code path* — that's a free, reliable routing signal. An LLM classifier is only for genuinely
  ambiguous free-text.
- **Escalation should trigger on validators, not self-reported confidence.** LLM confidence is
  poorly calibrated; schema-validation failure, two-model disagreement, or a failed downstream check
  (our sector-weights-sum test!) are far better signals. If `validateFactsheet` returns warnings or
  `confidence.overall === 'low'`, the full product would re-run that one request on
  `claude-opus-4-8` — invisible to the user except as a slightly slower, better answer. Escalation
  rate must be capped and monitored.
- **Routing is one lever; caching and batching are often bigger.** Prompt caching for the reused
  system prompt / institutional context (~90% cheaper on the cached prefix) and the Batch API for
  non-urgent background jobs (50% off) typically save more than routing alone.

This escalation hook is documented, not built, to respect the 8-file / 6-hour cap.

---

## 10. Security & deployment

**Security checklist**
- `ANTHROPIC_API_KEY` lives only in the server environment; `lib/claude.ts` is server-only (never
  imported from a `'use client'` module) and the key is never prefixed `NEXT_PUBLIC_`.
- File validation before parsing: MIME allowlist (`application/pdf`) **and** magic-byte check
  (`%PDF` header — the browser MIME type is client-controlled and untrustworthy) **and** size ≤ 10MB.
- Stateless: no DB, no file storage, no user data persisted.
- Raw PDF bytes are never echoed back to the client.
- Model output crosses the trust boundary via `safeParse`, so malformed output yields a structured
  error, never a crash.
- Input text is truncated to a bounded length before the model call (token-budget / cost guard).
- `console.error` only; no secrets or full documents in logs.

**Deployment (Vercel)**
- Route handler declares `export const runtime = 'nodejs'` (unpdf uses Node APIs; not Edge) and
  `export const maxDuration = 60`. Note the 30s SDK timeout with 2 retries can approach the function
  budget under worst-case backoff, so `maxDuration` must exceed a single attempt comfortably; this
  requires a Vercel plan whose function limit allows it.
- CI (GitHub Actions): `lint → typecheck → test`. Deployment via Vercel's Git integration (do **not**
  also run a `vercel deploy` step in Actions, or you double-deploy).

---

## 11. Testing (the one harness)

Deterministic Jest unit tests over `validateFactsheet` — no API calls, no flakiness, CI-safe:

1. A fully valid factsheet passes with zero warnings.
2. Sector weights that don't sum to ~100% produce a warning.
3. An out-of-range expense ratio produces a warning.
4. A null `fund_name` / empty holdings produce warnings **without throwing** (degradation contract).

This targets the exact logic the brief cares about ("validate structured output before display") and
is the highest-value use of the single test slot. An extraction-accuracy *eval* against a golden
factsheet is the natural next harness, but it needs live API calls (cost + flakiness) and is out of
scope for the MVP test slot.

---

## 12. File budget (≤ 8 source files)

| # | File | Responsibility |
|---|---|---|
| 1 | `app/page.tsx` | Orchestrates IDLE/LOADING/RESULT/ERROR state. |
| 2 | `app/api/extract/route.ts` | Validate → unpdf → Claude → Zod → business checks → respond. |
| 3 | `components/UploadZone.tsx` | Accessible drag/drop + click upload, aria-live status. |
| 4 | `components/FactsheetSummary.tsx` | Null-safe, responsive, accessible rendering. |
| 5 | `components/VerifyBanner.tsx` | Verify-before-act cue + gated action button. |
| 6 | `lib/schema.ts` | Zod schema, types, `validateFactsheet`. |
| 7 | `lib/claude.ts` | Anthropic client + structured-output extraction (server-only). |
| 8 | `__tests__/schema.test.ts` | Validation unit tests. |

Boilerplate that does **not** count as reviewable source (framework/config): `app/layout.tsx`,
`app/globals.css`, `tailwind.config.ts`, `next.config.ts`, `tsconfig.json`, `jest.config.ts`,
`.eslintrc.json`, `.env.example`. This split is stated so a reviewer isn't surprised by the count.

---

## 13. AI-use disclosure (to finalize in README before submission)

Claude drafted the initial component structure and the extraction prompt. Hand-verified by the
author: the schema matches real SPY-style factsheet fields; the validation arithmetic; that
`pdf-parse` was replaced with `unpdf` for serverless safety; that the timeout/retry is wired to the
SDK (the drafted `AbortController` was non-functional); that the API key never reaches the client
bundle; and the accessibility behaviours (keyboard upload, aria-live, non-colour-only confidence).

---

## 14. Deviations from the PRD (summary for reviewers)

| PRD said | This design | Why |
|---|---|---|
| `pdf-parse@1.1.1` | `unpdf` | pdf-parse crashes in serverless bundles and is unmaintained. |
| `claude-opus-4-5`, `temperature: 0` | `claude-sonnet-4-6`, no temperature | Opus 4.5 is outdated; Opus 4.7/4.8 reject `temperature` (400). Sonnet 4.6 is the right cost/quality point; structured outputs give determinism. |
| "Return only JSON" + regex-strip + `as FactsheetData` | Structured outputs + Zod `safeParse` | Guaranteed shape + runtime validation; removes an unsafe cast. |
| `AbortController` timeout | SDK `timeout` + `maxRetries` | The PRD's abort signal was never wired to the SDK — dead code. |
| Client retries all non-2xx | Server owns retry; client retries network-layer only | Never retry permanent 4xx (wrong file / scanned PDF). |
| Accessibility mentioned briefly | Dedicated §8.3 | The brief explicitly requires an accessible summary. |
```
