'use client'

import { useState } from 'react'
import type { FactsheetData, Confidence, ValidationWarning } from '@/lib/schema'

/**
 * The result view — the product surface. Renders extracted fund data as a
 * fintech-style dashboard: header card, key-metric cards, performance row,
 * sector bar chart, holdings table, and confidence signalling.
 *
 * Every value is null-safe (`dash()` renders `—`), and every trust signal
 * (confidence, performance direction, flagged fields) carries text + icon so it
 * never relies on colour alone (WCAG 1.4.1).
 */

// ---- formatting helpers (null-safe) ----------------------------------------

const dash = '—'
const pct = (v: number | null, dp = 2) => (v === null ? dash : `${v.toFixed(dp)}%`)
const int = (v: number | null) => (v === null ? dash : v.toLocaleString('en-US'))

// Human labels for schema field names, so flagged fields read "SEC Yield"
// rather than the raw `sec_yield`. The model may also flag nested fields with
// dotted paths (e.g. "performance.ten_year"), so we humanise each segment and
// fall back to a title-cased version for anything unmapped.
const FIELD_LABELS: Record<string, string> = {
  fund_name: 'Fund Name',
  ticker: 'Ticker Symbol',
  inception_date: 'Inception Date',
  expense_ratio: 'Expense Ratio',
  sec_yield: 'SEC Yield',
  num_holdings: 'Number of Holdings',
  morningstar_rating: 'Morningstar Rating',
  top_holdings: 'Top Holdings',
  sector_weights: 'Sector Weights',
  performance: 'Performance',
  ytd: 'YTD',
  one_year: '1Y',
  three_year: '3Y',
  five_year: '5Y',
  ten_year: '10Y',
}

function fieldLabel(field: string): string {
  if (FIELD_LABELS[field]) return FIELD_LABELS[field]
  return field
    .split('.')
    .map((seg) => FIELD_LABELS[seg] ?? seg.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()))
    .join(' ')
}

// ---- small building blocks -------------------------------------------------

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-brand-border bg-brand-surface/60 ${className}`}>
      {children}
    </div>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-brand-muted">
      {children}
    </h3>
  )
}

const CONFIDENCE_STYLES: Record<Confidence, { label: string; icon: string; cls: string }> = {
  high: { label: 'High confidence', icon: '✓', cls: 'text-emerald-300 bg-emerald-500/10 ring-emerald-500/30' },
  medium: { label: 'Medium confidence', icon: '◐', cls: 'text-brand-accent bg-brand-accent/10 ring-brand-accent/30' },
  low: { label: 'Low confidence', icon: '⚠', cls: 'text-red-300 bg-red-500/10 ring-red-500/30' },
}

function ConfidenceBadge({ level }: { level: Confidence }) {
  const s = CONFIDENCE_STYLES[level]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wide ring-1 ${s.cls}`}
    >
      <span aria-hidden>{s.icon}</span>
      {s.label}
    </span>
  )
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <Card className="px-4 py-4">
      <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-brand-muted">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold text-brand-text tabular-nums">{value}</p>
    </Card>
  )
}

// ---- sections --------------------------------------------------------------

function PerformanceRow({ perf }: { perf: FactsheetData['performance'] }) {
  const cols: { label: string; value: number | null }[] = [
    { label: 'YTD', value: perf.ytd },
    { label: '1Y', value: perf.one_year },
    { label: '3Y', value: perf.three_year },
    { label: '5Y', value: perf.five_year },
    { label: '10Y', value: perf.ten_year },
  ]
  // A 5-column grid (label over value) with explicit gaps. Unlike a table, this
  // never lets adjacent values touch on narrow screens; the value font also
  // steps down on mobile. Uses <dl>/<dt>/<dd> so each period→return pair is
  // announced as a described term.
  return (
    <dl className="grid grid-cols-5 gap-x-2 text-center sm:gap-x-4">
      {cols.map((c) => {
        const isNum = c.value !== null
        const positive = isNum && (c.value as number) >= 0
        const color = !isNum ? 'text-brand-muted' : positive ? 'text-emerald-300' : 'text-red-300'
        const sign = isNum ? (positive ? '+' : '') : ''
        return (
          <div key={c.label} className="min-w-0">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-brand-muted">
              {c.label}
            </dt>
            <dd className={`mt-1 text-sm font-semibold tabular-nums sm:text-lg ${color}`}>
              {isNum ? `${sign}${(c.value as number).toFixed(1)}%` : dash}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

function SectorBars({ sectors }: { sectors: FactsheetData['sector_weights'] }) {
  if (sectors.length === 0) return <p className="text-sm text-brand-muted">No sector data available.</p>
  const sorted = [...sectors].sort((a, b) => b.weight_pct - a.weight_pct)
  const max = Math.max(...sorted.map((s) => s.weight_pct), 1)
  return (
    <ul className="space-y-2.5">
      {sorted.map((s) => (
        <li key={s.sector} className="grid grid-cols-[9rem_1fr_3.5rem] items-center gap-3">
          <span className="truncate text-xs text-brand-text" title={s.sector}>
            {s.sector}
          </span>
          <span
            className="h-2 rounded-full bg-brand-border"
            role="img"
            aria-label={`${s.sector}: ${s.weight_pct.toFixed(1)} percent`}
          >
            <span
              className="block h-2 rounded-full bg-brand-accent"
              style={{ width: `${Math.max((s.weight_pct / max) * 100, 2)}%` }}
            />
          </span>
          <span className="text-right text-sm tabular-nums text-brand-muted">{s.weight_pct.toFixed(1)}%</span>
        </li>
      ))}
    </ul>
  )
}

const COLLAPSED_HOLDINGS = 5

function HoldingsTable({ holdings }: { holdings: FactsheetData['top_holdings'] }) {
  const [expanded, setExpanded] = useState(false)
  if (holdings.length === 0) return <p className="text-sm text-brand-muted">No holdings data available.</p>

  const capped = holdings.slice(0, 10) // this is a "top 10" view
  const canToggle = capped.length > COLLAPSED_HOLDINGS
  const visible = expanded ? capped : capped.slice(0, COLLAPSED_HOLDINGS)

  return (
    <div>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-brand-border text-left text-[11px] uppercase tracking-wide text-brand-muted">
            <th scope="col" className="w-8 py-2 font-medium">#</th>
            <th scope="col" className="py-2 font-medium">Holding</th>
            <th scope="col" className="py-2 text-right font-medium">Weight</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((h, i) => (
            <tr key={`${h.name}-${i}`} className="border-b border-brand-border/50 last:border-0">
              <td className="py-2 tabular-nums text-brand-muted">{i + 1}</td>
              <td className="py-2 text-brand-text">{h.name}</td>
              <td className="py-2 text-right tabular-nums text-brand-text">{pct(h.weight_pct, 1)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {canToggle && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="mt-3 text-xs font-medium text-brand-accent underline-offset-2 hover:underline"
        >
          {expanded ? 'Show fewer ↑' : `Show all ${capped.length} holdings ↓`}
        </button>
      )}
    </div>
  )
}

// Capped list of flagged fields — shows the first few with a "+N more" toggle so
// a sparse document (e.g. an old factsheet) doesn't flood the header with chips.
function FlaggedFields({ fields }: { fields: string[] }) {
  const [showAll, setShowAll] = useState(false)
  if (fields.length === 0) return null
  const CAP = 3
  const visible = showAll ? fields : fields.slice(0, CAP)
  const extra = fields.length - CAP
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <span className="text-xs text-brand-muted">Flagged for review:</span>
      {visible.map((f) => (
        <span
          key={f}
          className="inline-flex items-center gap-1 rounded-full bg-brand-accent/10 px-2 py-0.5 text-xs text-brand-accent"
        >
          <span aria-hidden>⚠</span>
          {fieldLabel(f)}
        </span>
      ))}
      {extra > 0 && (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
          className="text-xs font-medium text-brand-muted underline-offset-2 hover:text-brand-text hover:underline"
        >
          {showAll ? 'Show fewer' : `+${extra} more`}
        </button>
      )}
    </div>
  )
}

// ---- main ------------------------------------------------------------------

export function FactsheetSummary({ data, warnings }: { data: FactsheetData; warnings: ValidationWarning[] }) {
  // Coverage notes are attributed to the source document and shown as a quiet
  // footnote on the sector card. `verify` notes live in the VerifyBanner.
  const coverageNotes = warnings.filter((w) => w.category === 'coverage')

  // Render only sections the document actually populated — empty cards are noise.
  const hasPerformance = Object.values(data.performance).some((v) => v !== null)
  const hasSectors = data.sector_weights.length > 0
  const hasHoldings = data.top_holdings.length > 0
  const secondaryCount = (hasSectors ? 1 : 0) + (hasHoldings ? 1 : 0)

  return (
    <div className="space-y-5">
      {/* Header card */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl leading-tight text-brand-text">
              {data.fund_name ?? 'Unnamed fund'}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-brand-muted">
              {data.ticker && (
                <span className="rounded bg-brand-border/70 px-2 py-0.5 font-mono text-xs text-brand-text">
                  {data.ticker}
                </span>
              )}
              {data.morningstar_rating && (
                <span className="text-brand-accent" aria-label={`Morningstar rating ${data.morningstar_rating}`}>
                  {data.morningstar_rating}
                </span>
              )}
              <span>Inception {data.inception_date ?? dash}</span>
            </div>
          </div>
          <ConfidenceBadge level={data.confidence.overall} />
        </div>

        <FlaggedFields fields={data.confidence.flagged_fields} />
      </Card>

      {/* Key metrics — render only what the document disclosed. When neither fee
          nor yield is present, merge them into one explanatory card. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {data.expense_ratio !== null && <MetricCard label="Expense Ratio" value={pct(data.expense_ratio)} />}
        {data.sec_yield !== null && <MetricCard label="SEC Yield" value={pct(data.sec_yield, 1)} />}
        {data.expense_ratio === null && data.sec_yield === null && (
          <div className="col-span-2 flex items-center rounded-xl border border-brand-border bg-brand-surface/60 px-4 py-4">
            <p className="text-sm text-brand-muted">Expense ratio &amp; yield not disclosed in this document.</p>
          </div>
        )}
        {data.num_holdings !== null && <MetricCard label="Holdings" value={int(data.num_holdings)} />}
      </div>

      {/* Performance — hidden entirely when the document has no returns. */}
      {hasPerformance && (
        <Card className="px-4 py-5 sm:p-6">
          <SectionTitle>Total return</SectionTitle>
          <PerformanceRow perf={data.performance} />
        </Card>
      )}

      {/* Sector + Holdings. Only render sections with data; two cards go in a
          grid (items-start so the collapsible holdings card sits at its natural
          height), a single card spans full width. */}
      {secondaryCount > 0 && (
        <div className={secondaryCount > 1 ? 'grid gap-5 lg:grid-cols-2 lg:items-start' : undefined}>
          {hasSectors && (
            <Card className="p-6">
              <SectionTitle>Sector allocation</SectionTitle>
              <SectorBars sectors={data.sector_weights} />
              {coverageNotes.map((note, i) => (
                <p key={i} className="mt-4 border-t border-brand-border/50 pt-3 text-xs leading-relaxed text-brand-muted">
                  * {note.message}
                </p>
              ))}
            </Card>
          )}
          {hasHoldings && (
            <Card className="p-6">
              <SectionTitle>Top holdings</SectionTitle>
              <HoldingsTable holdings={data.top_holdings} />
            </Card>
          )}
        </div>
      )}
    </div>
  )
}
