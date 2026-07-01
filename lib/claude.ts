import Anthropic from '@anthropic-ai/sdk'
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema'
import { FactsheetSchema, type FactsheetData } from './schema'
import { log } from './log'

/**
 * Server-only extraction. This module reads ANTHROPIC_API_KEY and must never be
 * imported from a `'use client'` component, so the key can't reach the browser
 * bundle.
 *
 * Reliability is the SDK's job: `{ timeout, maxRetries }` gives a hard timeout
 * plus bounded retries on transient errors (408/409/429/5xx/network) only — a
 * permanent 4xx is not retried.
 *
 * The response is constrained to a JSON Schema (structured outputs) *and* then
 * re-validated with Zod `safeParse` as defence-in-depth before it leaves here.
 */

const client = new Anthropic()

const MODEL = 'claude-sonnet-4-6'
const MAX_INPUT_CHARS = 40_000 // bound the prompt so a huge PDF can't blow the token budget

const SYSTEM_PROMPT =
  'You are a financial document parser. Extract structured data from fund factsheets. ' +
  'Use null for any field you cannot find with confidence. Never invent or estimate values. ' +
  'If a value is ambiguous or missing, set it to null and add the field name to ' +
  'confidence.flagged_fields. Percentages are plain numbers (e.g. 0.09 means 0.09%). ' +
  'Set confidence.overall to reflect how complete and legible the source was.'

// JSON Schema mirroring FactsheetSchema. Structured outputs require every
// property listed in `required` and `additionalProperties: false`; nullable
// fields use a `["type", "null"]` union.
const NUM_NULL = { type: ['number', 'null'] } as const
const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    fund_name: { type: ['string', 'null'] },
    ticker: { type: ['string', 'null'] },
    inception_date: { type: ['string', 'null'] },
    expense_ratio: NUM_NULL,
    sec_yield: NUM_NULL,
    num_holdings: { type: ['integer', 'null'] },
    morningstar_rating: { type: ['string', 'null'] },
    top_holdings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: { name: { type: 'string' }, weight_pct: NUM_NULL },
        required: ['name', 'weight_pct'],
      },
    },
    sector_weights: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: { sector: { type: 'string' }, weight_pct: { type: 'number' } },
        required: ['sector', 'weight_pct'],
      },
    },
    performance: {
      type: 'object',
      additionalProperties: false,
      properties: { ytd: NUM_NULL, one_year: NUM_NULL, three_year: NUM_NULL, five_year: NUM_NULL, ten_year: NUM_NULL },
      required: ['ytd', 'one_year', 'three_year', 'five_year', 'ten_year'],
    },
    confidence: {
      type: 'object',
      additionalProperties: false,
      properties: {
        overall: { type: 'string', enum: ['high', 'medium', 'low'] },
        flagged_fields: { type: 'array', items: { type: 'string' } },
      },
      required: ['overall', 'flagged_fields'],
    },
  },
  required: [
    'fund_name', 'ticker', 'inception_date', 'expense_ratio', 'sec_yield', 'num_holdings',
    'morningstar_rating', 'top_holdings', 'sector_weights', 'performance', 'confidence',
  ],
} as const

/** Returns validated data, or null if the model output can't be trusted. */
export async function extractFactsheet(pdfText: string, requestId?: string): Promise<FactsheetData | null> {
  const text = pdfText.slice(0, MAX_INPUT_CHARS)
  const startedAt = Date.now()
  log('info', 'claude_request', { rid: requestId, model: MODEL, input_chars: text.length })

  // `.parse()` with a JSON-schema output format constrains the response to the
  // schema and auto-parses it into `parsed_output`. We re-validate with Zod so
  // the return type is exactly FactsheetData — defence-in-depth at the boundary.
  const message = await client.messages.parse(
    {
      model: MODEL,
      max_tokens: 2048,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: `Extract fund metrics from this factsheet:\n\n${text}` }],
      output_config: { format: jsonSchemaOutputFormat(OUTPUT_SCHEMA) },
    },
    { timeout: 30_000, maxRetries: 2 },
  )

  log('info', 'claude_response', {
    rid: requestId,
    model: MODEL,
    ms: Date.now() - startedAt,
    in_tokens: message.usage?.input_tokens,
    out_tokens: message.usage?.output_tokens,
    stop_reason: message.stop_reason,
    parsed: message.parsed_output != null,
  })

  if (!message.parsed_output) return null
  const validated = FactsheetSchema.safeParse(message.parsed_output)
  if (!validated.success) {
    log('warn', 'zod_revalidation_failed', { rid: requestId })
    return null
  }
  return validated.data
}
