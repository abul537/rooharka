/**
 * A STORE'S OWN DOMAINS: add, check, make main, remove. Used by the store owner's dashboard (Domains page) and by CSMI.
 * Every query names the store, so one store can never touch another store's domain.
 */
import { db } from '@/lib/db'
import { CsmiError } from '@/lib/csmi/manage-error'
import { MAX_DOMAINS_PER_STORE, parseDomainInput } from '@/lib/domains'
import { lookupDomain } from '@/lib/dns-check'
import { hasFeature } from '@/lib/plans/access'
import { invalidateStore } from '@/lib/cache'
import { addToHosting, getHosting, inspectHosting, removeFromHosting } from '@/lib/domains/hosting'
import { connectState, type ConnectState } from '@/lib/domains/connect-rules'

/** A claim nobody finished (DNS never pointed here) stops blocking the domain after this long. */
export const STALE_CLAIM_HOURS = 72

const isUnique = (e: unknown) => typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002'

export interface DomainRow { id: string; host: string; isPrimary: boolean; live: boolean; status: ConnectState }

/**
 * The store's domains with their current state. Opening the page IS a check: a domain whose records are right goes
 * live here, without the owner having to do anything else.
 */
export async function listDomains(storeId: string): Promise<DomainRow[]> {
  const [rows, hosting] = await Promise.all([db.storeDomain.findMany({ where: { storeId }, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] }), getHosting()])
  const out = await Promise.all(rows.map(async (d) => {
    const [view, dns] = await Promise.all([hosting ? inspectHosting(hosting, d.host) : Promise.resolve(null), lookupDomain(d.host)])
    let live = !!d.verifiedAt
    let status = connectState(d.host, live, view, dns)
    if (status.state === 'READY') {
      await db.storeDomain.updateMany({ where: { id: d.id, storeId, verifiedAt: null }, data: { verifiedAt: new Date() } })
      live = true
      status = connectState(d.host, true, view, dns)
    }
    return { id: d.id, host: d.host, isPrimary: d.isPrimary, live, status }
  }))
  if (out.some((d, i) => d.live && !rows[i].verifiedAt)) await invalidateStore(storeId) // a new live domain: forget cached host lookups
  return out
}

/** Adds a domain for the store (and to our hosting, when connected). */
export async function addDomain(storeId: string, raw: string): Promise<{ id: string; host: string }> {
  const p = parseDomainInput(raw)
  if (!p.ok) throw new CsmiError(p.error)
  const host = p.host.startsWith('www.') ? p.host.slice(4) : p.host // www. is added with the domain automatically
  if (!(await hasFeature(storeId, 'custom-domain'))) throw new CsmiError('Your plan does not include your own domain. Move to Pro to connect one.')
  const count = await db.storeDomain.count({ where: { storeId } })
  if (count >= MAX_DOMAINS_PER_STORE) throw new CsmiError(`A store can have at most ${MAX_DOMAINS_PER_STORE} domains.`)

  // Someone else typed this domain but never pointed it here: after a while their claim stops blocking the real owner.
  const other = await db.storeDomain.findUnique({ where: { host }, select: { id: true, storeId: true, verifiedAt: true, createdAt: true } })
  if (other && other.storeId === storeId) throw new CsmiError('This domain is already on your list.')
  if (other && (other.verifiedAt || Date.now() - other.createdAt.getTime() < STALE_CLAIM_HOURS * 3_600_000)) throw new CsmiError('This domain is already connected to another shop. If it is yours, contact us.')
  if (other) await db.storeDomain.deleteMany({ where: { id: other.id, verifiedAt: null } })

  let row: { id: string }
  try {
    row = await db.storeDomain.create({ data: { storeId, host, isPrimary: count === 0 }, select: { id: true } })
  } catch (e) {
    if (isUnique(e)) throw new CsmiError('This domain is already connected to another shop.')
    throw e
  }
  const hosting = await getHosting()
  if (hosting) {
    const r = await addToHosting(hosting, host)
    if (!r.ok && r.takenElsewhere) { await db.storeDomain.delete({ where: { id: row.id } }); throw new CsmiError(r.error) }
    // Any other hosting hiccup: the domain stays on the list and is added again at the next check.
  }
  return { id: row.id, host }
}

/** The domain customers are sent to and that links use. Only a live domain can be the main one. */
export async function setPrimaryDomain(storeId: string, id: string) {
  const d = await db.storeDomain.findFirst({ where: { id, storeId }, select: { id: true, verifiedAt: true } })
  if (!d) throw new CsmiError('Domain not found.')
  if (!d.verifiedAt) throw new CsmiError('Only a live domain can be your main domain.')
  await db.$transaction([
    db.storeDomain.updateMany({ where: { storeId, isPrimary: true }, data: { isPrimary: false } }),
    db.storeDomain.updateMany({ where: { id, storeId }, data: { isPrimary: true } }),
  ])
  await invalidateStore(storeId)
}

/** Removes a domain from the store and from our hosting. Another domain becomes main if needed. */
export async function removeDomain(storeId: string, id: string): Promise<string> {
  const row = await db.storeDomain.findFirst({ where: { id, storeId }, select: { id: true, host: true, isPrimary: true } })
  if (!row) throw new CsmiError('Domain not found.')
  await db.$transaction(async (tx) => {
    await tx.storeDomain.delete({ where: { id: row.id } })
    if (row.isPrimary) {
      const next = await tx.storeDomain.findFirst({ where: { storeId }, orderBy: [{ verifiedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'asc' }], select: { id: true } })
      if (next) await tx.storeDomain.update({ where: { id: next.id }, data: { isPrimary: true } })
    }
  })
  const hosting = await getHosting()
  if (hosting) await removeFromHosting(hosting, row.host)
  await invalidateStore(storeId)
  return row.host
}
