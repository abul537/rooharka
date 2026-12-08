/**
 * CONNECTING A STORE OWNER'S OWN DOMAIN: pure rules (no network, no database), so every rule is unit-tested.
 *
 * How it works, as on Shopify and other hosted shop platforms:
 *  1. The owner types their domain (yourshop.pk) in their dashboard.
 *  2. We add it to our hosting (Vercel) automatically, then show the exact DNS records to create where they bought it.
 *  3. They press "Check" (it is also checked every time the page opens). When the domain points at us and the hosting
 *     confirms it, the shop goes live on it. The secure padlock (https) is issued by the hosting automatically.
 * Only someone who controls the domain's DNS can finish step 3, so nobody can take a domain that is not theirs.
 */
import type { Getter, Parsed } from '@/lib/admin/settings-rules'
import { decryptJson } from '@/lib/secrets'

/** The hosting's standard targets (used when the hosting does not name more specific ones). */
export const DEFAULT_A = '76.76.21.21'
export const DEFAULT_CNAME = 'cname.vercel-dns.com'

/** Endings that are sold as one unit: "shop.com.pk" is a whole domain, not a sub-address of "com.pk". */
const MULTI_PART = new Set([
  'com.pk', 'net.pk', 'org.pk', 'edu.pk', 'gov.pk', 'web.pk', 'biz.pk', 'fam.pk', 'info.pk', 'gok.pk', 'gop.pk', 'gos.pk', 'gob.pk', 'gkp.pk',
  'co.uk', 'org.uk', 'me.uk', 'com.au', 'net.au', 'co.in', 'net.in', 'org.in', 'co.ae', 'com.sa', 'com.tr', 'co.za', 'com.my', 'com.bd',
])

/** The part someone buys ("shop.com.pk", "shop.pk") and the sub-address in front of it ("" or "store"). */
export function splitDomain(host: string): { apex: string; sub: string } {
  const labels = host.split('.')
  const n = MULTI_PART.has(labels.slice(-2).join('.')) ? 3 : 2
  return { apex: labels.slice(-n).join('.'), sub: labels.slice(0, -n).join('.') }
}

/** The domain itself (not a sub-address like store.yourshop.pk): it also gets www. */
export const isApex = (host: string) => splitDomain(host).sub === ''

export interface DnsRecord { type: 'A' | 'CNAME' | 'TXT'; name: string; value: string; why: string }

/**
 * The records the owner creates at the company they bought the domain from. `name` is what such panels call the
 * "Host" / "Name" field ("@" = the domain itself).
 */
export function dnsRecords(host: string, target: { a?: string | null; cname?: string | null } = {}): DnsRecord[] {
  const a = target.a || DEFAULT_A, cname = (target.cname || DEFAULT_CNAME).replace(/\.$/, '')
  const { sub } = splitDomain(host)
  if (!sub) return [
    { type: 'A', name: '@', value: a, why: 'Points your domain at your shop.' },
    { type: 'CNAME', name: 'www', value: cname, why: 'So www.' + host + ' opens your shop too.' },
  ]
  return [{ type: 'CNAME', name: sub, value: cname, why: `Points ${host} at your shop.` }]
}

/** What the hosting reports about one domain (see lib/domains/hosting.ts). */
export interface HostingView {
  /** It is on our hosting project. */
  added: boolean
  /** The hosting accepts it as ours (no ownership record needed, or the record was found). */
  verified: boolean
  /** Ownership records the hosting still wants (when the domain was used on another hosting account before). */
  verification: DnsRecord[]
  /** null = the hosting did not say. */
  misconfigured: boolean | null
  target: { a: string | null; cname: string | null }
  /** It is used by someone else's hosting project and cannot be added. */
  takenElsewhere?: boolean
}

/** Where the domain points right now (public DNS). */
export interface DnsView { a: string[]; cname: string[] }

export type ConnectState =
  | { state: 'LIVE'; label: string; detail: string; warn?: string }
  | { state: 'READY'; label: string; detail: string }
  | { state: 'NEEDS_DNS' | 'NEEDS_OWNERSHIP'; label: string; detail: string; records: DnsRecord[] }
  | { state: 'WAITING_PLATFORM' | 'TAKEN' | 'UNKNOWN'; label: string; detail: string }

/** Does public DNS already point this host at the hosting? (Used when the hosting cannot be asked.) */
export function dnsPointsHere(host: string, dns: DnsView, target: { a?: string | null; cname?: string | null } = {}): boolean {
  const a = target.a || DEFAULT_A
  const cname = (target.cname || DEFAULT_CNAME).replace(/\.$/, '').toLowerCase()
  const cn = dns.cname.map((c) => c.replace(/\.$/, '').toLowerCase())
  return dns.a.includes(a) || cn.some((c) => c === cname || /(^|\.)vercel-dns(-\d+)?\.com$/.test(c))
}

/**
 * The single answer the owner sees for one domain. `live` = the shop already opens on it.
 * With the hosting connected, the hosting's own verdict decides; without it, public DNS is checked and the platform
 * owner finishes the connection by hand (CSMI).
 */
export function connectState(host: string, live: boolean, hosting: HostingView | null, dns: DnsView): ConnectState {
  const records = dnsRecords(host, hosting?.target ?? {})
  if (live) {
    const broken = hosting ? hosting.misconfigured === true : !dnsPointsHere(host, dns)
    return { state: 'LIVE', label: 'Live', detail: `Your shop opens at https://${host}`, ...(broken ? { warn: 'The DNS records no longer point at your shop, so visitors may not reach it. Check them at the company you bought the domain from.' } : {}) }
  }
  if (hosting?.takenElsewhere) return { state: 'TAKEN', label: 'Used elsewhere', detail: 'This domain is connected to another website host. Remove it there first (or contact us), then press Check again.' }
  if (hosting && !hosting.added) return { state: 'UNKNOWN', label: 'Not connected yet', detail: 'We could not add this domain to our hosting just now. Press Check again in a minute.' }
  if (hosting && !hosting.verified && hosting.verification.length > 0) {
    // DNS panels want the name relative to the domain bought ("_vercel"), not the full name ("_vercel.shop.pk").
    const { apex } = splitDomain(host)
    const records = hosting.verification.map((r) => ({ ...r, name: r.name === apex ? '@' : r.name.endsWith(`.${apex}`) ? r.name.slice(0, -apex.length - 1) : r.name }))
    return { state: 'NEEDS_OWNERSHIP', label: 'Confirm ownership', detail: 'This domain was used on another website before. Add this record to prove it is yours, then press Check.', records }
  }
  const pointed = hosting ? hosting.misconfigured === false : dnsPointsHere(host, dns)
  if (!pointed) return { state: 'NEEDS_DNS', label: 'Waiting for DNS records', detail: 'Add these records where you bought the domain, then press Check. Changes usually show within an hour (sometimes up to 48 hours).', records }
  if (!hosting) return { state: 'WAITING_PLATFORM', label: 'Almost there', detail: 'Your DNS records are right. We are finishing the connection on our side; your shop will open on this domain shortly.' }
  return { state: 'READY', label: 'Ready', detail: 'Everything is in place. Your shop is going live on this domain.' }
}

// ------------------------------------------------------------------ the hosting connection (CSMI)
export type HostingCreds = { token: string; projectId: string; teamId: string }

export function readHostingRow(value: unknown, decrypt: (s: string) => unknown = decryptJson): HostingCreds | null {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  if (typeof v.credentialsEnc !== 'string') return null
  try {
    const c = decrypt(v.credentialsEnc) as Partial<HostingCreds>
    return c && typeof c.token === 'string' && c.token && typeof c.projectId === 'string' && c.projectId ? { token: c.token, projectId: c.projectId, teamId: typeof c.teamId === 'string' ? c.teamId : '' } : null
  } catch { return null }
}

/** The CSMI form. An empty token keeps the saved one; "remove" forgets the connection. */
export function parseHostingForm(g: Getter, saved: HostingCreds | null): Parsed<HostingCreds | null> {
  const t = (k: string) => String(g.get(k) ?? '').trim()
  if (g.get('remove') === 'on') return { ok: true, value: null }
  const token = t('token') || saved?.token || ''
  const projectId = t('projectId'), teamId = t('teamId')
  if (!token) return { ok: false, error: 'Paste an access token from your Vercel account (Account Settings, Tokens).' }
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return { ok: false, error: 'That access token does not look right. Copy it again from Vercel.' }
  if (!/^prj_[A-Za-z0-9]{10,60}$/.test(projectId)) return { ok: false, error: 'The project ID starts with prj_ (Vercel, your project, Settings, General).' }
  if (teamId && !/^team_[A-Za-z0-9]{10,60}$/.test(teamId)) return { ok: false, error: 'The team ID starts with team_ (Vercel, Team Settings, General). Leave it empty for a personal account.' }
  return { ok: true, value: { token, projectId, teamId } }
}
