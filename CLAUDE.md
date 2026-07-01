# CLAUDE.md — Project Guidance

Guidance for any AI/engineer working in this repo. Read `TECHNICAL_DESIGN.md` for the full design;
this file is the fast, load-bearing summary of what must stay true.

## What this is

A2B2 assessment, Option A (Document-to-Insight). Single-page app: upload a fund factsheet PDF →
server extracts text → Claude returns schema-validated fund metrics → polished, responsive,
accessible React summary. Hard constraints: **≤ 8 source files, ≤ 6-hour build.**

## Non-negotiable invariants (do not regress these)

1. **Never auto-act — at both ends.** (a) Dropping a file only *stages* it (PREVIEW state in
   `UploadZone`); the ~15s, credit-costing extraction runs only on an explicit "Analyze this
   document" click — never on an accidental drag. (b) The single downstream action ("Add to
   Watchlist") stays `disabled` until the user ticks the verify checkbox, and even then only flips
   local UI state — no network call, ever. Both gates are structural, not cosmetic.
2. **Verify before you act.** A persistent banner states the data is AI-extracted and must be
   reviewed; it is wired to the action gate.
3. **Validate before display.** Claude output is constrained by JSON Schema (structured outputs)
   **and** re-validated with Zod `safeParse` on the server before it can reach the UI.
4. **Server-only secret.** `ANTHROPIC_API_KEY` is used only in `lib/claude.ts` (server-only). Never
   import that module from a `'use client'` file; never prefix the key `NEXT_PUBLIC_`.
5. **Graceful degradation.** Every schema field is nullable; the UI renders `—` for missing values
   and never renders `undefined` or throws. `validateFactsheet` warns, never throws.

## Key decisions (and the traps they avoid)

- **PDF: use `unpdf`, never `pdf-parse`.** `pdf-parse` is unmaintained and crashes in serverless
  bundles (reads a bundled test file at import → `ENOENT`; pulls native `canvas`).
- **Text extraction first, not native-PDF vision.** Vision costs ~2–4× the tokens; we sell credits,
  so text-first is the cost-correct default. If extracted text `< 100 chars` → return **422**
  (scanned/image PDF) as graceful degradation.
- **Model: `claude-sonnet-4-6`.** Right cost/quality point for constrained extraction. Do **not** set
  `temperature` (determinism comes from structured outputs; and Opus 4.7/4.8 reject `temperature`
  with a 400, so omitting it keeps the model swappable).
- **Structured outputs, not "return only JSON + regex-strip".** Use `messages.parse` +
  `zodOutputFormat`, then `safeParse` again as defence-in-depth. Never `JSON.parse(x) as FactsheetData`.
- **Timeout/retry: SDK-native.** Pass `{ timeout: 30_000, maxRetries: 2 }` to the SDK call. Do NOT
  hand-roll an `AbortController` (the PRD's version never wired the signal — dead code). `maxRetries`
  retries only transient 408/409/429/5xx + network; never retries permanent 4xx.
- **Client retries network-layer only.** The server owns timeout/retry. The client makes one fetch
  and only retries a genuine dropped-connection `TypeError` — never a 4xx/5xx JSON error (a wrong
  file or scanned PDF must not be retried).
- **Accessibility is a requirement, not a nice-to-have.** Keyboard-operable upload, `aria-live`
  status, confidence conveyed by text+icon (not colour alone, WCAG 1.4.1), AA contrast, real tables.

## Runtime / deployment

- Route handler: `export const runtime = 'nodejs'` (unpdf needs Node, not Edge) and
  `export const maxDuration = 60`.
- CI: `lint → typecheck → test`. Deploy via Vercel Git integration only (don't also `vercel deploy`
  in Actions — double deploy).

## Commands

```
npm run dev        # local dev
npm run lint       # eslint
npm run typecheck  # tsc --noEmit
npm test           # jest (validation unit tests)
```

## File budget (the 8 that count)

`app/page.tsx`, `app/api/extract/route.ts`, `components/UploadZone.tsx`,
`components/FactsheetSummary.tsx`, `components/VerifyBanner.tsx`, `lib/schema.ts`, `lib/claude.ts`,
`lib/log.ts`. The brief lists the test harness separately, so `__tests__/schema.test.ts` is that
harness, not one of the eight. Framework/config files (`layout.tsx`, `globals.css`, `*.config.ts`,
`.eslintrc.json`, `.env.example`) are boilerplate and do not count.

**Logging:** all backend steps log via `lib/log.ts` (structured JSON, metadata only — never PDF
content, extracted values, or secrets). Keep it that way.

## Model API reminders (Anthropic)

- Latest models: `claude-opus-4-8`, `claude-sonnet-4-6`, `claude-haiku-4-5`. Use exact IDs, no date
  suffixes.
- Structured outputs: `output_config: { format: zodOutputFormat(schema, name) }` → read
  `response.parsed_output`. Supported on Sonnet 4.6 / Opus 4.8 / Haiku 4.5.
- Opus 4.7/4.8 reject `temperature`, `top_p`, `top_k`, and `budget_tokens` (all 400). Prefer adaptive
  thinking or `thinking: { type: 'disabled' }` for cheap extraction.
```
