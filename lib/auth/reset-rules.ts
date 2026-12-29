import { createHash, timingSafeEqual } from 'node:crypto'

/**
 * FORGOT PASSWORD: the rules (pure, unit-tested). How the link stays safe without a new database table:
 *
 *  - The emailed link carries a SIGNED token (HMAC with a key derived from APP_SECRET, see lib/secrets.ts) holding
 *    the user's id, an expiry (1 hour), and a FINGERPRINT of the user's current password hash.
 *  - Setting a new password changes the hash, so the fingerprint no longer matches: the link works ONCE, and every
 *    older link dies at the same moment. A password changed any other way also kills outstanding links.
 *  - The fingerprint is a short SHA-256 of the hash, so the token reveals nothing about the password itself.
 *  - The link is always built on a TRUSTED address (the platform's own, from PLATFORM_HOST), never on the Host header
 *    a request claims: that blocks "host header poisoning", where an attacker makes the email point to their site.
 */
export const RESET_TTL_SECONDS = 60 * 60
export const RESET_PURPOSE = 'pwreset'

/** A short, one-way fingerprint of the stored password hash. */
export const passwordFingerprint = (passwordHash: string) => createHash('sha256').update(`pwreset|${passwordHash}`).digest('base64url').slice(0, 22)

/** True when the token's fingerprint still matches the account's current password hash (constant-time compare). */
export function fingerprintMatches(tokenFp: unknown, passwordHash: string): boolean {
  if (typeof tokenFp !== 'string' || tokenFp.length !== 22) return false
  const a = Buffer.from(tokenFp), b = Buffer.from(passwordFingerprint(passwordHash))
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * The address the emailed link points to. Production: always the platform's own address (first of PLATFORM_HOST).
 * Development (your computer): the address you are using, but only if it is local (localhost, 127.0.0.1).
 * Null when there is no trusted address: then no link is sent at all.
 */
export function resetLinkBase(o: { platformHost: string | undefined; requestHost: string | null; production: boolean }): string | null {
  const platform = (o.platformHost ?? '').split(',').map((h) => h.trim().toLowerCase().replace(/:\d+$/, '')).find(Boolean)
  if (platform && /^[a-z0-9.-]+$/.test(platform)) return `https://${platform}`
  if (!o.production && o.requestHost && /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(o.requestHost)) return `http://${o.requestHost}`
  return null
}

export const resetLink = (base: string, token: string) => `${base}/admin/reset-password?token=${encodeURIComponent(token)}`

/** Which sign-in page a person goes back to: store staff to the store dashboard, platform staff to CSMI. */
export const loginPathFor = (storeId: string | null) => (storeId ? '/admin/login' : '/csmi/login')

/** The one answer shown after "Send me a link", whatever happened, so nobody can test which emails have accounts. */
export const GENERIC_SENT = 'If an account uses that email, we have sent it a link to choose a new password. The link works once and expires in 1 hour. Check your spam folder too.'
export const LINK_DEAD = 'This link has expired or has already been used. Please ask for a new one.'
