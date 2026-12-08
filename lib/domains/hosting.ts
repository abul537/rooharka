/**
 * TALKING TO THE HOSTING (Vercel) about store domains: add a domain to our project, ask how it stands, remove it.
 * The platform owner connects this once in CSMI (an access token, stored encrypted). Without it, domains still work,
 * but the platform owner adds each one in Vercel by hand and switches it live in CSMI.
 */
import { db } from '@/lib/db'
import { encryptJson } from '@/lib/secrets'
import { memoAsync } from '@/lib/memo'
import type { Prisma } from '@/lib/generated/prisma/client'
import { readHostingRow, type HostingCreds } from '@/lib/domains/connect-rules'
export { addToHosting, inspectHosting, removeFromHosting, testHosting } from '@/lib/domains/vercel'

const KEY = 'hosting'

const cached = memoAsync(30_000, async () => readHostingRow((await db.platformSetting.findUnique({ where: { key: KEY } }))?.value))
export const getHosting = (): Promise<HostingCreds | null> => cached.get().catch(() => null)

export async function saveHosting(creds: HostingCreds | null) {
  const value = (creds ? { credentialsEnc: encryptJson(creds) } : {}) as Prisma.InputJsonValue
  await db.platformSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } })
  cached.clear()
}

