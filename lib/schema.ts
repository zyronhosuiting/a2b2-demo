import { z } from 'zod'

/**
 * Schema + validation for extracted fund factsheet data.
 *
 * Two layers of trust:
 *  1. `FactsheetSchema` (Zod) is the *shape* contract. It also drives the LLM's
 *     structured-output format and re-validates the model's response on the
 *     server before it can reach the UI.
 *  2. `validateFactsheet` is the *plausibility* layer — arithmetic and range
 *     checks that produce human-readable warnings. It never throws.
 *
 * Every extractable field is nullable so a partial extraction still validates
 * and renders `—` instead of failing the whole request (graceful degradation).
 */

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
  fund_name: z.string().nullable(),
  ticker: z.string().nullable(),
  inception_date: z.string().nullable(),
  expense_ratio: z.number().nullable(), // percent, e.g. 0.09
  sec_yield: z.number().nullable(), // percent
  num_holdings: z.number().int().nullable(),
  morningstar_rating: z.string().nullable(), // e.g. "★★★★"
  top_holdings: z.array(HoldingSchema),
  sector_weights: z.array(SectorWeightSchema),
  performance: PerformanceSchema,
  confidence: z.object({
    overall: z.enum(['high', 'medium', 'low']),
    flagged_fields: z.array(z.string()),
  }),
})

export type FactsheetData = z.infer<typeof FactsheetSchema>
export type Confidence = FactsheetData['confidence']['overall']

/**
 * Warnings are categorised so the UI can attribute them honestly:
 *  - `coverage`: the *source document* discloses less than the whole (cash,
 *    rounding, an omitted "Other" bucket). Not a platform error — shown as a
 *    quiet footnote next to the affected data.
 *  - `verify`: more likely an *extraction* gap the user should confirm before
 *    acting — surfaced in the verify-before-act banner.
 */
export type WarningCategory = 'coverage' | 'verify'

export interface ValidationWarning {
  category: WarningCategory
  message: string
}

export interface ValidationResult {
  valid: boolean
  warnings: ValidationWarning[]
  data: FactsheetData
}

/**
 * Plausibility checks over already-shape-valid data. Pure and total: it appends
 * warnings and always returns the (possibly partial) data — it never throws, so
 * a missing field degrades into a warning rather than a crash.
 */
export function validateFactsheet(data: FactsheetData): ValidationResult {
  const warnings: ValidationWarning[] = []

  // Coverage (attributed to the source): sector weights disclosed sum well
  // below 100%. Factsheets routinely omit cash / round / drop an "Other" line,
  // so this is a note about the document, not an extraction error.
  if (data.sector_weights.length > 0) {
    const sum = data.sector_weights.reduce((acc, s) => acc + s.weight_pct, 0)
    if (Math.abs(sum - 100) > 5) {
      warnings.push({
        category: 'coverage',
        message: `Weights shown cover ${sum.toFixed(1)}% of the portfolio as disclosed in the source factsheet.`,
      })
    }
  }

  // Verify (likely extraction gaps): confirm against the document before acting.
  if (data.expense_ratio !== null && (data.expense_ratio <= 0 || data.expense_ratio > 5)) {
    warnings.push({
      category: 'verify',
      message: `Expense ratio ${data.expense_ratio}% is outside the typical 0–5% range — confirm against the document.`,
    })
  }
  if (!data.fund_name) {
    warnings.push({ category: 'verify', message: 'Fund name could not be extracted — confirm before acting.' })
  }
  if (data.top_holdings.length === 0) {
    warnings.push({ category: 'verify', message: 'No holdings were found in this document — confirm before acting.' })
  }

  // `valid` reflects extraction health: coverage notes describe the source and
  // do not, on their own, make the extraction invalid.
  return { valid: !warnings.some((w) => w.category === 'verify'), warnings, data }
}
