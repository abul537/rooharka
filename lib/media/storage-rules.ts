/**
 * Pure rules for the platform's built-in photo and video storage (no database), so every rule is unit-tested.
 * See lib/media/storage.ts for how a store's uploads find their account.
 */
import type { Getter, Parsed } from '@/lib/admin/settings-rules'
import { decryptJson } from '@/lib/secrets'
import { formatBytes as mb } from '@/lib/media/constants'

export type Provider = 'cloudinary' | 'platform'
export type CloudCreds = { cloudName: string; apiKey: string; apiSecret: string }

/** How much each store may keep in built-in storage unless the platform owner sets another amount. */
export const DEFAULT_STORE_MB = 1024

export interface PlatformStorage { creds: CloudCreds | null; perStoreMb: number }

/** Reads the saved row defensively; a damaged or foreign row means "not set up" (never a crash). */
export function readStorageRow(value: unknown, decrypt: (s: string) => unknown = decryptJson): PlatformStorage {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const perStoreMb = typeof v.perStoreMb === 'number' && Number.isInteger(v.perStoreMb) && v.perStoreMb >= 50 && v.perStoreMb <= 100_000 ? v.perStoreMb : DEFAULT_STORE_MB
  let creds: CloudCreds | null = null
  if (typeof v.credentialsEnc === 'string') {
    try {
      const c = decrypt(v.credentialsEnc) as Partial<CloudCreds>
      if (c && typeof c.cloudName === 'string' && typeof c.apiKey === 'string' && typeof c.apiSecret === 'string' && c.cloudName && c.apiKey && c.apiSecret) creds = { cloudName: c.cloudName, apiKey: c.apiKey, apiSecret: c.apiSecret }
    } catch { creds = null } // encrypted with another APP_SECRET: treated as not set up
  }
  return { creds, perStoreMb }
}

/** Is there room for one more file of about `bytes`? An answer the store owner can act on, or null when fine. */
export function roomProblem(place: { usedBytes: number; limitBytes: number | null }, bytes: number): string | null {
  if (place.limitBytes === null || place.usedBytes + bytes <= place.limitBytes) return null
  return `Your photo and video storage is full (${mb(place.usedBytes)} of ${mb(place.limitBytes)} used). Remove photos or videos you no longer need, or connect your own Cloudinary account in Settings for unlimited space.`
}

export const NO_STORAGE = 'Uploading is not available yet. Please paste a link for now, or connect your own Cloudinary account in Settings.'

/**
 * The CSMI form. An empty secret keeps the saved one (it is never shown again), so the owner can change the allowance
 * without retyping it. Ticking "remove" forgets the account (stores then cannot upload; files already uploaded stay).
 */
export function parseStorageForm(g: Getter, hasSaved: boolean): Parsed<{ creds?: CloudCreds | null; perStoreMb: number }> {
  const t = (k: string) => String(g.get(k) ?? '').trim()
  const perStoreMb = /^\d{1,6}$/.test(t('perStoreMb')) ? Number(t('perStoreMb')) : NaN
  if (!(perStoreMb >= 50 && perStoreMb <= 100_000)) return { ok: false, error: 'The storage per store must be a whole number of MB from 50 to 100000.' }
  if (g.get('remove') === 'on') return { ok: true, value: { creds: null, perStoreMb } }
  const cloudName = t('cloudName'), apiKey = t('apiKey'), apiSecret = t('apiSecret')
  if (!cloudName && !apiKey && !apiSecret) return hasSaved ? { ok: true, value: { perStoreMb } } : { ok: false, error: 'Enter the Cloudinary cloud name, API key and API secret.' }
  if (!/^[a-z0-9_-]{2,60}$/i.test(cloudName)) return { ok: false, error: 'The cloud name is the short name at the top of your Cloudinary dashboard (letters, digits, - and _).' }
  if (!/^\d{6,24}$/.test(apiKey)) return { ok: false, error: 'The API key is a long number from Cloudinary (Settings, API Keys).' }
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(apiSecret)) return { ok: false, error: 'Enter the API secret (shown next to the API key in Cloudinary).' }
  return { ok: true, value: { creds: { cloudName, apiKey, apiSecret }, perStoreMb } }
}
