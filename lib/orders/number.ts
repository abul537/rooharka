import type { Prisma } from '@/lib/generated/prisma/client'

/**
 * SAFE ORDER SAVING under a rush (a sale, a viral post): the rules shared by online checkout and counter sales.
 *
 *  1. ORDER NUMBERS: one store's orders take their number one at a time (a short database lock held only until the
 *     order is saved), so two buyers in the same second never both get #1042 and nobody's order has to be redone.
 *     The next number is the highest number so far + 1, counted as a number (so 1000 → 1001 → … → 10000), never by
 *     date, so an order dated in the past can't make the shop hand out a number twice.
 *  2. STOCK LOCKS IN ONE ORDER: items are always counted down sorted by their id. Two orders holding the same two
 *     items in opposite order can then never wait on each other forever (a "deadlock").
 *  3. A BUSY DATABASE IS RETRIED, NOT SHOWN AS AN ERROR: a clash the database reports as temporary is tried again.
 */

export const FIRST_NUMBER = 1001

/** The number after the highest one so far. A shop's first order is #1001. */
export function nextNumberAfter(highest: number | bigint | null | undefined): string {
  const n = Number(highest ?? 0)
  return String(Math.max(Number.isFinite(n) ? n : 0, FIRST_NUMBER - 1) + 1)
}

/** Items in the one fixed order every transaction locks them in. */
export const inLockOrder = <T extends { v: { id: string } }>(lines: T[]): T[] => [...lines].sort((a, b) => (a.v.id < b.v.id ? -1 : a.v.id > b.v.id ? 1 : 0))

/** A clash the database itself calls temporary: a deadlock or a write conflict. Trying again is the correct answer. */
export function isTemporaryClash(e: unknown): boolean {
  const err = e as { code?: string; message?: string; meta?: { code?: string } } | null
  if (!err) return false
  if (err.code === 'P2034' || err.code === '40P01' || err.code === '40001' || err.meta?.code === '40P01' || err.meta?.code === '40001') return true
  return /deadlock detected|could not serialize access/i.test(String(err.message ?? ''))
}

/** Takes this store's order-number turn (released automatically when the transaction ends) and returns the next number. */
export async function takeOrderNumber(tx: Prisma.TransactionClient, storeId: string): Promise<string> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`orders:${storeId}`}))`
  const rows = await tx.$queryRaw<{ n: bigint | null }[]>`SELECT MAX("number"::bigint) AS n FROM "Order" WHERE "storeId" = ${storeId} AND "number" ~ '^[0-9]{1,15}$'`
  return nextNumberAfter(rows[0]?.n)
}
