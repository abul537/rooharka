'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import ActionForm from '@/components/admin/ActionForm'
import { inputCls } from '@/components/admin/ui'
import { classifyFile, formatBytes } from '@/lib/media/constants'
import { sendFile } from '@/components/media/send-file'
import type { StorageStatus } from '@/lib/media/storage'
import { shrinkImage } from '@/lib/media/shrink'
import { imageVariant, videoPoster } from '@/lib/media/urls'
import {
  addExternalMediaAction, altMediaAction, attachUploadedMediaAction, moveMediaAction, primaryMediaAction, removeMediaAction, reorderMediaAction, signMediaUploadAction,
} from '@/app/admin/(panel)/products/[id]/actions'

export interface MediaItem { id: string; isPrimary: boolean; kind: 'IMAGE' | 'VIDEO'; url: string; alt: string }

type Job = { name: string; percent: number; error?: string; done?: boolean }
const btn = 'rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-40'

export default function MediaManager({ productId, items, storage, maxItems, videoMaxMb = 20 }: { productId: string; items: MediaItem[]; storage: StorageStatus; maxItems: number; videoMaxMb?: number }) {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  const [busy, setBusy] = useState(false)
  const [dragFiles, setDragFiles] = useState(false)
  // Drag-and-drop ordering: `order` is what is on screen while dragging; it is saved when the file is dropped.
  const [order, setOrder] = useState<string[] | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [orderNote, setOrderNote] = useState<{ bad: boolean; text: string } | null>(null)
  const shown = order ? order.map((id) => items.find((m) => m.id === id)).filter((m): m is MediaItem => !!m) : items
  const dragOver = (overId: string) => {
    if (!dragId || dragId === overId) return
    const ids = (order ?? items.map((m) => m.id)).filter((id) => id !== dragId)
    ids.splice(ids.indexOf(overId), 0, dragId)
    setOrder(ids)
  }
  async function drop() {
    setDragId(null)
    if (!order || order.join() === items.map((m) => m.id).join()) { setOrder(null); return }
    const r = await reorderMediaAction(productId, order).catch(() => ({ error: 'Could not reach the server.' } as { error?: string; ok?: string }))
    setOrderNote(r?.error ? { bad: true, text: r.error } : { bad: false, text: r?.ok ?? 'Order saved.' })
    router.refresh()
    setOrder(null)
  }
  const patch = (i: number, j: Partial<Job>) => setJobs((all) => all.map((x, k) => (k === i ? { ...x, ...j } : x)))

  async function uploadOne(original: File, i: number) {
    const file = await shrinkImage(original) // a big photo is made light first; anything else passes through unchanged
    const check = classifyFile(file.name, file.size)
    if (!check.ok) return patch(i, { error: check.error })
    if (check.type === 'video' && file.size > videoMaxMb * 1024 * 1024) return patch(i, { error: `${file.name}: videos can be at most ${videoMaxMb} MB on your plan.` })
    try {
      const signed = await signMediaUploadAction(check.type, file.size)
      if ('error' in signed) return patch(i, { error: `${file.name}: ${signed.error}` })
      const reply = await sendFile(signed.upload, file, (percent) => patch(i, { percent }))
      const res = await attachUploadedMediaAction(productId, reply as never)
      if (res?.error) return patch(i, { error: `${file.name}: ${res.error}` })
      patch(i, { percent: 100, done: true })
    } catch (e) {
      patch(i, { error: (e as Error).message })
    }
  }

  async function onPick(files: FileList | null) {
    if (!files || files.length === 0 || busy) return
    const list = [...files].slice(0, Math.max(0, maxItems - items.length))
    if (list.length < files.length) setJobs([{ name: '', percent: 0, error: `Only ${maxItems} photos and videos fit on one product.` }])
    else setJobs(list.map((f) => ({ name: f.name, percent: 0 })))
    setBusy(true)
    for (let i = 0; i < list.length; i++) await uploadOne(list[i], i) // one at a time: gentle on slow connections
    setBusy(false)
    if (fileRef.current) fileRef.current.value = ''
    router.refresh()
  }

  return (
    <div className="space-y-5">
      {items.length === 0 && <p className="text-sm text-slate-500">No photos or videos yet. The first photo you add becomes the main picture.</p>}
      {items.length > 1 && <p className="text-xs text-slate-500">Drag a photo to change the order. The first photo is the main picture customers see.</p>}
      {orderNote && <p role={orderNote.bad ? 'alert' : 'status'} className={`text-sm ${orderNote.bad ? 'text-red-700' : 'text-emerald-700'}`}>{orderNote.text}</p>}
      <ul className="grid sm:grid-cols-2 gap-4">
        {shown.map((m, idx) => {
          const common = (extra: Record<string, string>) => (
            <>
              <input type="hidden" name="productId" value={productId} />
              <input type="hidden" name="linkId" value={m.id} />
              {Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            </>
          )
          const thumb = m.kind === 'IMAGE' ? imageVariant(m.url, 400) : videoPoster(m.url, 400)
          return (
            <li key={m.id} draggable onDragStart={(e) => { setDragId(m.id); e.dataTransfer.effectAllowed = 'move' }} onDragOver={(e) => { e.preventDefault(); dragOver(m.id) }} onDrop={(e) => { e.preventDefault(); void drop() }} onDragEnd={() => { if (dragId) void drop() }}
              className={`rounded-lg border p-3 space-y-2 cursor-grab ${dragId === m.id ? 'border-slate-900 opacity-60' : 'border-slate-200'}`}>
              <div className="relative aspect-video bg-slate-100 rounded overflow-hidden flex items-center justify-center">
                {thumb ? <img src={thumb} alt={m.alt} className="h-full w-full object-cover" loading="lazy" /> : <span className="text-sm text-slate-500">{m.kind === 'VIDEO' ? 'Video' : 'Photo'}</span>}
                {m.kind === 'VIDEO' && <span className="absolute bottom-1 left-1 rounded bg-black/70 text-white text-xs px-1.5">Video</span>}
                {m.isPrimary && <span className="absolute top-1 left-1 rounded bg-amber-600 text-white text-xs px-1.5">Main picture</span>}
              </div>
              <ActionForm action={altMediaAction} className="flex gap-2">
                {common({})}
                <input name="alt" defaultValue={m.alt} maxLength={200} placeholder="Describe it (helps search engines and screen readers)" className={`${inputCls} !py-1`} />
                <button className={btn}>Save</button>
              </ActionForm>
              <div className="flex flex-wrap gap-2">
                <ActionForm action={moveMediaAction}>{common({ dir: 'up' })}<button className={btn} disabled={idx === 0}>↑ Earlier</button></ActionForm>
                <ActionForm action={moveMediaAction}>{common({ dir: 'down' })}<button className={btn} disabled={idx === shown.length - 1}>↓ Later</button></ActionForm>
                {m.kind === 'IMAGE' && !m.isPrimary && <ActionForm action={primaryMediaAction}>{common({})}<button className={btn}>Make main picture</button></ActionForm>}
                <ActionForm action={removeMediaAction} confirm="Remove this file from the product?">{common({})}<button className={`${btn} text-red-700`}>Remove</button></ActionForm>
              </div>
            </li>
          )
        })}
      </ul>

      {items.length < maxItems && (
        <div className="space-y-4 rounded-lg bg-slate-50 p-4">
          {storage.ready ? (
            <div
              onDragOver={(e) => { e.preventDefault(); setDragFiles(true) }} onDragLeave={() => setDragFiles(false)}
              onDrop={(e) => { e.preventDefault(); setDragFiles(false); void onPick(e.dataTransfer.files) }}
              className={`rounded-xl border-2 border-dashed p-5 text-center transition ${dragFiles ? 'border-slate-900 bg-white' : 'border-slate-300'}`}>
              <input ref={fileRef} id={`up-${productId}`} type="file" multiple disabled={busy} onChange={(e) => onPick(e.target.files)} className="sr-only"
                accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime" />
              <label htmlFor={`up-${productId}`} className={`inline-flex cursor-pointer items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 ${busy ? 'pointer-events-none opacity-50' : ''}`}>
                {busy ? 'Uploading…' : 'Upload from your device'}
              </label>
              <p className="mt-2 text-sm text-slate-600">or drag photos and videos here</p>
              <p className="mt-1 text-xs text-slate-500">Photos (JPG, PNG, WebP, GIF) up to 10 MB, videos (MP4) up to {videoMaxMb} MB. You can pick several at once; big photos are made lighter automatically.</p>
              {!storage.own && <p className="mt-2 text-xs text-slate-500">Storage used: {formatBytes(storage.usedBytes)} of {formatBytes(storage.limitBytes)}</p>}
            </div>
          ) : (
            <p className="text-sm text-amber-800">Uploading is not switched on yet. You can paste a link below, or connect your own Cloudinary account in <a className="underline" href="/admin/settings?tab=connections">Settings</a>.</p>
          )}
          {jobs.length > 0 && (
            <ul className="space-y-1 text-sm" aria-live="polite">
              {jobs.map((j, i) => (
                <li key={i} className={j.error ? 'text-red-700' : j.done ? 'text-emerald-700' : 'text-slate-700'}>
                  {j.error ?? `${j.name}: ${j.done ? 'done' : `${j.percent}%`}`}
                </li>
              ))}
            </ul>
          )}
          <ActionForm action={addExternalMediaAction} className="flex flex-col sm:flex-row gap-2 sm:items-start">
            <input type="hidden" name="productId" value={productId} />
            <input name="url" type="url" placeholder="Or paste a link ending in .jpg, .png, .webp, .mp4 …" maxLength={500} className={inputCls} aria-label="Link to a photo or video" />
            <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm shrink-0">Add link</button>
          </ActionForm>
        </div>
      )}
    </div>
  )
}
