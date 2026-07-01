'use client'

import { useState } from 'react'
import { UploadZone } from '@/components/UploadZone'
import { FactsheetSummary } from '@/components/FactsheetSummary'
import { VerifyBanner } from '@/components/VerifyBanner'
import { validateFactsheet, type FactsheetData, type ValidationWarning } from '@/lib/schema'

/*
 * ---------------------------------------------------------------------------
 * TEMPORARY preview data (milestone M2). This lets us build and review the
 * result view without a live API call. In M3 these constants are removed and
 * the result comes from POST /api/extract on real upload.
 * ---------------------------------------------------------------------------
 */
const SAMPLE_HIGH: FactsheetData = {
  fund_name: 'SPDR S&P 500 ETF Trust',
  ticker: 'SPY',
  inception_date: '1993-01-22',
  expense_ratio: 0.09,
  sec_yield: 1.1,
  num_holdings: 503,
  morningstar_rating: '★★★★',
  top_holdings: [
    { name: 'NVIDIA Corp', weight_pct: 7.3 },
    { name: 'Apple Inc', weight_pct: 6.5 },
    { name: 'Microsoft Corp', weight_pct: 6.2 },
    { name: 'Amazon.com Inc', weight_pct: 3.9 },
    { name: 'Meta Platforms Inc', weight_pct: 2.6 },
    { name: 'Alphabet Inc Class A', weight_pct: 2.1 },
    { name: 'Broadcom Inc', weight_pct: 2.1 },
    { name: 'Alphabet Inc Class C', weight_pct: 1.8 },
    { name: 'Berkshire Hathaway Class B', weight_pct: 1.7 },
    { name: 'Tesla Inc', weight_pct: 1.6 },
  ],
  sector_weights: [
    { sector: 'Information Technology', weight_pct: 31.5 },
    { sector: 'Financials', weight_pct: 13.5 },
    { sector: 'Health Care', weight_pct: 11.0 },
    { sector: 'Consumer Discretionary', weight_pct: 10.5 },
    { sector: 'Communication Services', weight_pct: 9.5 },
    { sector: 'Industrials', weight_pct: 8.0 },
    { sector: 'Consumer Staples', weight_pct: 5.8 },
    { sector: 'Energy', weight_pct: 3.4 },
    { sector: 'Utilities', weight_pct: 2.5 },
    { sector: 'Real Estate', weight_pct: 2.2 },
    { sector: 'Materials', weight_pct: 2.1 },
  ],
  performance: { ytd: -4.3, one_year: 8.3, three_year: 9.1, five_year: 14.3, ten_year: 12.5 },
  confidence: { overall: 'high', flagged_fields: [] },
}

// A partial / lower-confidence extraction: null fields render "—", the sector
// sum trips a validation warning, and the confidence badge drops to MEDIUM.
const SAMPLE_FLAGGED: FactsheetData = {
  fund_name: 'Meridian Global Growth Fund',
  ticker: null,
  inception_date: '2011-06-15',
  expense_ratio: 0.68,
  sec_yield: null,
  num_holdings: 74,
  morningstar_rating: null,
  top_holdings: [
    { name: 'ASML Holding NV', weight_pct: 4.2 },
    { name: 'LVMH Moet Hennessy', weight_pct: 3.8 },
    { name: 'Novo Nordisk A/S', weight_pct: 3.5 },
    { name: 'Taiwan Semiconductor', weight_pct: null },
    { name: 'Nestle SA', weight_pct: 2.9 },
  ],
  sector_weights: [
    { sector: 'Information Technology', weight_pct: 30.0 },
    { sector: 'Financials', weight_pct: 13.0 },
    { sector: 'Health Care', weight_pct: 11.0 },
    { sector: 'Consumer Discretionary', weight_pct: 10.0 },
    { sector: 'Communication Services', weight_pct: 9.0 },
    { sector: 'Industrials', weight_pct: 7.0 },
    { sector: 'Consumer Staples', weight_pct: 5.0 },
    { sector: 'Energy', weight_pct: 3.5 },
    { sector: 'Utilities', weight_pct: 2.0 },
    { sector: 'Real Estate', weight_pct: 1.5 },
  ],
  performance: { ytd: 5.2, one_year: 12.1, three_year: 6.4, five_year: null, ten_year: null },
  confidence: { overall: 'medium', flagged_fields: ['ticker', 'sec_yield', 'morningstar_rating'] },
}

type Result = { data: FactsheetData; warnings: ValidationWarning[] }

export default function Home() {
  const [result, setResult] = useState<Result | null>(null)

  // RESULT view — the product surface.
  if (result) {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setResult(null)}
          className="text-sm text-brand-muted transition-colors hover:text-brand-text"
        >
          ← Analyze another fund
        </button>
        <FactsheetSummary data={result.data} warnings={result.warnings} />
        <VerifyBanner warnings={result.warnings} />
      </div>
    )
  }

  const preview = (d: FactsheetData) => setResult(validateFactsheet(d))

  // IDLE view — landing + upload.
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-brand-accent">
        Document-to-insight
      </p>
      <h1 className="mt-3 max-w-xl font-serif text-4xl font-semibold leading-[1.15] text-brand-text sm:text-[2.75rem]">
        Turn a fund factsheet into a verified summary.
      </h1>
      <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-brand-muted">
        Drop a fund factsheet PDF. We extract the key metrics, validate the numbers, and show you
        exactly what to double-check. The analysis is yours to act on — nothing is ever done
        automatically.
      </p>

      <div className="mt-10">
        <UploadZone
          onFile={(file) => {
            // M2 stub: extraction is wired to /api/extract in M3.
            // eslint-disable-next-line no-console
            console.log('Accepted file:', file.name, `${(file.size / 1024).toFixed(0)} KB`)
          }}
        />
      </div>

      {/* TEMPORARY (M2): preview the result view without a live call. Removed in M3. */}
      <div className="mt-5 flex flex-wrap gap-4 text-xs text-brand-muted">
        <button type="button" onClick={() => preview(SAMPLE_HIGH)} className="underline underline-offset-2 hover:text-brand-text">
          Preview sample result
        </button>
        <button type="button" onClick={() => preview(SAMPLE_FLAGGED)} className="underline underline-offset-2 hover:text-brand-text">
          Preview result with warnings
        </button>
      </div>

      <p className="mt-10 border-t border-brand-border/60 pt-6 text-xs leading-relaxed text-brand-muted">
        Processed securely and never stored. A2B2 analyzes documents — it never executes trades or
        changes your portfolio on its own.
      </p>
    </div>
  )
}
