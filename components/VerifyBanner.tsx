'use client'

import { useId, useState } from 'react'
import type { ValidationWarning } from '@/lib/schema'

/**
 * The "never auto-act" boundary, made structural.
 *
 * AI-extracted data must be human-verified before any action. The action button
 * is `disabled` until the user ticks the confirmation checkbox, and even once
 * enabled it only flips *local* state — there is no network call and nothing
 * leaves the browser. This encodes the A2B2 principle that agents analyze but
 * never execute.
 *
 * `verify`-category warnings (likely extraction gaps) are surfaced here as
 * specific things to double-check before acting — co-located with the gate.
 */
export function VerifyBanner({
  warnings = [],
  onAnalyzeAnother,
}: {
  warnings?: ValidationWarning[]
  /** Called from the inline CTA shown after a fund is added. */
  onAnalyzeAnother?: () => void
}) {
  const [verified, setVerified] = useState(false)
  const [added, setAdded] = useState(false)
  const checkboxId = useId()
  const verifyNotes = warnings.filter((w) => w.category === 'verify')

  return (
    <div className="rounded-xl border border-brand-accent/40 bg-brand-surface/60 p-5">
      <div className="flex items-start gap-3">
        <span aria-hidden className="mt-0.5 text-lg text-brand-accent">
          ⚠
        </span>
        <div>
          <p className="text-sm font-semibold text-brand-text">Verify before you act</p>
          <p className="mt-1 text-sm leading-relaxed text-brand-muted">
            This data was extracted by AI. Review every field above before taking any action. A2B2
            never automatically executes trades or modifies your portfolio — you stay in control.
          </p>
        </div>
      </div>

      {verifyNotes.length > 0 && (
        <ul className="mt-4 space-y-1.5 rounded-lg bg-brand-bg/40 p-3">
          {verifyNotes.map((note, i) => (
            <li key={i} className="flex gap-2 text-xs leading-relaxed text-brand-muted">
              <span aria-hidden className="text-brand-accent">ℹ</span>
              <span>{note.message}</span>
            </li>
          ))}
        </ul>
      )}

      <label htmlFor={checkboxId} className="mt-4 flex cursor-pointer items-center gap-2.5">
        <input
          id={checkboxId}
          type="checkbox"
          checked={verified}
          disabled={added}
          onChange={(e) => setVerified(e.target.checked)}
          className="h-[18px] w-[18px] accent-brand-accent"
        />
        <span className="text-sm font-medium text-brand-text">
          I have reviewed and verified the extracted data.
        </span>
      </label>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          disabled={!verified || added}
          aria-disabled={!verified || added}
          onClick={() => setAdded(true)}
          className={[
            'w-full rounded-lg py-2.5 text-sm font-semibold transition-colors sm:w-auto sm:px-6',
            added
              ? 'bg-emerald-500/15 text-emerald-300'
              : verified
                ? 'bg-brand-accent text-brand-bg hover:bg-brand-accent/90'
                : 'cursor-not-allowed bg-brand-border/60 text-brand-muted',
          ].join(' ')}
        >
          {added ? '✓ Added to watchlist' : 'Add to watchlist'}
        </button>

        {/* After adding, offer the next step in place — the user stays in control
            (no auto-redirect), but doesn't have to scroll back up to continue. */}
        {added && onAnalyzeAnother && (
          <button
            type="button"
            onClick={onAnalyzeAnother}
            className="text-sm font-medium text-brand-accent underline-offset-2 hover:underline"
          >
            Analyze another fund →
          </button>
        )}
      </div>
    </div>
  )
}
