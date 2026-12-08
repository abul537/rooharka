'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import MediaPicker from '@/components/admin/MediaPicker'
import { inputCls } from '@/components/admin/ui'
import { imageVariant } from '@/lib/media/urls'

/**
 * A picture field for a form (logo, browser-tab icon...): upload a picture from the phone or computer, choose one
 * already in the store's library, or paste an address. The chosen address is what the form sends (`name`).
 */
export default function ImageUrlField({ name, defaultValue = '', maxLength = 400, label }: { name: string; defaultValue?: string; maxLength?: number; label: string }) {
  const [url, setUrl] = useState(defaultValue)
  const [open, setOpen] = useState(false)
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
        {/* eslint-disable-next-line @next/next/no-img-element -- the owner's own picture, any host */}
        {url ? <img src={imageVariant(url, 80)} alt="" className="h-full w-full object-contain" /> : <span className="text-[10px] text-slate-400">none</span>}
      </span>
      <input name={name} value={url} onChange={(e) => setUrl(e.target.value)} maxLength={maxLength} placeholder="https://…" aria-label={label} className={`${inputCls} min-w-0 flex-1`} />
      <button type="button" onClick={() => setOpen(true)} className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50">Upload</button>
      {url && <button type="button" onClick={() => setUrl('')} className="shrink-0 px-1 text-sm text-slate-500 underline" aria-label={`Remove ${label.toLowerCase()}`}>Clear</button>}
      {/* Drawn at the end of the page, outside the form's <label>, so clicks inside the box never reach the field. */}
      {open && createPortal(<MediaPicker kind="image" onClose={() => setOpen(false)} onPick={(u) => { setUrl(u); setOpen(false) }} />, document.body)}
    </div>
  )
}
