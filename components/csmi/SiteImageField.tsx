'use client'

import { useRef, useState } from 'react'
import { inputCls } from '@/components/admin/ui'
import { classifyFile } from '@/lib/media/constants'
import { shrinkImage } from '@/lib/media/shrink'
import { imageVariant } from '@/lib/media/urls'
import { sendFile } from '@/components/media/send-file'
import { siteMediaSaveAction, siteMediaSignAction } from '@/app/csmi/(panel)/actions'

/** A picture field for the public site's own pictures (sign-up photo, client logos): upload from the device or paste an address. */
export default function SiteImageField({ name, defaultValue = '', maxLength = 500, label, uploadReady }: { name: string; defaultValue?: string; maxLength?: number; label: string; uploadReady: boolean }) {
  const [url, setUrl] = useState(defaultValue)
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  async function upload(original?: File) {
    if (!original) return
    setNote(null)
    const file = await shrinkImage(original)
    const check = classifyFile(file.name, file.size)
    if (!check.ok) return setNote(check.error)
    if (check.type !== 'image') return setNote('Choose a picture file (JPG, PNG or WebP).')
    try {
      setBusy('Preparing…')
      const signed = await siteMediaSignAction()
      if ('error' in signed) return setNote(signed.error)
      const reply = await sendFile(signed.upload, file, (p) => setBusy(`Uploading… ${p}%`))
      setBusy('Saving…')
      const saved = await siteMediaSaveAction(reply as never)
      if ('error' in saved) return setNote(saved.error)
      setUrl(saved.url)
    } catch (e) { setNote((e as Error).message) } finally { setBusy(null); if (fileRef.current) fileRef.current.value = '' }
  }

  return (
    <span className="block">
      <span className="flex items-center gap-2">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
          {/* eslint-disable-next-line @next/next/no-img-element -- any https picture */}
          {url ? <img src={imageVariant(url, 80)} alt="" className="h-full w-full object-cover" /> : <span className="text-[10px] text-slate-400">none</span>}
        </span>
        <input name={name} value={url} onChange={(e) => setUrl(e.target.value)} maxLength={maxLength} placeholder="https://…" aria-label={label} className={`${inputCls} min-w-0 flex-1`} />
        {uploadReady && (
          <>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" tabIndex={-1} onChange={(e) => upload(e.target.files?.[0])} />
            <button type="button" disabled={!!busy} onClick={() => fileRef.current?.click()} className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-60">{busy ?? 'Upload'}</button>
          </>
        )}
        {url && !busy && <button type="button" onClick={() => setUrl('')} className="shrink-0 px-1 text-sm text-slate-500 underline">Clear</button>}
      </span>
      {note && <span role="alert" className="mt-1 block text-xs text-red-700">{note}</span>}
    </span>
  )
}
