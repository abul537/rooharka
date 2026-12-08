/**
 * WHERE A STORE'S UPLOADED PHOTOS AND VIDEOS LIVE.
 *
 *  1. The store's OWN Cloudinary account, when the owner connected one (Settings > Connected services).
 *  2. Otherwise the platform's BUILT-IN storage: one Cloudinary account the platform owner sets up once in CSMI
 *     (Settings > Built-in photo storage). Store owners just press "Upload" and pick a file from their phone or
 *     computer; no account of their own is needed. Each store gets a storage allowance there.
 *
 * Both are Cloudinary, so the same fast path is used: the file goes straight from the browser to Cloudinary with a
 * short-lived signature made here (large videos never pass through our server), Cloudinary's signed reply is
 * verified before anything is saved, and pictures are served resized and in modern formats.
 * Every file records which account holds it (MediaAsset.provider: "cloudinary" = the store's own, "platform" =
 * built-in), so deleting or checking a file always talks to the right account, even if the store later switches.
 */
import { db } from '@/lib/db'
import { getServiceSecrets } from '@/lib/services/store-services'
import { createDestroyRequest, createUploadSignature, verifyUpload, type ResourceType, type SignedUpload, type UploadReport, type Verified } from '@/lib/media/cloudinary'
import { encryptJson } from '@/lib/secrets'
import { DEFAULT_STORE_MB, NO_STORAGE, readStorageRow, roomProblem, type CloudCreds, type PlatformStorage, type Provider } from '@/lib/media/storage-rules'
export { DEFAULT_STORE_MB, NO_STORAGE, roomProblem, type CloudCreds, type PlatformStorage, type Provider }
import { memoAsync } from '@/lib/memo'
import type { Prisma } from '@/lib/generated/prisma/client'

// ------------------------------------------------------------------ built-in storage settings (CSMI)
const KEY = 'media-storage'
const cached = memoAsync(30_000, async () => readStorageRow((await db.platformSetting.findUnique({ where: { key: KEY } }))?.value))
export const getPlatformStorage = (): Promise<PlatformStorage> => cached.get().catch(() => ({ creds: null, perStoreMb: DEFAULT_STORE_MB }))

/** Saves the built-in storage account (the secret is encrypted with APP_SECRET; `creds: undefined` keeps the saved one). */
export async function savePlatformStorage(next: { creds?: CloudCreds | null; perStoreMb: number }) {
  const row = await db.platformSetting.findUnique({ where: { key: KEY } })
  const old = (row?.value && typeof row.value === 'object' ? row.value : {}) as Record<string, unknown>
  const value: Record<string, unknown> = { perStoreMb: next.perStoreMb }
  if (next.creds === undefined) { if (typeof old.credentialsEnc === 'string') value.credentialsEnc = old.credentialsEnc }
  else if (next.creds) value.credentialsEnc = encryptJson(next.creds)
  const json = value as Prisma.InputJsonValue
  await db.platformSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: json }, update: { value: json } })
  cached.clear()
}

// ------------------------------------------------------------------ which account
async function ownCreds(storeId: string): Promise<CloudCreds | null> {
  const s = await getServiceSecrets(storeId, 'cloudinary')
  return s?.enabled ? { cloudName: s.credentials.cloudName, apiKey: s.credentials.apiKey, apiSecret: s.credentials.apiSecret } : null
}

/** The account that holds files of this provider for this store (for checking or deleting them). */
export async function credsFor(storeId: string, provider: string): Promise<CloudCreds | null> {
  if (provider === 'cloudinary') {
    // The store's own account, even if it was switched off later: its old files still have to be cleaned up.
    const s = await getServiceSecrets(storeId, 'cloudinary')
    return s ? { cloudName: s.credentials.cloudName, apiKey: s.credentials.apiKey, apiSecret: s.credentials.apiSecret } : null
  }
  if (provider === 'platform') return (await getPlatformStorage()).creds
  return null
}

export interface UploadPlace { provider: Provider; creds: CloudCreds; usedBytes: number; limitBytes: number | null }

/** Where a NEW upload of this store goes: its own account, else built-in storage, else nowhere (null). */
export async function uploadPlace(storeId: string): Promise<UploadPlace | null> {
  const own = await ownCreds(storeId)
  if (own) return { provider: 'cloudinary', creds: own, usedBytes: 0, limitBytes: null }
  const p = await getPlatformStorage()
  if (!p.creds) return null
  return { provider: 'platform', creds: p.creds, usedBytes: await platformUsage(storeId), limitBytes: p.perStoreMb * 1024 * 1024 }
}

/** Bytes this store keeps in built-in storage. */
export async function platformUsage(storeId: string): Promise<number> {
  const r = await db.mediaAsset.aggregate({ where: { storeId, provider: 'platform' }, _sum: { sizeBytes: true } })
  return r._sum.sizeBytes ?? 0
}

/** What the upload screens tell the owner: can they upload, and into what. */
export type StorageStatus = { ready: false } | { ready: true; own: true } | { ready: true; own: false; usedBytes: number; limitBytes: number }

export async function storageStatus(storeId: string): Promise<StorageStatus> {
  const place = await uploadPlace(storeId)
  if (!place) return { ready: false }
  return place.provider === 'cloudinary' ? { ready: true, own: true } : { ready: true, own: false, usedBytes: place.usedBytes, limitBytes: place.limitBytes ?? 0 }
}


/** Step 1 of an upload: a signature for the right account. `bytes` = the file size the browser reports (checked again later). */
export async function signStoreUpload(storeId: string, type: ResourceType, bytes = 0): Promise<{ upload: SignedUpload } | { error: string }> {
  const place = await uploadPlace(storeId)
  if (!place) return { error: NO_STORAGE }
  const room = roomProblem(place, Math.max(0, bytes))
  if (room) return { error: room }
  return { upload: createUploadSignature(place.creds, storeId, type) }
}

export type StoreVerified = Extract<Verified, { ok: true }> & { provider: Provider }

/**
 * Step 2: checks what the browser reports against the store's own account and then built-in storage (Cloudinary
 * signs its reply with the account's secret, so only a real file in one of them passes), then checks the allowance.
 * A file over the allowance is deleted again and refused.
 */
export async function verifyStoreUpload(storeId: string, report: Partial<UploadReport>): Promise<StoreVerified | { ok: false; error: string }> {
  const [own, platform] = await Promise.all([ownCreds(storeId), getPlatformStorage()])
  const tries: [Provider, CloudCreds | null][] = [['cloudinary', own], ['platform', platform.creds]]
  let last: { ok: false; error: string } = { ok: false, error: NO_STORAGE }
  for (const [provider, creds] of tries) {
    if (!creds || (provider === 'platform' && own && own.cloudName === creds.cloudName && own.apiSecret === creds.apiSecret)) continue
    const v = verifyUpload(report, creds, storeId)
    if (!v.ok) { last = v; continue }
    if (provider === 'platform') {
      const room = roomProblem({ usedBytes: await platformUsage(storeId), limitBytes: platform.perStoreMb * 1024 * 1024 }, v.bytes)
      if (room) { await destroyFiles(storeId, [{ provider, publicId: v.publicId, kind: v.kind }]); return { ok: false, error: `${room} The file was not kept.` } }
    }
    return { ...v, provider }
  }
  return last
}

// ------------------------------------------------------------------ deleting
export interface FileRef { provider: string; publicId: string | null; kind: 'IMAGE' | 'VIDEO' }

/** Removes files from whichever account holds them. Best effort: the database is already right, so failures are only logged. */
export async function destroyFiles(storeId: string, refs: (FileRef | null)[]) {
  const todo = refs.filter((r): r is FileRef => !!r && (r.provider === 'cloudinary' || r.provider === 'platform') && !!r.publicId)
  if (todo.length === 0) return
  await Promise.all(todo.map(async (r) => {
    try {
      const creds = await credsFor(storeId, r.provider)
      if (!creds) return
      const req = createDestroyRequest(creds, r.publicId!, r.kind === 'VIDEO' ? 'video' : 'image')
      await fetch(req.url, { method: 'POST', body: req.body, signal: AbortSignal.timeout(10_000) })
    } catch (e) { console.error('[media destroy]', e) }
  }))
}

// ------------------------------------------------------------------ the platform's own pictures (CSMI)
/** Folder key for pictures of the public site itself (sign-up photo, client logos): not any store's. */
const SITE = 'platform'

/** A signature for uploading a picture of the public site into built-in storage. */
export async function signSiteUpload(): Promise<{ upload: SignedUpload } | { error: string }> {
  const { creds } = await getPlatformStorage()
  if (!creds) return { error: 'Set up built-in photo storage first (CSMI, Services).' }
  return { upload: createUploadSignature(creds, SITE, 'image') }
}

/** Verifies a picture uploaded for the public site and returns its address. */
export async function verifySiteUpload(report: Partial<UploadReport>): Promise<{ url: string } | { error: string }> {
  const { creds } = await getPlatformStorage()
  if (!creds) return { error: 'Built-in photo storage is not set up.' }
  const v = verifyUpload(report, creds, SITE)
  if (!v.ok) return { error: v.error }
  if (v.kind !== 'IMAGE') return { error: 'Choose a picture file.' }
  return { url: v.url }
}
