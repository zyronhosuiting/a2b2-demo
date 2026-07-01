# Product Requirements Document
## A2B2 Assessment — Part 4: Fund Factsheet Analyzer

**Version:** 1.0  
**Author:** Zyron Ho  
**Date:** 2026-07-01  
**Assessment:** A2B2.ai Product Engineer — Real-Work Assignment (Option A: Document-to-Insight)

---

## 1. Problem Statement

Financial advisors and portfolio managers receive fund factsheets (PDFs) from asset managers. Manually extracting key metrics — expense ratio, holdings, sector weights, performance — is time-consuming and error-prone. A2B2 needs a production-quality demo showing how LLMs can reliably extract structured data from unstructured financial documents, with human-in-the-loop verification before any downstream action.

---

## 2. User Stories

### Primary Persona: Financial Advisor (Sarah)
Sarah receives 10–20 fund factsheets per week from different fund houses. Each has a different layout and format. She needs to compare funds quickly and add promising ones to a client watchlist.

---

### US-001 — Upload Factsheet
**As a** financial advisor  
**I want to** drag and drop a fund factsheet PDF onto the page  
**So that** I don't have to manually type out fund metrics

**Acceptance Criteria:**
- [ ] Accepts .pdf files only, max 10MB
- [ ] Drag-and-drop zone is clearly visible and responds visually on hover
- [ ] Click-to-browse also works
- [ ] Shows loading state with spinner during processing
- [ ] Rejects non-PDF files with a clear error message

---

### US-002 — View Extracted Data
**As a** financial advisor  
**I want to** see structured fund metrics displayed clearly after upload  
**So that** I can review the data at a glance

**Acceptance Criteria:**
- [ ] Shows: fund name, ticker, inception date, expense ratio, SEC yield, # holdings
- [ ] Shows: top 10 holdings with weight %
- [ ] Shows: sector allocation breakdown
- [ ] Shows: performance (YTD, 1Y, 3Y, 5Y, 10Y) — display `—` if unavailable
- [ ] Shows: Morningstar rating if present
- [ ] Null / missing fields show `—` (never crash or show "undefined")

---

### US-003 — Trust the Data (Confidence Score)
**As a** financial advisor  
**I want to** see a confidence indicator on each extraction  
**So that** I know which fields to manually cross-check

**Acceptance Criteria:**
- [ ] Overall confidence badge: HIGH (green) / MEDIUM (yellow) / LOW (red)
- [ ] Per-field confidence: any field in `flagged_fields` shows a ⚠ badge
- [ ] Validation warnings listed below summary (e.g. "Sector weights sum to 98.5%, expected 100%")
- [ ] Math check: sector weights sum validation shown to user

---

### US-004 — Verify Before Acting
**As a** compliance officer  
**I want to** be required to explicitly check a box before any action is taken  
**So that** AI-extracted data cannot automatically modify our systems

**Acceptance Criteria:**
- [ ] "Add to Watchlist" button is disabled by default
- [ ] User must tick "I have reviewed and verified the extracted data" checkbox first
- [ ] Button activates only after checkbox is ticked
- [ ] Button shows success state after clicked, cannot be clicked again
- [ ] No automatic network calls or state changes happen without user confirmation

---

### US-005 — Handle Errors Gracefully
**As a** user  
**I want to** see a clear, actionable error message if something goes wrong  
**So that** I know what to do next

**Acceptance Criteria:**
- [ ] Timeout (>30s): "This is taking too long. Please try again."
- [ ] Scanned/image PDF: "Could not extract text. This PDF may be image-based."
- [ ] Claude API error: "Analysis failed. Please try again."
- [ ] Retry: auto-retries up to 2x before showing error to user
- [ ] Error state shows retry button

---

### US-006 — Upload Another File
**As a** user  
**I want to** reset and upload a different factsheet  
**So that** I can analyze multiple funds in one session

**Acceptance Criteria:**
- [ ] "Analyze another fund" button appears after result is shown
- [ ] Clicking it resets all state back to upload zone
- [ ] No page refresh required

---

## 3. Functional Requirements

| ID | Requirement | Priority |
|---|---|---|
| F-01 | PDF text extraction server-side using pdf-parse | P0 |
| F-02 | Claude API call server-side only (key never exposed to client) | P0 |
| F-03 | Structured JSON schema extraction with null fallbacks | P0 |
| F-04 | Zod schema validation at runtime | P0 |
| F-05 | Math validation: sector weights sum check | P0 |
| F-06 | Confidence scoring returned from Claude | P0 |
| F-07 | "Verify before you act" checkbox gate | P0 |
| F-08 | Auto-retry up to 2x on network/API failure | P1 |
| F-09 | 30-second server-side timeout | P1 |
| F-10 | Graceful degradation: partial data shown if some fields fail | P1 |
| F-11 | Reset/upload another flow | P1 |
| F-12 | Responsive layout (desktop-first, usable on tablet) | P2 |

---

## 4. Non-Functional Requirements

| Category | Requirement |
|---|---|
| Security | ANTHROPIC_API_KEY only in server environment variables, never bundled to client |
| Security | API route validates file type and size before parsing |
| Security | No user data stored — stateless request/response |
| Performance | PDF extraction + Claude response < 30 seconds P95 |
| Reliability | Auto-retry (max 2) with exponential backoff on transient errors |
| Reliability | Graceful degradation: null fields never crash UI |
| Code Quality | TypeScript strict mode, no `any` |
| Code Quality | ESLint passing with no errors |
| Code Quality | Unit tests for all validation logic |
| Deployment | CI/CD: GitHub Actions → Vercel (lint + typecheck + test → deploy) |

---

## 5. Technical Architecture

### Why these choices (include this reasoning in interview)

| Decision | Choice | Rationale |
|---|---|---|
| Framework | Next.js 14 App Router | Server Components + API Routes in one repo, Vercel-native, industry standard for FinTech SaaS |
| Styling | Tailwind CSS | Utility-first, no CSS file sprawl, easy to enforce A2B2 brand tokens |
| PDF parsing | pdf-parse | Lightweight, server-only, handles text-based PDFs without OCR overhead |
| Schema validation | Zod | Runtime validation (TypeScript types don't exist at runtime), generates type-safe output |
| LLM | Claude claude-opus-4-5 | Best JSON extraction accuracy; claude-haiku-4-5 as fallback if latency is critical |
| Testing | Jest + ts-jest | Standard, integrates with TypeScript without extra config |
| CI/CD | GitHub Actions + Vercel | Actions runs quality gates; Vercel preview URLs per PR, production on main merge |

### Architecture Diagram

```
Browser
  │
  │  POST /api/extract (multipart/form-data)
  ▼
Next.js API Route (server)
  ├── Validate file (type, size)
  ├── pdf-parse → extract raw text
  ├── Build prompt with text
  ├── Call Anthropic SDK (claude-opus-4-5)
  ├── Parse Claude JSON response
  ├── Zod validation + math checks
  └── Return { data, warnings, valid }
  │
  ▼
React Client
  ├── UploadZone component
  ├── FactsheetSummary component
  └── VerifyBanner component (gated action)
```

---

## 6. Tech Stack (exact versions)

```json
{
  "next": "14.x",
  "typescript": "5.x",
  "tailwindcss": "3.x",
  "pdf-parse": "1.1.1",
  "@anthropic-ai/sdk": "latest",
  "zod": "3.x",
  "jest": "29.x",
  "ts-jest": "29.x",
  "@types/pdf-parse": "1.1.x"
}
```

---

## 7. Folder Structure

```
/
├── .github/
│   └── workflows/
│       └── ci.yml                  # GitHub Actions: lint → typecheck → test → deploy
├── doc/
│   └── PRD.md                      # This document
├── app/
│   ├── layout.tsx                  # Root layout, sets global bg + font
│   ├── globals.css                 # Tailwind directives + CSS custom properties
│   ├── page.tsx                    # [1] Main page — orchestrates upload + result state
│   └── api/
│       └── extract/
│           └── route.ts            # [2] POST handler — PDF → Claude → validated JSON
├── components/
│   ├── UploadZone.tsx              # [3] Drag & drop / click to upload
│   ├── FactsheetSummary.tsx        # [4] Renders all extracted fund data
│   └── VerifyBanner.tsx            # [5] "Verify before you act" + action button
├── lib/
│   ├── schema.ts                   # [6] Zod schemas + TypeScript types + validation logic
│   └── claude.ts                   # [7] Anthropic SDK client + extraction prompt (server-only)
├── __tests__/
│   └── schema.test.ts              # [8] Unit tests for validation logic
├── .env.example                    # ANTHROPIC_API_KEY=
├── .env.local                      # (gitignored) actual keys
├── .eslintrc.json
├── jest.config.ts
├── next.config.ts
├── tailwind.config.ts
├── tsconfig.json
└── README.md
```

---

## 8. Zod Schema (`lib/schema.ts`)

```typescript
import { z } from 'zod'

export const HoldingSchema = z.object({
  name: z.string(),
  weight_pct: z.number().nullable()
})

export const SectorWeightSchema = z.object({
  sector: z.string(),
  weight_pct: z.number()
})

export const PerformanceSchema = z.object({
  ytd: z.number().nullable(),
  one_year: z.number().nullable(),
  three_year: z.number().nullable(),
  five_year: z.number().nullable(),
  ten_year: z.number().nullable()
})

export const FactsheetSchema = z.object({
  fund_name: z.string(),
  ticker: z.string().nullable(),
  inception_date: z.string().nullable(),
  expense_ratio: z.number().nullable(),
  sec_yield: z.number().nullable(),
  num_holdings: z.number().int().nullable(),
  morningstar_rating: z.string().nullable(),
  top_holdings: z.array(HoldingSchema),
  sector_weights: z.array(SectorWeightSchema),
  performance: PerformanceSchema,
  confidence: z.object({
    overall: z.enum(['high', 'medium', 'low']),
    flagged_fields: z.array(z.string())
  })
})

export type FactsheetData = z.infer<typeof FactsheetSchema>

export interface ValidationResult {
  valid: boolean
  warnings: string[]
  data: FactsheetData
}

export function validateFactsheet(data: FactsheetData): ValidationResult {
  const warnings: string[] = []

  // Math check: sector weights should sum to ~100%
  if (data.sector_weights.length > 0) {
    const sum = data.sector_weights.reduce((acc, s) => acc + s.weight_pct, 0)
    if (Math.abs(sum - 100) > 5) {
      warnings.push(`Sector weights sum to ${sum.toFixed(1)}% — expected ~100%`)
    }
  }

  // Sanity: expense ratio
  if (data.expense_ratio !== null && (data.expense_ratio <= 0 || data.expense_ratio > 5)) {
    warnings.push(`Expense ratio ${data.expense_ratio}% looks unusual (expected 0–5%)`)
  }

  // Required fields
  if (!data.fund_name) warnings.push('Fund name could not be extracted')
  if (data.top_holdings.length === 0) warnings.push('No holdings data found')

  return { valid: warnings.length === 0, warnings, data }
}
```

---

## 9. API Route Spec

### `POST /api/extract`

**Request:** `multipart/form-data`
| Field | Type | Required |
|---|---|---|
| file | File (.pdf) | Yes |

**Validation:**
- `file.type` must be `application/pdf`
- `file.size` must be ≤ 10MB
- Extracted text must be ≥ 100 chars (reject scanned/image PDFs)

**Success Response `200`:**
```json
{
  "valid": true,
  "warnings": [],
  "data": {
    "fund_name": "SPDR S&P 500 ETF Trust",
    "ticker": "SPY",
    "inception_date": "1993-01-22",
    "expense_ratio": 0.0945,
    "sec_yield": 1.1,
    "num_holdings": 503,
    "morningstar_rating": "★★★★",
    "top_holdings": [
      { "name": "NVIDIA Corp", "weight_pct": 6.5 }
    ],
    "sector_weights": [
      { "sector": "Information Technology", "weight_pct": 31.5 }
    ],
    "performance": {
      "ytd": -4.3,
      "one_year": 8.3,
      "three_year": 9.1,
      "five_year": 14.3,
      "ten_year": 12.5
    },
    "confidence": {
      "overall": "high",
      "flagged_fields": []
    }
  }
}
```

**Error Responses:**
| Status | Condition | Body |
|---|---|---|
| 400 | No file / wrong type | `{ "error": "Only PDF files accepted" }` |
| 413 | File > 10MB | `{ "error": "File too large (max 10MB)" }` |
| 422 | Scanned/image PDF | `{ "error": "Could not extract text. This PDF may be image-based." }` |
| 504 | Timeout > 30s | `{ "error": "Request timed out. Please try again." }` |
| 500 | Claude API failure | `{ "error": "Failed to process document" }` |

---

## 10. UI State Machine

```
IDLE
  → [user drops PDF] → LOADING
  
LOADING
  → [success] → RESULT
  → [retry 1] → LOADING (auto)
  → [retry 2] → LOADING (auto)
  → [all retries exhausted] → ERROR

RESULT
  → [user clicks "Analyze another"] → IDLE
  → [user ticks checkbox + clicks "Add to Watchlist"] → RESULT (added state)

ERROR
  → [user clicks "Try again"] → IDLE
```

---

## 11. Claude Prompt Design

**System prompt:**
```
You are a financial document parser. Extract structured data from fund factsheets.
Return ONLY valid JSON. Use null for any field you cannot find with confidence.
Never invent or estimate values. If a value is ambiguous, set it to null and add 
the field name to confidence.flagged_fields.
```

**User prompt:** See `lib/claude.ts` — injects full extracted PDF text and the target JSON schema structure.

**Model:** `claude-opus-4-5` (accuracy-first for financial data)  
**Max tokens:** 2048  
**Temperature:** 0 (deterministic extraction, not creative generation)

---

## 12. CI/CD Pipeline (`.github/workflows/ci.yml`)

```yaml
name: CI/CD

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  quality:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
      - run: npm ci
      - run: npm run lint           # ESLint
      - run: npm run typecheck      # tsc --noEmit
      - run: npm test               # Jest

  deploy:
    needs: quality
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    steps:
      - uses: actions/checkout@v4
      - uses: amondnet/vercel-action@v25
        with:
          vercel-token: ${{ secrets.VERCEL_TOKEN }}
          vercel-org-id: ${{ secrets.VERCEL_ORG_ID }}
          vercel-project-id: ${{ secrets.VERCEL_PROJECT_ID }}
          vercel-args: '--prod'
```

**GitHub Secrets required:**
- `VERCEL_TOKEN` — from Vercel dashboard → Settings → Tokens
- `VERCEL_ORG_ID` — from `.vercel/project.json` after `vercel link`
- `VERCEL_PROJECT_ID` — same file
- `ANTHROPIC_API_KEY` — set in Vercel Environment Variables (not GitHub)

---

## 13. `package.json` Scripts

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "eslint . --ext .ts,.tsx",
    "typecheck": "tsc --noEmit",
    "test": "jest"
  }
}
```

---

## 14. Environment Variables

**`.env.example`**
```
ANTHROPIC_API_KEY=your_key_here
```

**Rules:**
- Only used in `lib/claude.ts` which is server-only (no `'use client'` directive)
- Next.js will error if a server-only module is imported from a client component
- Never prefix with `NEXT_PUBLIC_` (would expose to browser bundle)

---

## 15. A2B2 Brand Tokens (`tailwind.config.ts`)

```typescript
import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          bg:      '#0b1018',   // dark background
          accent:  '#e8b450',   // yellow highlight
          text:    '#f0f0f0',   // white text
          surface: '#131c27',   // card background
          border:  '#1e2d3d',   // subtle borders
        }
      }
    }
  }
}

export default config
```

---

## 16. Security Checklist

- [ ] API key in server environment only (never `NEXT_PUBLIC_`)
- [ ] File type whitelist: `application/pdf` only
- [ ] File size limit: 10MB max (prevents memory exhaustion)
- [ ] No user data persisted (stateless — no DB, no file storage)
- [ ] No raw PDF sent to client response
- [ ] Zod parsing with `.safeParse()` — invalid Claude output returns structured error, not a crash
- [ ] `console.error` only (no sensitive data in logs)

---

## 17. Assessment Submission Requirements

| Requirement | Implementation |
|---|---|
| Working live URL | Vercel production deploy |
| Source code | GitHub public repo |
| AI use disclosure | README.md — "AI Disclosure" section |
| Document-to-insight pipeline | PDF → Claude → validated JSON → UI |
| "Never auto-act" | Button disabled until checkbox ticked |
| "Verify before you act" | Banner with explicit checkbox gate |
| Reliability guards | 30s timeout, 2x retry, graceful null handling |
| Test harness | `__tests__/schema.test.ts` (4 test cases) |
| CI/CD | GitHub Actions: lint → typecheck → test → Vercel deploy |


