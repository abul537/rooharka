'use client'

import { useState } from 'react'

/** A value with a Copy button (DNS records are long and easy to mistype). */
export default function CopyText({ value }: { value: string }) {
  const [done, setDone] = useState(false)
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      <code className="break-all rounded bg-slate-100 px-1.5 py-0.5 text-[13px]">{value}</code>
      <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500) } catch { /* clipboard blocked: the value is on screen */ } }}
        className="shrink-0 rounded border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-50" aria-label={`Copy ${value}`}>{done ? 'Copied' : 'Copy'}</button>
    </span>
  )
}
