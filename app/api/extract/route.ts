import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { extractText, getDocumentProxy } from 'unpdf'
import { extractFactsheet } from '@/lib/claude'
import { validateFactsheet } from '@/lib/schema'
import { log, newRequestId } from '@/lib/log'

// unpdf uses Node APIs (not Edge). maxDuration must comfortably exceed one
// extraction attempt (~15–20s observed) plus retry headroom; note Vercel's
// Hobby 10s function limit is too low — this needs Pro / fluid compute.
export const runtime = 'nodejs'
export const maxDuration = 60

const MAX_BYTES = 10 * 1024 * 1024 // 10 MB
const MIN_TEXT_CHARS = 100

export async function POST(req: NextRequest) {
  const rid = newRequestId()
  const startedAt = Date.now()
  const ms = () => Date.now() - startedAt

  try {
    log('info', 'request_received', { rid })

    const form = await req.formData()
    const file = form.get('file')

    if (!(file instanceof File)) {
      log('warn', 'request_rejected', { rid, reason: 'no_file', status: 400 })
      return NextResponse.json({ error: 'No file provided.' }, { status: 400 })
    }
    if (file.size > MAX_BYTES) {
      log('warn', 'request_rejected', { rid, reason: 'too_large', size: file.size, status: 413 })
      return NextResponse.json({ error: 'File too large (max 10 MB).' }, { status: 413 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())

    // Trust magic bytes, not the client-supplied MIME type: a real PDF starts %PDF.
    if (!buffer.subarray(0, 5).toString('latin1').startsWith('%PDF')) {
      log('warn', 'request_rejected', { rid, reason: 'not_pdf', mime: file.type, status: 400 })
      return NextResponse.json({ error: 'Only PDF files are accepted.' }, { status: 400 })
    }
    log('info', 'file_received', { rid, name: file.name, size: file.size, mime: file.type })

    const pdf = await getDocumentProxy(new Uint8Array(buffer))
    const { text } = await extractText(pdf, { mergePages: true })
    log('info', 'pdf_parsed', { rid, chars: text.length })

    if (!text || text.trim().length < MIN_TEXT_CHARS) {
      log('warn', 'request_rejected', { rid, reason: 'insufficient_text', chars: text.length, status: 422 })
      return NextResponse.json(
        { error: 'Could not extract text — this PDF may be scanned or image-based.' },
        { status: 422 },
      )
    }

    const extracted = await extractFactsheet(text, rid)
    if (!extracted) {
      log('error', 'extraction_failed', { rid, ms: ms(), status: 502 })
      return NextResponse.json({ error: 'Analysis failed. Please try again.' }, { status: 502 })
    }

    // Server owns validation; the client renders { valid, warnings, data } as-is.
    const result = validateFactsheet(extracted)
    log('info', 'request_completed', {
      rid,
      status: 200,
      ms: ms(),
      confidence: result.data.confidence.overall,
      warnings: result.warnings.length,
    })
    return NextResponse.json(result)
  } catch (err) {
    // Timeout (client abort or the SDK exceeding { timeout } across retries).
    if (err instanceof Error && /timeout/i.test(err.name)) {
      log('error', 'request_timeout', { rid, ms: ms(), status: 504 })
      return NextResponse.json({ error: 'Request timed out. Please try again.' }, { status: 504 })
    }
    // Any upstream Anthropic failure — insufficient credit / billing (400),
    // auth (401/403), rate limit (429), overloaded / 5xx, or a connection
    // failure to Anthropic. The user gets one clean "service unavailable"; the
    // real cause (e.g. "credit balance is too low") is logged for the operator.
    if (err instanceof Anthropic.APIError) {
      log('error', 'upstream_unavailable', {
        rid,
        ms: ms(),
        status: err.status,
        name: err.name,
        message: err.message,
      })
      return NextResponse.json(
        { error: 'The analysis service is temporarily unavailable. Please try again in a moment.' },
        { status: 503 },
      )
    }
    log('error', 'unhandled_error', {
      rid,
      ms: ms(),
      name: err instanceof Error ? err.name : 'unknown',
      message: err instanceof Error ? err.message : String(err),
    })
    return NextResponse.json({ error: 'Failed to process document.' }, { status: 500 })
  }
}
