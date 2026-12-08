'use client'

/**
 * The last safety net: used only when the outermost layout itself fails, so it brings its own <html> and plain
 * styles (the app's stylesheet may be what failed). The detail is saved on the server; the visitor gets a way back.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: 'system-ui, sans-serif', color: '#1c1917', display: 'grid', placeItems: 'center', minHeight: '100vh', textAlign: 'center', padding: 24 }}>
        <div style={{ maxWidth: 420 }}>
          <h1 style={{ fontSize: 24, margin: 0 }}>Something went wrong</h1>
          <p style={{ color: '#57534e', marginTop: 12 }}>This page could not be shown just now. Please try again in a moment.</p>
          <button onClick={reset} style={{ marginTop: 20, padding: '10px 20px', borderRadius: 8, border: 0, background: '#1c1917', color: '#fff', fontSize: 15, cursor: 'pointer' }}>Try again</button>
          {error?.digest && <p style={{ marginTop: 20, fontSize: 12, color: '#a8a29e' }}>Reference: {error.digest}</p>}
        </div>
      </body>
    </html>
  )
}
