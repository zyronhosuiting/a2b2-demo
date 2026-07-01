/**
 * Minimal structured logger for the extraction pipeline.
 *
 * Emits one JSON line per event to stdout/stderr (captured by Vercel function
 * logs). It logs **metadata only** — request id, sizes, timing, model, token
 * counts, status — and never PDF content, extracted financial values, filenames
 * beyond the upload event, or secrets. This keeps the service observable in
 * production while staying stateless and leak-free.
 *
 * A per-request id (`rid`) threads through every step so a single request can be
 * traced end to end: request_received → file_received → pdf_parsed →
 * claude_request → claude_response → request_completed (or a *_rejected / error).
 */

type Level = 'info' | 'warn' | 'error'

export function log(level: Level, event: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, svc: 'extract', event, ...fields })
  // Route by level so warnings/errors surface correctly in log aggregators.
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
}

/** Short correlation id for one request's log lines. */
export function newRequestId(): string {
  return crypto.randomUUID().slice(0, 8)
}
