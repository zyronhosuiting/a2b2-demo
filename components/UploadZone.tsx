'use client'

import { useCallback, useRef, useState } from 'react'

interface UploadZoneProps {
  /** Called with a client-validated PDF file. Network handling lives in the page. */
  onFile: (file: File) => void
  /** When true, the zone shows a busy state and ignores new input. */
  loading?: boolean
  /** Optional status line shown under the busy state (e.g. retry progress). */
  statusText?: string
}

const MAX_BYTES = 10 * 1024 * 1024 // 10 MB

/**
 * Accessible upload surface: keyboard-operable (Enter/Space), drag-and-drop as
 * an enhancement, a real <label>-associated file input, and an aria-live region
 * that announces validation errors and busy state to screen readers.
 *
 * Client-side validation here is a fast UX guard only; the server re-validates
 * type, magic bytes, and size before doing any work (never trust the client).
 */
export function UploadZone({ onFile, loading = false, statusText }: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const validateAndEmit = useCallback(
    (file: File | undefined | null) => {
      if (!file) return
      const isPdf =
        file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
      if (!isPdf) {
        setError('That file is not a PDF. Please upload a fund factsheet in PDF format.')
        return
      }
      if (file.size > MAX_BYTES) {
        setError('That file is larger than 10 MB. Please upload a smaller PDF.')
        return
      }
      setError(null)
      onFile(file)
    },
    [onFile],
  )

  const openPicker = () => {
    if (!loading) inputRef.current?.click()
  }

  return (
    <div>
      <div
        role="button"
        tabIndex={loading ? -1 : 0}
        aria-label="Upload a fund factsheet PDF. Press Enter to browse, or drop a file here."
        aria-disabled={loading}
        aria-busy={loading}
        onClick={openPicker}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            openPicker()
          }
        }}
        onDragOver={(e) => {
          e.preventDefault()
          if (!loading) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          if (!loading) validateAndEmit(e.dataTransfer.files?.[0])
        }}
        className={[
          'group flex flex-col items-center justify-center rounded-2xl border border-dashed',
          'px-8 py-16 text-center transition-colors',
          loading ? 'cursor-progress' : 'cursor-pointer',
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
          onChange={(e) => validateAndEmit(e.target.files?.[0])}
        />

        {loading ? (
          <>
            <span
              aria-hidden
              className="mb-4 h-8 w-8 animate-spin rounded-full border-2 border-brand-border border-t-brand-accent"
            />
            <p className="text-base font-medium text-brand-text">Analyzing document…</p>
            <p className="mt-1 text-sm text-brand-muted">{statusText ?? 'This usually takes a few seconds.'}</p>
          </>
        ) : (
          <>
            <span aria-hidden className="mb-4 text-3xl">
              ↑
            </span>
            <p className="text-base font-medium text-brand-text">
              Drop your fund factsheet here
            </p>
            <p className="mt-1 text-sm text-brand-muted">
              or{' '}
              <span className="text-brand-accent underline-offset-2 group-hover:underline">
                browse to upload
              </span>
            </p>
            <p className="mt-4 text-xs text-brand-muted">PDF only · Max 10&nbsp;MB</p>
          </>
        )}
      </div>

      {/* Announced to assistive tech; also visible to everyone. */}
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
