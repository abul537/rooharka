'use server'

import { adminOrError } from '@/lib/auth/guard'
import { rateLimit } from '@/lib/rate-limit'
import type { SignedUpload, UploadReport } from '@/lib/media/cloudinary'
import { signStoreUpload, storageStatus, type StorageStatus } from '@/lib/media/storage'
import { approveVideo, listStoreMedia, saveThemeUpload, type LibraryItem } from '@/lib/theme/media'

type One = { item: LibraryItem } | { error: string }
const oops = (what: string, e: unknown) => { console.error(`[theme media ${what}]`, e); return { error: 'Something went wrong. Please try again.' } }

/** The store's own pictures or videos, newest first, for the "choose from your library" grid. */
export async function themeMediaListAction(kind: 'IMAGE' | 'VIDEO'): Promise<{ items: LibraryItem[]; storage: StorageStatus } | { error: string }> {
  const g = await adminOrError('settings.edit'); if ('error' in g) return g
  try {
    const [items, storage] = await Promise.all([listStoreMedia(g.admin.storeId, kind === 'VIDEO' ? 'VIDEO' : 'IMAGE'), storageStatus(g.admin.storeId)])
    return { items, storage }
  } catch (e) { return oops('list', e) }
}

/** Step 1 of an upload: a short-lived signature so the browser can send the file straight to storage (own Cloudinary or built-in). */
export async function themeMediaSignAction(type: 'image' | 'video', bytes = 0): Promise<{ upload: SignedUpload } | { error: string }> {
  const g = await adminOrError('settings.edit'); if ('error' in g) return g
  if (type !== 'image' && type !== 'video') return { error: 'Invalid file type.' }
  if (!rateLimit(`theme-media-sign:${g.admin.id}`, 60, 60_000).ok) return { error: 'Too many uploads at once. Please wait a minute.' }
  try { return await signStoreUpload(g.admin.storeId, type, Number.isFinite(bytes) ? bytes : 0) } catch (e) { return oops('sign', e) }
}

/** Step 2: what Cloudinary stored is verified, a video is measured (15 seconds, 10 MB), and the file joins the library. */
export async function themeMediaSaveAction(report: Partial<UploadReport>, seconds: number | null): Promise<One> {
  const g = await adminOrError('settings.edit'); if ('error' in g) return g
  try { return await saveThemeUpload(g.admin.storeId, report ?? {}, typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? seconds : null) } catch (e) { return oops('save', e) }
}

/** Checks a video already in the library before a section may use it. */
export async function themeVideoApproveAction(assetId: string): Promise<One> {
  const g = await adminOrError('settings.edit'); if ('error' in g) return g
  if (!rateLimit(`theme-video-check:${g.admin.id}`, 30, 60_000).ok) return { error: 'Too many checks at once. Please wait a minute.' }
  try { return await approveVideo(g.admin.storeId, String(assetId ?? '')) } catch (e) { return oops('approve', e) }
}
