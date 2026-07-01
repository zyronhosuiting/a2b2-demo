import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'

// Primary sans, matching the a2b2.ai --font-sans token. Self-hosted by Next
// (no external request at runtime), exposed as the CSS var Tailwind reads.
const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' })

export const metadata: Metadata = {
  title: 'Fund Factsheet Analyzer — A2B2',
  description:
    'Upload a fund factsheet PDF and get a validated, human-verified summary. Analysis only — never auto-acts.',
}

/**
 * Root layout: sets the dark brand background, renders the persistent header
 * with the A2B2 wordmark, and centers the page content. The header lives here
 * (framework boilerplate) rather than in a counted source component.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen font-sans antialiased">
        <header className="border-b border-brand-border/70">
          <div className="mx-auto flex max-w-3xl items-center gap-3 px-6 py-4">
            {/* Brand asset from a2b2.ai; silver "a2" + gold "b2" wordmark. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-nav.svg" alt="A2B2" height={24} className="h-6 w-auto" />
            <span aria-hidden className="text-brand-border">|</span>
            <span className="text-[13px] font-medium uppercase tracking-[0.14em] text-brand-muted">
              Fund Factsheet Analyzer
            </span>
          </div>
        </header>
        <main className="mx-auto max-w-3xl px-6 py-14 sm:py-20">{children}</main>
      </body>
    </html>
  )
}
