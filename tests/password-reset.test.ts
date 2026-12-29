import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fingerprintMatches, loginPathFor, passwordFingerprint, resetLink, resetLinkBase, RESET_PURPOSE, RESET_TTL_SECONDS } from '@/lib/auth/reset-rules'
import { signToken, verifyToken } from '@/lib/secrets'

const HASH = 'scrypt$65536$8$2$c2FsdA==$aGFzaA=='

test('the link dies when the password changes: the fingerprint follows the stored hash', () => {
  const fp = passwordFingerprint(HASH)
  assert.equal(fp.length, 22)
  assert.equal(fingerprintMatches(fp, HASH), true)
  assert.equal(fingerprintMatches(fp, HASH + 'x'), false) // a new password = a new hash = every old link is dead
  assert.equal(fingerprintMatches(undefined, HASH), false)
  assert.equal(fingerprintMatches('short', HASH), false)
  assert.ok(!fp.includes('c2FsdA') && !fp.includes('aGFzaA'), 'the token reveals nothing of the hash')
})

test('reset tokens: signed for this purpose only, and expire after 1 hour', () => {
  const now = Date.UTC(2026, 11, 29, 12)
  const t = signToken(RESET_PURPOSE, { uid: 'u1', fp: passwordFingerprint(HASH) }, RESET_TTL_SECONDS, now)
  assert.equal(verifyToken<{ uid: string }>(RESET_PURPOSE, t, now + 59 * 60_000)?.uid, 'u1')
  assert.equal(verifyToken(RESET_PURPOSE, t, now + 61 * 60_000), null) // expired
  assert.equal(verifyToken('login2fa', t, now), null) // a reset token is not a sign-in token
  const [body, sig] = t.split('.')
  const forged = Buffer.from(JSON.stringify({ uid: 'admin', fp: 'x', exp: 9e9 })).toString('base64url')
  assert.equal(verifyToken(RESET_PURPOSE, `${forged}.${sig}`, now), null) // changing the payload breaks the signature
  assert.ok(body.length > 10)
})

test('the emailed link is built on a trusted address, never on whatever Host a request claims', () => {
  assert.equal(resetLinkBase({ platformHost: 'rooharka.vercel.app', requestHost: 'evil.example', production: true }), 'https://rooharka.vercel.app')
  assert.equal(resetLinkBase({ platformHost: 'Baychlala.pk:443, www.baychlala.pk', requestHost: null, production: true }), 'https://baychlala.pk')
  assert.equal(resetLinkBase({ platformHost: '', requestHost: 'evil.example', production: true }), null) // no trusted address: no link at all
  assert.equal(resetLinkBase({ platformHost: undefined, requestHost: 'localhost:3000', production: false }), 'http://localhost:3000')
  assert.equal(resetLinkBase({ platformHost: undefined, requestHost: 'localhost:3000', production: true }), null)
  assert.equal(resetLinkBase({ platformHost: undefined, requestHost: 'evil.example', production: false }), null)
  assert.equal(resetLink('https://x.pk', 'a.b+c'), 'https://x.pk/admin/reset-password?token=a.b%2Bc')
})

test('after a reset each person goes back to their own sign-in page', () => {
  assert.equal(loginPathFor('store_1'), '/admin/login')
  assert.equal(loginPathFor(null), '/csmi/login')
})

test('the reset code keeps its promises: same answer for every email, email sent after the answer, sessions revoked, single use', () => {
  const src = readFileSync('lib/auth/reset.ts', 'utf8')
  assert.match(src, /after\(async \(\) => \{/) // the slow part (lookup + email) happens after the response
  assert.match(src, /return \{ ok: true, message: GENERIC_SENT \}/)
  assert.match(src, /updateMany\(\{ where: \{ id: user\.id, passwordHash: user\.passwordHash \}/) // compare-and-set: one link, one use
  assert.match(src, /tx\.session\.deleteMany\(\{ where: \{ userId: user\.id \} \}\)/)
  assert.match(src, /failedLogins: 0, lockedUntil: null/)
  assert.match(src, /passwordProblem\(input\.password, user\.email\)/)
})
