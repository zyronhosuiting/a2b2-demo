'use client'

import { useState } from 'react'
import { UploadZone } from '@/components/UploadZone'
import { FactsheetSummary } from '@/components/FactsheetSummary'
import { VerifyBanner } from '@/components/VerifyBanner'
import type { FactsheetData, ValidationWarning } from '@/lib/schema'

type View = 'idle' | 'loading' | 'result' | 'error'
type Result = { data: FactsheetData; warnings: ValidationWarning[] }

// Client-side reliability guards, in addition to the server's SDK timeout/retry.
const CLIENT_TIMEOUT_MS = 65_000 // just above the server's maxDuration so the API can 504 first
const MAX_ATTEMPTS = 2 // one initial + one retry on a transient network failure

export default function Home() {
  const [view, setView] = useState<View>('idle')
  const [result, setResult] = useState<Result | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [statusText, setStatusText] = useState<string | undefined>(undefined)

  async function analyze(file: File, attempt = 1): Promise<void> {
    setView('loading')
    setStatusText(attempt > 1 ? `Connection issue — retrying (${attempt}/${MAX_ATTEMPTS})…` : undefined)

    // Client timeout: abort a hung request so the UI never spins forever.
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS)

    try {
      const form = new FormData()
      form.append('file', file)
      const res = await fetch('/api/extract', { method: 'POST', body: form, signal: controller.signal })
      const body = await res.json()
      if (!res.ok) {
        // 4xx/5xx are structured, permanent errors — surface, don't retry (the
        // server already retried the model call).
        setErrorMsg(body.error ?? 'Something went wrong. Please try again.')
        setView('error')
        return
      }
      setResult({ data: body.data, warnings: body.warnings })
      setView('result')
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setErrorMsg('This is taking too long. Please try again.')
        setView('error')
        return
      }
      // Transient network-layer failure: retry once before surfacing an error.
      if (attempt < MAX_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, 1200))
        return analyze(file, attempt + 1)
      }
      setErrorMsg('Network error. Please check your connection and try again.')
      setView('error')
    } finally {
      clearTimeout(timer)
    }
  }

  function reset() {
    setResult(null)
    setErrorMsg('')
    setStatusText(undefined)
    setView('idle')
  }

  // RESULT — the product surface.
  if (view === 'result' && result) {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={reset}
          className="text-sm text-brand-muted transition-colors hover:text-brand-text"
        >
          ← Analyze another fund
        </button>
        <FactsheetSummary data={result.data} warnings={result.warnings} />
        <VerifyBanner warnings={result.warnings} onAnalyzeAnother={reset} />
      </div>
    )
  }

  // ERROR
  if (view === 'error') {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-brand-surface/60 p-8 text-center" aria-live="assertive">
        <p className="text-2xl" aria-hidden>⚠</p>
        <p className="mt-3 text-base font-medium text-brand-text">{errorMsg}</p>
        <button
          type="button"
          onClick={reset}
          className="mt-6 rounded-lg bg-brand-accent px-6 py-2.5 text-sm font-semibold text-brand-bg transition-colors hover:bg-brand-accent/90"
        >
          Try again
        </button>
      </div>
    )
  }

  // IDLE / LOADING — landing + upload.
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
        <UploadZone onFile={analyze} loading={view === 'loading'} statusText={statusText} />
      </div>

      <p className="mt-10 border-t border-brand-border/60 pt-6 text-xs leading-relaxed text-brand-muted">
        Processed securely and never stored. A2B2 analyzes documents — it never executes trades or
        changes your portfolio on its own.
      </p>
    </div>
  )
}
