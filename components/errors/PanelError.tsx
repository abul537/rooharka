'use client'

/**
 * Shown in the store dashboard, CSMI and the sales site when a page fails to load (a database hiccup, a bug).
 * The person sees a calm message, a "Try again" button and a short reference code; the full detail is already
 * saved on the server (instrumentation.ts → CSMI "Errors", where the same reference code appears), never on screen.
 */
export default function PanelError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main role="alert" className="grid min-h-[60vh] place-items-center px-6 py-16 text-center">
      <div className="max-w-md">
        <h1 className="text-2xl font-bold text-stone-900">This page could not load</h1>
        <p className="mt-3 text-stone-600">Nothing you saved before was lost. This is usually a short hiccup: please try again in a moment.</p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <button onClick={reset} className="rounded-lg bg-stone-900 px-5 py-2.5 font-medium text-white hover:bg-stone-700">Try again</button>
          <button onClick={() => location.reload()} className="rounded-lg border border-stone-300 px-5 py-2.5 font-medium text-stone-800 hover:bg-stone-50">Reload the page</button>
        </div>
        {error?.digest && <p className="mt-6 text-xs text-stone-400">Reference: {error.digest}</p>}
      </div>
    </main>
  )
}
