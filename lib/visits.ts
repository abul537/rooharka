/**
 * Counting shop visitors without cookies and without storing anything personal.
 * A visitor is a keyed hash of (store, day, IP address, browser): it is the same for one person during one day,
 * different the next day, different on every store, and cannot be turned back into an IP address.
 */
import { db } from '@/lib/db'
import { pruneErrors } from '@/lib/errors/record'
import { hmacHex } from '@/lib/secrets'
import { VISIT_KEEP_DAYS, pktDay } from '@/lib/admin/insights'

export const visitorKey = (storeId: string, day: string, ip: string, userAgent: string) => hmacHex('visitor', `${storeId}|${day}|${ip}|${userAgent}`).slice(0, 32)

/** One page view (`view` = true) or a "still here" signal that only moves the last-seen time. */
export async function recordVisit(storeId: string, ip: string, userAgent: string, view: boolean, now = new Date()) {
  const day = pktDay(now)
  const key = visitorKey(storeId, day, ip, userAgent)
  await db.visitorDay.upsert({
    where: { storeId_day_visitorKey: { storeId, day, visitorKey: key } },
    create: { storeId, day, visitorKey: key, views: 1, firstAt: now, lastSeenAt: now },
    update: { lastSeenAt: now, ...(view ? { views: { increment: 1 } } : {}) },
  })
}

/**
 * Daily clean-up, so tables that grow with every visit and every login don't grow forever:
 *   visitor and speed rows older than 120 days, unfinished checkouts after 30 days, old error notes,
 *   logins that ended more than a day ago, and phone-code (OTP) rows older than 120 days (CSMI reports look back at most 90).
 * Each step runs on its own: one that fails is noted in the log and never stops the others.
 */
export async function pruneVisits(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - VISIT_KEEP_DAYS * 86_400_000)
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000)
  const steps: [string, () => Promise<unknown>][] = [
    ['errors', () => pruneErrors(now)],
    ['checkout leads', () => db.checkoutLead.deleteMany({ where: { updatedAt: { lt: ago(30) } } })],
    ['speed', () => db.speedDay.deleteMany({ where: { day: { lt: pktDay(cutoff) } } })],
    ['ended logins', () => db.session.deleteMany({ where: { expiresAt: { lt: ago(1) } } })],
    ['phone codes', () => db.phoneVerification.deleteMany({ where: { sentAt: { lt: cutoff } } })],
  ]
  for (const [name, run] of steps) await run().catch((e) => console.warn(`[clean-up] ${name}:`, e instanceof Error ? e.message : e))
  return (await db.visitorDay.deleteMany({ where: { lastSeenAt: { lt: cutoff } } })).count
}
