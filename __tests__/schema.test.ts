import { validateFactsheet, type FactsheetData } from '../lib/schema'

/**
 * The validation harness. `validateFactsheet` is the "validate structured output
 * before display" core: it must (a) categorise warnings as `coverage` (a source
 * limitation) vs `verify` (a likely extraction gap), (b) let coverage alone stay
 * `valid`, and (c) never throw on partial data — the graceful-degradation
 * contract. A complete SPY-like sheet is the baseline; each test overrides one
 * field to isolate a rule.
 */
function makeFactsheet(overrides: Partial<FactsheetData> = {}): FactsheetData {
  return {
    fund_name: 'SPDR S&P 500 ETF Trust',
    ticker: 'SPY',
    inception_date: '1993-01-22',
    expense_ratio: 0.09,
    sec_yield: 1.1,
    num_holdings: 503,
    morningstar_rating: '★★★★',
    top_holdings: [{ name: 'NVIDIA Corp', weight_pct: 7.3 }],
    sector_weights: [
      { sector: 'Information Technology', weight_pct: 31.5 },
      { sector: 'Financials', weight_pct: 13.5 },
      { sector: 'Health Care', weight_pct: 11.0 },
      { sector: 'Other', weight_pct: 44.0 }, // base sums to exactly 100
    ],
    performance: { ytd: -4.3, one_year: 8.3, three_year: 9.1, five_year: 14.3, ten_year: 12.5 },
    confidence: { overall: 'high', flagged_fields: [] },
    ...overrides,
  }
}

describe('validateFactsheet', () => {
  test('a complete factsheet passes with no warnings and is valid', () => {
    const result = validateFactsheet(makeFactsheet())
    expect(result.valid).toBe(true)
    expect(result.warnings).toHaveLength(0)
  })

  test('sector weights well below 100% raise a COVERAGE warning but stay valid', () => {
    // Attributed to the source (cash / rounding / omitted "Other"), not our
    // extraction — so it must not invalidate the result.
    const result = validateFactsheet(
      makeFactsheet({
        sector_weights: [
          { sector: 'Information Technology', weight_pct: 30 },
          { sector: 'Financials', weight_pct: 13 },
        ], // sums to 43
      }),
    )
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0].category).toBe('coverage')
    expect(result.warnings[0].message).toMatch(/source factsheet/i)
    expect(result.valid).toBe(true)
  })

  test('sector weights within tolerance produce no warning', () => {
    const result = validateFactsheet(
      makeFactsheet({
        sector_weights: [
          { sector: 'Information Technology', weight_pct: 60 },
          { sector: 'Financials', weight_pct: 38 }, // sums to 98, within ±5
        ],
      }),
    )
    expect(result.warnings).toHaveLength(0)
    expect(result.valid).toBe(true)
  })

  test('an out-of-range expense ratio raises a VERIFY warning and is invalid', () => {
    const result = validateFactsheet(makeFactsheet({ expense_ratio: 6.5 }))
    expect(result.warnings.some((w) => w.category === 'verify' && /expense ratio/i.test(w.message))).toBe(true)
    expect(result.valid).toBe(false)
  })

  test('a null fund name raises a VERIFY warning without throwing', () => {
    expect(() => validateFactsheet(makeFactsheet({ fund_name: null }))).not.toThrow()
    const result = validateFactsheet(makeFactsheet({ fund_name: null }))
    expect(result.warnings.some((w) => w.category === 'verify' && /fund name/i.test(w.message))).toBe(true)
    expect(result.valid).toBe(false)
  })

  test('empty holdings raise a VERIFY warning', () => {
    const result = validateFactsheet(makeFactsheet({ top_holdings: [] }))
    expect(result.warnings.some((w) => w.category === 'verify' && /holdings/i.test(w.message))).toBe(true)
    expect(result.valid).toBe(false)
  })

  test('a fully degraded extraction never throws and returns the data intact', () => {
    const degraded = makeFactsheet({
      fund_name: null,
      ticker: null,
      inception_date: null,
      expense_ratio: null,
      sec_yield: null,
      num_holdings: null,
      morningstar_rating: null,
      top_holdings: [],
      sector_weights: [],
      performance: { ytd: null, one_year: null, three_year: null, five_year: null, ten_year: null },
      confidence: { overall: 'low', flagged_fields: ['fund_name'] },
    })
    expect(() => validateFactsheet(degraded)).not.toThrow()
    const result = validateFactsheet(degraded)
    expect(result.data).toBe(degraded) // partial data passes through, never dropped
    expect(result.valid).toBe(false)
  })
})
