/**
 * VERCEL'S DOMAIN API, as the platform uses it (no database here, so it is tested with a pretend Vercel).
 * Every call has a timeout and its reply is read strictly: anything unexpected counts as "not known", never as success.
 */
import { isApex, type DnsRecord, type HostingCreds, type HostingView } from '@/lib/domains/connect-rules'

const API = 'https://api.vercel.com'
type Fetch = typeof fetch

async function call(c: HostingCreds, method: string, path: string, body?: unknown, f: Fetch = fetch): Promise<{ status: number; json: Record<string, unknown> }> {
  const url = new URL(API + path)
  if (c.teamId) url.searchParams.set('teamId', c.teamId)
  const r = await f(url, {
    method, headers: { Authorization: `Bearer ${c.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000), cache: 'no-store', redirect: 'error',
  })
  const json = (await r.json().catch(() => ({}))) as Record<string, unknown>
  return { status: r.status, json: json && typeof json === 'object' ? json : {} }
}

const project = (c: HostingCreds, domain?: string) => `/v9/projects/${encodeURIComponent(c.projectId)}/domains${domain ? `/${encodeURIComponent(domain)}` : ''}`

/** Checks a connection before it is saved: the token must be able to read the project. */
export async function testHosting(c: HostingCreds, f: Fetch = fetch): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  try {
    const r = await call(c, 'GET', `/v9/projects/${encodeURIComponent(c.projectId)}`, undefined, f)
    if (r.status === 200 && typeof r.json.name === 'string') return { ok: true, name: r.json.name }
    if (r.status === 401 || r.status === 403) return { ok: false, error: 'Vercel refused this token, or the token has no access to this project/team. Create a token for the right team.' }
    if (r.status === 404) return { ok: false, error: 'Vercel did not find that project. Check the project ID (and the team ID).' }
    return { ok: false, error: `Vercel answered with an error (${r.status}). Please try again.` }
  } catch { return { ok: false, error: 'Could not reach Vercel. Please try again.' } }
}

/** Reads the ownership records Vercel asks for ("_vercel" TXT records). */
function readVerification(v: unknown): DnsRecord[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((x) => {
    const o = x as { type?: unknown; domain?: unknown; value?: unknown }
    return o && o.type === 'TXT' && typeof o.domain === 'string' && typeof o.value === 'string' ? [{ type: 'TXT' as const, name: o.domain, value: o.value, why: 'Proves the domain is yours.' }] : []
  })
}

/** First value of Vercel's "recommended" lists ([{ rank, value }]) */
function firstRecommended(v: unknown): string | null {
  if (!Array.isArray(v) || v.length === 0) return null
  const sorted = [...v].sort((a, b) => Number((a as { rank?: number }).rank ?? 9) - Number((b as { rank?: number }).rank ?? 9))
  const val = (sorted[0] as { value?: unknown }).value
  const s = Array.isArray(val) ? val[0] : val
  return typeof s === 'string' && /^[a-z0-9.-]{3,253}$/i.test(s) ? s.replace(/\.$/, '') : null
}

/** Adds the domain to our hosting (and www. for a whole domain, sent on to it). Already there = fine. */
export async function addToHosting(c: HostingCreds, host: string, f: Fetch = fetch): Promise<{ ok: true } | { ok: false; takenElsewhere: boolean; error: string }> {
  const one = async (name: string, redirect?: string) => {
    const r = await call(c, 'POST', `/v10/projects/${encodeURIComponent(c.projectId)}/domains`, redirect ? { name, redirect, redirectStatusCode: 308 } : { name }, f)
    if (r.status === 200 || r.status === 201) return null
    const code = String((r.json.error as { code?: unknown } | undefined)?.code ?? '')
    if (r.status === 409) {
      // Already on THIS project is fine; on another project or account it is not ours to take.
      const mine = await call(c, 'GET', project(c, name), undefined, f)
      return mine.status === 200 ? null : { takenElsewhere: true, error: 'This domain is connected to another website host. Remove it there first, then try again.' }
    }
    console.error('[hosting add]', r.status, code)
    return { takenElsewhere: false, error: r.status === 403 ? 'Our hosting connection is not allowed to add domains. Please tell the platform owner.' : 'We could not add this domain to our hosting just now. Please try again in a minute.' }
  }
  try {
    const main = await one(host)
    if (main) return { ok: false, ...main }
    if (isApex(host)) await one(`www.${host}`, host) // best effort: www. is a convenience
    return { ok: true }
  } catch (e) {
    console.error('[hosting add]', e)
    return { ok: false, takenElsewhere: false, error: 'Could not reach our hosting just now. Please try again in a minute.' }
  }
}

/** How the domain stands on the hosting. Never throws: a failure is reported as "not added". */
export async function inspectHosting(c: HostingCreds, host: string, f: Fetch = fetch): Promise<HostingView> {
  const empty: HostingView = { added: false, verified: false, verification: [], misconfigured: null, target: { a: null, cname: null } }
  try {
    let d = await call(c, 'GET', project(c, host), undefined, f)
    if (d.status === 404) {
      const added = await addToHosting(c, host, f) // e.g. the connection was made after the domain was typed
      if (!added.ok) return { ...empty, takenElsewhere: added.takenElsewhere }
      d = await call(c, 'GET', project(c, host), undefined, f)
    }
    if (d.status !== 200) return empty
    let verified = d.json.verified === true
    let verification = readVerification(d.json.verification)
    if (!verified && verification.length > 0) {
      // Ask the hosting to look for the ownership record now (the owner may just have added it).
      const v = await call(c, 'POST', `${project(c, host)}/verify`, undefined, f)
      if (v.status === 200 && v.json.verified === true) { verified = true; verification = [] }
    }
    const cfg = await call(c, 'GET', `/v6/domains/${encodeURIComponent(host)}/config`, undefined, f)
    const misconfigured = cfg.status === 200 && typeof cfg.json.misconfigured === 'boolean' ? cfg.json.misconfigured : null
    return { added: true, verified, verification, misconfigured, target: { a: firstRecommended(cfg.json.recommendedIPv4), cname: firstRecommended(cfg.json.recommendedCNAME) } }
  } catch (e) {
    console.error('[hosting inspect]', e)
    return empty
  }
}

/** Takes the domain (and its www.) off our hosting. Best effort: logged, never thrown. */
export async function removeFromHosting(c: HostingCreds, host: string, f: Fetch = fetch): Promise<void> {
  for (const name of isApex(host) ? [`www.${host}`, host] : [host]) {
    try {
      const r = await call(c, 'DELETE', project(c, name), undefined, f)
      if (r.status !== 200 && r.status !== 204 && r.status !== 404) console.error('[hosting remove]', name, r.status)
    } catch (e) { console.error('[hosting remove]', name, e) }
  }
}
