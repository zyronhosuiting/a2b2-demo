'use client'

import { useCallback, useRef, useState } from 'react'

interface UploadZoneProps {
  /** Called only when the user explicitly clicks "Analyze" on a validated PDF. */
  onFile: (file: File) => void
  /** When true, the zone shows a busy state and ignores new input. */
  loading?: boolean
  /** Optional status line shown under the busy state (e.g. retry progress). */
  statusText?: string
}

const MAX_BYTES = 10 * 1024 * 1024 // 10 MB

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/**
 * Accessible upload surface with an explicit confirm step.
 *
 * Selecting a PDF does NOT start the analysis — it moves to a PREVIEW state that
 * shows the file and an "Analyze" button. This extends the "never auto-act"
 * principle to the trigger itself: an AI extraction that takes ~15s and costs
 * credits should require explicit user intent, not an accidental drag.
 *
 * Keyboard-operable (Enter/Space), drag-and-drop as an enhancement, a real
 * <label>-associated input, and an aria-live region for validation errors and
 * the selected-file announcement. Client validation is a UX guard only — the
 * server re-validates type (magic bytes) and size before doing any work.
 */
export function UploadZone({ onFile, loading = false, statusText }: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<File | null>(null)

  const validate = useCallback((file: File | undefined | null) => {
    if (!file) return
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
    if (!isPdf) {
      setError('That file is not a PDF. Please upload a fund factsheet in PDF format.')
      return
    }
    if (file.size > MAX_BYTES) {
      setError('That file is larger than 10 MB. Please upload a smaller PDF.')
      return
    }
    setError(null)
    setSelected(file) // → PREVIEW; analysis waits for an explicit click
  }, [])

  const openPicker = () => {
    if (!loading) inputRef.current?.click()
  }

  // BUSY
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-brand-border bg-brand-surface/40 px-8 py-16 text-center">
        <span
          aria-hidden
          className="mb-4 h-8 w-8 animate-spin rounded-full border-2 border-brand-border border-t-brand-accent"
        />
        <p className="text-base font-medium text-brand-text" aria-live="polite">
          Analyzing document…
        </p>
        <p className="mt-1 text-sm text-brand-muted">{statusText ?? 'This usually takes a few seconds.'}</p>
      </div>
    )
  }

  // PREVIEW — file chosen, confirm before running.
  if (selected) {
    return (
      <div
        className="rounded-2xl border border-brand-border bg-brand-surface/60 p-6"
        aria-live="polite"
      >
        <div className="flex items-center gap-3">
          <span aria-hidden className="text-2xl">📄</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-brand-text">{selected.name}</p>
            <p className="text-xs text-brand-muted">{formatSize(selected.size)} · PDF</p>
          </div>
          <button
            type="button"
            onClick={() => setSelected(null)}
            aria-label="Remove file"
            className="rounded-md px-2 py-1 text-brand-muted transition-colors hover:bg-brand-border/50 hover:text-brand-text"
          >
            <span aria-hidden className="text-lg leading-none">×</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onFile(selected)}
          className="mt-5 w-full rounded-lg bg-brand-accent py-2.5 text-sm font-semibold text-brand-bg transition-colors hover:bg-brand-accent/90"
        >
          Analyze this document
        </button>
        <p className="mt-3 text-center text-xs text-brand-muted">
          Analysis runs an AI extraction — nothing happens until you click.
        </p>
      </div>
    )
  }

  // IDLE — drop zone.
  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload a fund factsheet PDF. Press Enter to browse, or drop a file here."
        onClick={openPicker}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            openPicker()
          }
        }}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          validate(e.dataTransfer.files?.[0])
        }}
        className={[
          'group flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed',
          'px-8 py-16 text-center transition-colors',
          dragging
            ? 'border-brand-accent bg-brand-accent/5'
            : 'border-brand-border bg-brand-surface/40 hover:border-brand-accent/60 hover:bg-brand-surface/70',
        ].join(' ')}
      >
        <input
          ref={inputRef}
          id="factsheet-input"
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          onChange={(e) => validate(e.target.files?.[0])}
        />
        <span aria-hidden className="mb-4 text-3xl">↑</span>
        <p className="text-base font-medium text-brand-text">Drop your fund factsheet here</p>
        <p className="mt-1 text-sm text-brand-muted">
          or{' '}
          <span className="text-brand-accent underline-offset-2 group-hover:underline">
            browse to upload
          </span>
        </p>
        <p className="mt-4 text-xs text-brand-muted">PDF only · Max 10&nbsp;MB</p>
      </div>

      <div aria-live="polite" className="min-h-[1.5rem]">
        {error && (
          <p className="mt-3 text-sm text-red-400">
            <span aria-hidden>⚠ </span>
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
