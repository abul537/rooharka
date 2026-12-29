import { headers } from 'next/headers'
import { after } from 'next/server'
import { db } from '@/lib/db'
import { audit } from '@/lib/audit'
import { hashPassword, passwordProblem } from '@/lib/auth/password'
import { signToken, verifyToken } from '@/lib/secrets'
import { mailConfigured, passwordResetMail, sendMail } from '@/lib/mail'
import { clientIp, rateLimit } from '@/lib/rate-limit'
import { getPlatformSettings } from '@/lib/signup/store'
import { GENERIC_SENT, LINK_DEAD, RESET_PURPOSE, RESET_TTL_SECONDS, fingerprintMatches, loginPathFor, passwordFingerprint, resetLink, resetLinkBase } from '@/lib/auth/reset-rules'

/**
 * FORGOT PASSWORD, the server side (rules and the reasons behind them: lib/auth/reset-rules.ts).
 *  1. requestPasswordReset: always answers the same, at the same speed. The email (if any) is prepared and sent AFTER
 *     the answer has gone (`after`), so the response time cannot reveal whether an account exists.
 *  2. readResetLink: is this link still good? Opening it changes nothing (an email scanner cannot use it up).
 *  3. completePasswordReset: sets the new password, unlocks the account, signs the person out everywhere, audits.
 * Two-step sign-in stays on: after a reset, signing in still asks for the authenticator code.
 */
type Result = { ok: true; message: string } | { ok: false; error: string }

export async function requestPasswordReset(emailRaw: string): Promise<Result> {
  const h = await headers()
  const ip = clientIp(h)
  const email = emailRaw.trim().toLowerCase().slice(0, 254)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Please enter the email address you sign in with.' }
  if (!rateLimit(`pwreset-ip:${ip}`, 5, 15 * 60_000).ok) return { ok: false, error: 'Too many requests from this connection. Please wait 15 minutes and try again.' }
  // Per email: at most 3 links an hour (silently: the answer stays the same, so this cannot be used to probe accounts).
  const allowed = rateLimit(`pwreset-email:${email}`, 3, 60 * 60_000).ok
  const base = resetLinkBase({ platformHost: process.env.PLATFORM_HOST, requestHost: h.get('host'), production: process.env.NODE_ENV === 'production' })

  after(async () => {
    if (!allowed) return
    if (!base || !mailConfigured()) { console.warn('[password reset] not sent: ' + (!base ? 'PLATFORM_HOST is not set' : 'email is not set up (RESEND_API_KEY, MAIL_FROM)')); return }
    const user = await db.user.findUnique({ where: { email }, select: { id: true, name: true, email: true, isActive: true, storeId: true, passwordHash: true } })
    if (!user || !user.isActive) return
    const token = signToken(RESET_PURPOSE, { uid: user.id, fp: passwordFingerprint(user.passwordHash) }, RESET_TTL_SECONDS)
    const brand = (await getPlatformSettings()).brandName
    const sent = await sendMail(passwordResetMail({ brand, name: user.name, to: user.email, link: resetLink(base, token), minutes: RESET_TTL_SECONDS / 60 }))
    if (!sent.ok) console.error('[password reset] email failed:', sent.error)
    await audit({ storeId: user.storeId, userId: user.id, action: 'auth.password_reset_requested', entity: 'User', entityId: user.id, after: { ip, sent: sent.ok } })
  })
  return { ok: true, message: GENERIC_SENT }
}

/** The account a link belongs to, while the link is still good; otherwise null. */
async function userForToken(token: string | undefined | null) {
  const payload = verifyToken<{ uid: string; fp: string }>(RESET_PURPOSE, token)
  if (!payload || typeof payload.uid !== 'string') return null
  const user = await db.user.findUnique({ where: { id: payload.uid }, select: { id: true, email: true, isActive: true, storeId: true, passwordHash: true } })
  if (!user || !user.isActive || !fingerprintMatches(payload.fp, user.passwordHash)) return null
  return user
}

/** For the reset page: is the link good, and which email is it for (shown so the person knows which account). */
export async function readResetLink(token: string | undefined | null): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  const user = await userForToken(token)
  return user ? { ok: true, email: user.email } : { ok: false, error: LINK_DEAD }
}

export async function completePasswordReset(input: { token: string; password: string; confirm: string }): Promise<{ ok: true; loginPath: string } | { ok: false; error: string; dead?: boolean }> {
  const ip = clientIp(await headers())
  if (!rateLimit(`pwreset-set:${ip}`, 10, 15 * 60_000).ok) return { ok: false, error: 'Too many attempts. Please wait 15 minutes and try again.' }
  const user = await userForToken(input.token)
  if (!user) return { ok: false, error: LINK_DEAD, dead: true }
  if (input.password !== input.confirm) return { ok: false, error: 'The two passwords do not match.' }
  const problem = passwordProblem(input.password, user.email)
  if (problem) return { ok: false, error: problem }

  const passwordHash = await hashPassword(input.password)
  // Compare-and-set on the OLD hash: if two tabs submit the same link at once, only the first one wins.
  const changed = await db.$transaction(async (tx) => {
    const r = await tx.user.updateMany({ where: { id: user.id, passwordHash: user.passwordHash }, data: { passwordHash, failedLogins: 0, lockedUntil: null } })
    if (r.count === 1) await tx.session.deleteMany({ where: { userId: user.id } }) // every browser signed in as this person is signed out
    return r.count === 1
  })
  if (!changed) return { ok: false, error: LINK_DEAD, dead: true }
  await audit({ storeId: user.storeId, userId: user.id, action: 'auth.password_reset', entity: 'User', entityId: user.id, after: { ip } })
  return { ok: true, loginPath: loginPathFor(user.storeId) }
}
