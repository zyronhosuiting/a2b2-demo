'use client'

import { useState } from 'react'
import { UploadZone } from '@/components/UploadZone'

/**
 * Main page. For milestone M1 this renders the IDLE state only: the hero copy
 * and the upload surface. The full IDLE → LOADING → RESULT / ERROR state
 * machine (and the network call to /api/extract) is wired in M3.
 */
export default function Home() {
  const [selectedName, setSelectedName] = useState<string | null>(null)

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
            // M1 stub: confirm the file was accepted. Real extraction lands in M3.
            setSelectedName(file.name)
            // eslint-disable-next-line no-console
            console.log('Accepted file:', file.name, `${(file.size / 1024).toFixed(0)} KB`)
          }}
        />
      </div>

      {selectedName && (
        <p className="mt-4 text-sm text-brand-muted" aria-live="polite">
          Ready to analyze <span className="text-brand-text">{selectedName}</span>. (Extraction is
          wired up in the next milestone.)
        </p>
      )}

      <p className="mt-10 border-t border-brand-border/60 pt-6 text-xs leading-relaxed text-brand-muted">
        Processed securely and never stored. A2B2 analyzes documents — it never executes trades or
        changes your portfolio on its own.
      </p>
    </div>
  )
}
