import { readdirSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  RESERVED_SLUGS, TERMS_VERSION, hashToken, needsApproval, newVerifyToken, parseSignupForm, requestExpiry, signupGate, slugFromName, slugProblem, splitVerifyToken, trialEnd, uniqueSlug,
} from '@/lib/signup/rules'
import { INDUSTRIES, industryLabel, isIndustry } from '@/lib/signup/industries'
import { imageUrl } from '@/lib/signup/settings'
import { DEFAULT_SETTINGS, parseSettingsForm, readSettings } from '@/lib/signup/settings'
import { defaultShopHost, freeAddressSuffix, isPlatformHost, marketingAllowed, platformHosts, platformOrigin, shopOrigin, storeAddress, subdomainOf } from '@/lib/platform-host'
import { alreadyRegisteredMail, approvedMail, escapeHtml, mailConfigured, rejectedMail, sendMail, verifyEmailMail } from '@/lib/mail'

const form = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null })
const good = { storeName: "Ali's Fashion", industry: 'clothing', ownerName: 'Ali Raza', email: 'Ali@Example.PK ', password: 'a long safe passphrase', cityId: '142', phone: '300 1234567', planId: 'plan_12345678', interval: 'MONTHLY', terms: TERMS_VERSION }

// ------------------------------------------------------------------- slugs
test('slugFromName builds a clean web address', () => {
  assert.equal(slugFromName("Ali's Fashion Store!"), 'alis-fashion-store')
  assert.equal(slugFromName('  Café  Delight  '), 'cafe-delight')
  assert.equal(slugFromName('!!!'), '')
  assert.equal(slugFromName('a'.repeat(50)).length, 30)
  assert.ok(!slugFromName('x'.repeat(29) + ' y').endsWith('-'))
})

test('slugProblem: length, shape and reserved words', () => {
  assert.equal(slugProblem('my-shop'), null)
  for (const bad of ['ab', 'a'.repeat(31), 'My-Shop', '-shop', 'shop-', 'my--shop', 'my_shop', 'my shop', 'دکان']) assert.notEqual(slugProblem(bad), null, bad)
  for (const r of ['www', 'admin', 'csmi', 'api', 'login', 'signup', 'support']) assert.match(slugProblem(r)!, /reserved/, r)
  assert.ok(RESERVED_SLUGS.has('rooharka'))
})

test('store address: made from the name, never one already used', async () => {
  const used = new Set(['alis-fashion', 'alis-fashion-2', 'my-store'])
  const taken = async (x: string) => used.has(x)
  assert.equal(await uniqueSlug("Ali's Fashion", taken), 'alis-fashion-3')
  assert.equal(await uniqueSlug('Brand New', taken), 'brand-new')
  assert.equal(await uniqueSlug('دکان', taken), 'my-store-2') // no usable letters
  assert.equal(await uniqueSlug('Shop', taken), 'shop-store') // reserved word
  assert.equal(await uniqueSlug('AB', taken), 'ab-store') // too short
  assert.equal(await uniqueSlug('x'.repeat(60), taken), 'x'.repeat(26))
  // When every numbered address is used, a short random ending still finds a free one.
  const all = async (x: string) => !/-[0-9a-f]{6}$/.test(x)
  assert.match(await uniqueSlug('Busy', all, () => 'abc123'), /^busy-abc123$/)
  for (const n of ["Ali's Fashion", 'دکان', 'Shop', 'AB', 'x'.repeat(60), '---']) assert.equal(slugProblem(await uniqueSlug(n, async () => false)), null, n)
})

test('industries: the 21 choices, "Other" last, saved by key', () => {
  assert.equal(INDUSTRIES.length, 21)
  assert.equal(INDUSTRIES.at(-1)!.key, 'other')
  assert.equal(new Set(INDUSTRIES.map((i) => i.key)).size, 21)
  assert.ok(INDUSTRIES.some((i) => i.label === 'Automobile (Cars & Vehicles)'))
  assert.ok(isIndustry('mobiles') && !isIndustry('') && !isIndustry('toString'))
  assert.equal(industryLabel('jewelry'), 'Jewelry & Watches')
  assert.equal(industryLabel(null), '—')
  assert.equal(industryLabel('gone'), '—')
})

test('sign-up page photo: https pictures only, nothing that could break the page', () => {
  assert.equal(imageUrl(''), '')
  assert.equal(imageUrl('https://images.example.com/shop.jpg'), 'https://images.example.com/shop.jpg')
  for (const bad of ['http://x.com/a.jpg', 'javascript:alert(1)', 'https://x.com/a b.jpg', 'https://x.com/a.jpg")', "https://x.com/'a", 'data:image/png;base64,AAA', 'https://localhost/a.jpg', 'x'.repeat(501)]) assert.equal(imageUrl(bad), null, bad)
  assert.equal(readSettings({ signupImage: 'javascript:alert(1)' }).signupImage, '')
})

// ------------------------------------------------------------------ the form
test('sign-up form: a good form is cleaned and accepted', () => {
  const r = parseSignupForm(form(good))
  assert.ok(r.ok)
  if (r.ok) {
    assert.equal(r.value.email, 'ali@example.pk')
    assert.equal(r.value.phone, '+923001234567')
    assert.equal(r.value.interval, 'MONTHLY')
    assert.equal(r.value.industry, 'clothing')
    assert.equal(r.value.cityId, 142)
    assert.equal(r.value.storeName, "Ali's Fashion")
  }
  // The number may also be typed the long way.
  for (const phone of ['03001234567', '0300 1234567', '+92 300 1234567', '923001234567']) {
    const x = parseSignupForm(form({ ...good, phone }))
    assert.ok(x.ok && x.value.phone === '+923001234567', phone)
  }
  assert.equal(parseSignupForm(form({ ...good, interval: 'YEARLY' })).ok && (parseSignupForm(form({ ...good, interval: 'YEARLY' })) as { ok: true; value: { interval: string } }).value.interval, 'YEARLY')
})

test('sign-up form: every mistake gets its own message and nothing slips through', () => {
  const bad: [Record<string, string>, RegExp][] = [
    [{ ownerName: '' }, /full name/], [{ ownerName: 'A' }, /full name/], [{ ownerName: 'Ali<script>' }, /full name/], [{ ownerName: '12345' }, /full name/],
    [{ email: 'nope' }, /email/], [{ email: 'a@b' }, /email/], [{ email: 'a'.repeat(250) + '@x.pk' }, /email/],
    [{ phone: '12345' }, /mobile/], [{ phone: '0211234567' }, /mobile/],
    [{ storeName: 'x' }, /store name/], [{ storeName: 'a'.repeat(51) }, /store name/], [{ storeName: '<b>x</b>' }, /store name/],
    [{ industry: '' }, /industry/], [{ industry: 'weapons' }, /industry/],
    [{ cityId: '' }, /city/], [{ cityId: '0' }, /city/], [{ cityId: 'Lahore' }, /city/], [{ cityId: '1; drop' }, /city/], [{ cityId: '99999999' }, /city/],
    [{ phone: '' }, /mobile/], [{ phone: '200 1234567' }, /mobile/], [{ phone: '300 123456' }, /mobile/],
    [{ planId: '' }, /plan/], [{ planId: "x'; drop table" }, /plan/],
    [{ password: 'short' }, /8 characters/], [{ password: 'Password123' }, /too common/], [{ password: 'pakistan786' }, /too common/], [{ password: 'aaaaaaaaaaaaaaaa' }, /repetitive/], [{ email: 'alisha@example.pk', password: 'alisha-is-my-name-1' }, /email/],
    [{ terms: '' }, /reload/], [{ terms: 'on' }, /reload/],
  ]
  for (const [patch, re] of bad) {
    const r = parseSignupForm(form({ ...good, ...patch }))
    assert.equal(r.ok, false, JSON.stringify(patch))
    if (!r.ok) assert.match(r.error, re, JSON.stringify(patch))
  }
})

test('sign-up form: a filled honeypot is refused without saying why', () => {
  const r = parseSignupForm(form({ ...good, website: 'http://spam.example' }))
  assert.equal(r.ok, false)
  if (!r.ok) assert.equal(r.error, 'We could not process this request.')
})

// ------------------------------------------------------------------- tokens
test('verify tokens: round trip, only the hash is kept, junk is refused', () => {
  const { token, hash } = newVerifyToken('sr0123456789abcdef')
  const parts = splitVerifyToken(token)
  assert.ok(parts)
  assert.equal(parts!.id, 'sr0123456789abcdef')
  assert.equal(hashToken(parts!.secret), hash)
  assert.notEqual(hash, parts!.secret)
  assert.notEqual(newVerifyToken('sr0123456789abcdef').token, token) // never repeats
  for (const bad of ['', 'abc', 'a.b', `${token}x.`, 'x'.repeat(300), '../../etc.passwd', `sr0123456789abcdef.${'a'.repeat(31)}`, null as never]) assert.equal(splitVerifyToken(bad), null, String(bad))
})

test('dates: requests expire in 24 hours, trials in the chosen days', () => {
  const now = new Date(Date.UTC(2026, 10, 4, 12))
  assert.equal(requestExpiry(now).getTime() - now.getTime(), 24 * 3_600_000)
  assert.equal(trialEnd(now, 14).getTime() - now.getTime(), 14 * 86_400_000)
})

// -------------------------------------------------------------- gatekeeping
test('sign-up gate: closed switch and daily cap', () => {
  assert.equal(signupGate({ signupsOpen: true, dailyCap: 5 }, 4).ok, true)
  const closed = signupGate({ signupsOpen: false, dailyCap: 5 }, 0)
  assert.equal(!closed.ok && /closed/.test(closed.error), true)
  const full = signupGate({ signupsOpen: true, dailyCap: 5 }, 5)
  assert.equal(!full.ok && /tomorrow/.test(full.error), true)
})

test('approval is forced when email cannot be checked', () => {
  assert.equal(needsApproval(true, false), false)
  assert.equal(needsApproval(true, true), true)
  assert.equal(needsApproval(false, false), true)
  assert.equal(needsApproval(false, true), true)
})

// ----------------------------------------------------------------- settings
test('settings: safe defaults (closed) and defensive reading', () => {
  assert.equal(DEFAULT_SETTINGS.signupsOpen, false)
  assert.deepEqual(readSettings(null), DEFAULT_SETTINGS)
  assert.deepEqual(readSettings('garbage'), DEFAULT_SETTINGS)
  const s = readSettings({ signupsOpen: 'yes', trialDays: 999, dailyCap: -1, brandName: '' })
  assert.equal(s.signupsOpen, false) // only a real true counts
  assert.equal(s.trialDays, 14)
  assert.equal(s.dailyCap, 20)
  assert.equal(s.brandName, 'Pakistan Mai Dukaan')
  assert.equal(readSettings({ signupsOpen: true, trialDays: 7 }).trialDays, 7)
})

test('settings form: limits and messages', () => {
  const ok = { brandName: 'Rooharka', trialDays: '14', dailyCap: '20', supportEmail: 'hi@x.pk', supportWhatsapp: '0300 1234567', signupsOpen: 'on' }
  const r = parseSettingsForm(form(ok))
  assert.ok(r.ok)
  if (r.ok) { assert.equal(r.value.signupsOpen, true); assert.equal(r.value.requireApproval, false); assert.equal(r.value.requireShopApproval, false); assert.equal(r.value.supportWhatsapp, '+923001234567') }
  const bad: [Record<string, string>, RegExp][] = [
    [{ trialDays: '-1' }, /Trial days/], [{ trialDays: '91' }, /Trial days/], [{ trialDays: '1e2' }, /Trial days/], [{ trialDays: '' }, /Trial days/],
    [{ dailyCap: '0' }, /daily/], [{ dailyCap: '1001' }, /daily/], [{ brandName: 'x' }, /brand/], [{ supportEmail: 'nope' }, /email/], [{ supportWhatsapp: '123' }, /WhatsApp/],
    [{ paymentInstructions: 'a'.repeat(1001) }, /payment/],
  ]
  for (const [patch, re] of bad) { const x = parseSettingsForm(form({ ...ok, ...patch })); assert.equal(x.ok, false, JSON.stringify(patch)); if (!x.ok) assert.match(x.error, re) }
  assert.equal(parseSettingsForm(form({ ...ok, trialDays: '0' })).ok, true)
})

// ------------------------------------------------------------ platform host
test('platform host: only configured addresses are the platform', () => {
  assert.deepEqual(platformHosts('Rooharka.pk, www.other.com:443 ,'), ['rooharka.pk', 'www.other.com'])
  assert.deepEqual(platformHosts(undefined), [])
  assert.equal(isPlatformHost('rooharka.pk', 'rooharka.pk'), true)
  assert.equal(isPlatformHost('www.rooharka.pk', 'rooharka.pk'), true)
  assert.equal(isPlatformHost('shop.rooharka.pk', 'rooharka.pk'), false)
  assert.equal(isPlatformHost('evil-rooharka.pk', 'rooharka.pk'), false)
  assert.equal(isPlatformHost('rooharka.pk', undefined), false)
  assert.equal(isPlatformHost(null, 'rooharka.pk'), false)
})

test('the public site shows on the platform address, or anywhere in development when none is set, never on a shop address in production', () => {
  assert.equal(marketingAllowed('rooharka.pk', 'rooharka.pk', false), true)
  assert.equal(marketingAllowed('darwaish.pk', 'rooharka.pk', false), false)
  // Developing: your own computer always shows the public site, even with PLATFORM_HOST set to the real address.
  assert.equal(marketingAllowed('localhost', 'rooharka.pk', true), true)
  assert.equal(marketingAllowed('127.0.0.1', 'rooharka.pk', true), true)
  assert.equal(marketingAllowed('shop.localhost', 'rooharka.pk', true), true)
  // ...but a store's real address never does, in development or production, and localhost never does in production.
  assert.equal(marketingAllowed('darwaish.pk', 'rooharka.pk', true), false)
  assert.equal(marketingAllowed('localhost', 'rooharka.pk', false), false)
  assert.equal(marketingAllowed('localhost.evil.pk', 'rooharka.pk', true), false)
  assert.equal(marketingAllowed('localhost', undefined, true), true)
  assert.equal(marketingAllowed('darwaish.pk', undefined, false), false) // production, nothing configured: hidden
})

test('free store addresses: exactly one label under the platform address', () => {
  assert.equal(subdomainOf('ali-store.rooharka.pk', 'rooharka.pk'), 'ali-store')
  for (const h of ['rooharka.pk', 'www.rooharka.pk', 'a.b.rooharka.pk', 'ali.other.pk', '.rooharka.pk', null]) assert.equal(subdomainOf(h, 'rooharka.pk'), null, String(h))
  assert.equal(subdomainOf('ali.rooharka.pk', undefined), null)
  assert.equal(storeAddress('ali', 'rooharka.pk'), 'https://ali.rooharka.pk')
  assert.equal(storeAddress('ali', undefined), null)
  assert.equal(platformOrigin(null, 'rooharka.pk'), 'https://rooharka.pk')
  assert.equal(platformOrigin('localhost:3000', undefined), 'http://localhost:3000')
  assert.equal(platformOrigin('app.example.com', undefined), 'https://app.example.com')
})

test('free store addresses: none on a *.vercel.app platform address (Vercel cannot give it sub-addresses)', () => {
  assert.equal(freeAddressSuffix('rooharka.pk'), 'rooharka.pk')
  assert.equal(freeAddressSuffix('rooharka.vercel.app'), null)
  assert.equal(freeAddressSuffix(undefined), null)
  assert.equal(storeAddress('mppmhk', 'rooharka.vercel.app'), null) // never the dead mppmhk.rooharka.vercel.app
})

test('shared shop address: a real address that is not the platform itself', () => {
  assert.equal(defaultShopHost('mppmhk.vercel.app', 'rooharka.vercel.app'), 'mppmhk.vercel.app')
  assert.equal(defaultShopHost(' MPPMHK.vercel.app ', 'rooharka.vercel.app'), 'mppmhk.vercel.app')
  assert.equal(defaultShopHost('rooharka.vercel.app', 'rooharka.vercel.app'), null) // would send the platform to itself
  assert.equal(defaultShopHost('www.rooharka.vercel.app', 'rooharka.vercel.app'), null)
  assert.equal(defaultShopHost('localhost', 'rooharka.vercel.app'), null)
  assert.equal(defaultShopHost('', 'rooharka.vercel.app'), null)
  assert.equal(defaultShopHost(undefined, 'rooharka.vercel.app'), null)
})

test('shop links: always the shop itself, never the public site and never another store', () => {
  const vercel = { platform: 'rooharka.vercel.app', shop: 'mppmhk.vercel.app', defaultSlug: 'mppmhk' }
  const none: { host: string; isPrimary: boolean }[] = []
  // The first store, opened from the dashboard on the platform address: its own shop address.
  assert.equal(shopOrigin({ slug: 'mppmhk', domains: none, requestHost: 'rooharka.vercel.app' }, vercel), 'https://mppmhk.vercel.app')
  // Its own live domain wins (the primary one first).
  assert.equal(shopOrigin({ slug: 'mppmhk', domains: [{ host: 'a.pk', isPrimary: false }, { host: 'main.pk', isPrimary: true }], requestHost: 'rooharka.vercel.app' }, vercel), 'https://main.pk')
  assert.equal(shopOrigin({ slug: 'mppmhk', domains: [{ host: 'a.pk', isPrimary: false }], requestHost: null }, vercel), 'https://a.pk')
  // Another store without any address: no public link (the shared address shows the first store to customers)...
  assert.equal(shopOrigin({ slug: 'ali', domains: none, requestHost: 'rooharka.vercel.app' }, vercel), null)
  // ...but its owner may preview there: the signed token decides which store a shared address shows.
  assert.equal(shopOrigin({ slug: 'ali', domains: none, requestHost: 'rooharka.vercel.app', preview: true }, vercel), 'https://mppmhk.vercel.app')
  // A platform address with free sub-addresses.
  assert.equal(shopOrigin({ slug: 'ali', domains: none, requestHost: 'rooharka.pk' }, { platform: 'rooharka.pk' }), 'https://ali.rooharka.pk')
  // Platform address set, no shop address anywhere: no link (never the platform's own address, which shows the public site).
  assert.equal(shopOrigin({ slug: 'mppmhk', domains: none, requestHost: 'rooharka.vercel.app' }, { platform: 'rooharka.vercel.app' }), null)
  // Nothing configured: the address in use shows the shop.
  assert.equal(shopOrigin({ slug: 'mppmhk', domains: none, requestHost: 'rooharka-abc.vercel.app' }, {}), 'https://rooharka-abc.vercel.app')
  assert.equal(shopOrigin({ slug: 'mppmhk', domains: none, requestHost: null }, {}), null)
  // Your own computer always stays on your own computer, whatever is configured.
  assert.equal(shopOrigin({ slug: 'mppmhk', domains: [{ host: 'main.pk', isPrimary: true }], requestHost: 'localhost:3000' }, vercel), 'http://localhost:3000')
  // A forged Host header is never turned into a link.
  assert.equal(shopOrigin({ slug: 'mppmhk', domains: none, requestHost: 'evil.pk/"><script>' }, {}), null)
})

test('routing: on the platform address shop pages go to the shop address; / stays the public site', async () => {
  const saved = { p: process.env.PLATFORM_HOST, s: process.env.DEFAULT_STORE_HOST }
  process.env.PLATFORM_HOST = 'rooharka.vercel.app'; process.env.DEFAULT_STORE_HOST = 'mppmhk.vercel.app'
  try {
    const cfg = (await import(`../next.config.ts?case=${Date.now()}`)).default
    const redirects: { source: string; destination: string; permanent: boolean; has: { value: string }[] }[] = await cfg.redirects()
    const rewrites = (await cfg.rewrites()).beforeFiles as { source: string; destination: string; has: { value: string }[] }[]
    const host = (r: { has: { value: string }[] }) => r.has[0].value.replace(/\\/g, '')
    assert.deepEqual(redirects.map(host), ['rooharka.vercel.app', 'rooharka.vercel.app', 'www.rooharka.vercel.app', 'www.rooharka.vercel.app'])
    // "/shop" goes to "/shop" (no trailing slash, no second hop) and "/product/abc" to "/product/abc".
    assert.deepEqual(redirects.slice(0, 2).map((r) => [r.source.replace(/\(.*\)/, '(…)'), r.destination]), [['/:page(…)', 'https://mppmhk.vercel.app/:page'], ['/:page(…)/:rest+', 'https://mppmhk.vercel.app/:page/:rest+']])
    for (const r of redirects) assert.equal(r.permanent, false)
    // Every shop folder is covered, and nothing of the platform (/, /platform, /pricing, /signup, /admin, /csmi, /api).
    const pattern = new RegExp(`^/(${redirects[0].source.match(/\(([^)]+)\)/)![1]})(/.*)?$`)
    const shopFolders = readdirSync('app/(shop)', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    for (const f of shopFolders) assert.ok(pattern.test(`/${f}`) && pattern.test(`/${f}/x`), `shop page /${f} is sent to the shop`)
    for (const p of ['/', '/platform', '/pricing', '/signup', '/terms', '/privacy', '/admin', '/admin/login', '/csmi', '/api/cart', '/shopping', '/sitemap.xml']) assert.ok(!pattern.test(p), `${p} stays on the platform`)
    assert.deepEqual(rewrites.map((r) => [host(r), r.source, r.destination]), [['rooharka.vercel.app', '/', '/platform'], ['www.rooharka.vercel.app', '/', '/platform']])
    // No shop address, or one pointing back at the platform: no redirects at all (never a loop).
    process.env.DEFAULT_STORE_HOST = ''
    assert.deepEqual(await (await import(`../next.config.ts?case=${Date.now()}b`)).default.redirects(), [])
    process.env.DEFAULT_STORE_HOST = 'rooharka.vercel.app'
    assert.deepEqual(await (await import(`../next.config.ts?case=${Date.now()}c`)).default.redirects(), [])
  } finally {
    process.env.PLATFORM_HOST = saved.p; process.env.DEFAULT_STORE_HOST = saved.s
    if (saved.p === undefined) delete process.env.PLATFORM_HOST
    if (saved.s === undefined) delete process.env.DEFAULT_STORE_HOST
  }
})

// --------------------------------------------------------------------- mail
test('mail: configured only with both settings; sending is safe', async () => {
  assert.equal(mailConfigured({}), false)
  assert.equal(mailConfigured({ RESEND_API_KEY: 'key_1234567890' }), false)
  assert.equal(mailConfigured({ RESEND_API_KEY: 'key_1234567890', MAIL_FROM: 'A <a@b.pk>' }), true)
  const env = { RESEND_API_KEY: 'key_SECRET_123456', MAIL_FROM: 'A <a@b.pk>' }
  const mail = verifyEmailMail({ brand: 'B', name: 'Ali', link: 'https://x.pk/v?t=1', hours: 24, to: 'ali@x.pk' })
  const seen: { url: string; auth: string; body: Record<string, unknown> }[] = []
  const ok = (async (url: string, init: RequestInit) => { seen.push({ url, auth: String((init.headers as Record<string, string>).Authorization), body: JSON.parse(String(init.body)) }); return new Response(JSON.stringify({ id: 'e1' }), { status: 200 }) }) as unknown as typeof fetch
  assert.deepEqual(await sendMail(mail, ok, env), { ok: true })
  assert.equal(seen[0].url, 'https://api.resend.com/emails')
  assert.equal(seen[0].auth, 'Bearer key_SECRET_123456')
  assert.deepEqual(seen[0].body.to, ['ali@x.pk'])
  const refused = await sendMail(mail, (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch, env)
  assert.equal(!refused.ok && /refused/.test(refused.error), true)
  const weird = await sendMail(mail, (async () => new Response('not json', { status: 200 })) as unknown as typeof fetch, env)
  assert.equal(weird.ok, false)
  const down = await sendMail(mail, (async () => { throw new Error('boom key_SECRET_123456') }) as unknown as typeof fetch, env)
  assert.equal(!down.ok && !down.error.includes('SECRET'), true) // the key never leaks
  assert.equal((await sendMail({ ...mail, to: 'a@b.pk, c@d.pk' }, ok, env)).ok, false) // no header-injection style recipients
  assert.equal((await sendMail(mail, ok, {})).ok, false)
})

test('email templates escape what people typed', () => {
  assert.equal(escapeHtml(`<a href="x">&'`), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;')
  const evil = '<img src=x onerror=alert(1)>'
  for (const m of [verifyEmailMail({ brand: evil, name: evil, link: 'https://x.pk', hours: 24, to: 'a@b.pk' }), alreadyRegisteredMail({ brand: evil, to: 'a@b.pk', loginUrl: 'https://x.pk' }),
    approvedMail({ brand: evil, name: evil, to: 'a@b.pk', loginUrl: 'https://x.pk', shopUrl: evil }), rejectedMail({ brand: evil, name: evil, to: 'a@b.pk', reason: evil, contact: evil })]) {
    assert.ok(!m.html.includes('<img'), m.subject)
  }
})

// ---------------------------------------------------- billing and lifecycle pieces
import { effectiveInvoiceStatus, intervalOf, periodPrice } from '@/lib/csmi/rules'
import { describePlan, yearlySaving } from '@/lib/signup/plans'

test('plan card text: limits, unlimited, features and saving', () => {
  const d = describePlan({ limits: { products: 100, staff: 1, tagline: 'For new shops', popular: true }, features: ['auto-booking', 'nonsense', 'fraud-check', 'postex'] })
  assert.deepEqual(d.bullets.slice(1, 4), ['Up to 100 products', 'Unlimited orders', '1 staff login']); assert.equal(d.bullets[0], 'Everything in every plan, plus:')
  assert.ok(d.bullets.includes('Automatic courier booking') && d.bullets.includes('Automatic fake-order check'))
  assert.ok(!d.bullets.some((b) => /postex/i.test(b)), 'old service keys are no longer plan features')
  assert.ok(!d.bullets.some((b) => /nonsense/.test(b)))
  assert.equal(d.popular, true)
  assert.equal(describePlan({ limits: null, features: 'oops' }).bullets[1], 'Unlimited products'); assert.match(describePlan({ limits: null, features: [] }).bullets[0], /^Everything to sell online/)
  assert.equal(yearlySaving(3000, 30000), 17)
  assert.equal(yearlySaving(3000, 36000), null)
  assert.equal(yearlySaving(3000, null), null)
})

test('a store that chose yearly is billed yearly after the trial; overdue is shown as soon as the date passes', () => {
  const start = new Date(Date.UTC(2026, 10, 20)), end = new Date(Date.UTC(2027, 10, 20))
  assert.equal(intervalOf(start, end), 'YEARLY')
  assert.equal(periodPrice({ monthlyPrice: 3000, yearlyPrice: 30000 }, 'YEARLY', null), 30000)
  assert.equal(effectiveInvoiceStatus('OPEN', new Date(Date.UTC(2026, 10, 1)), new Date(Date.UTC(2026, 10, 2))), 'OVERDUE')
  assert.equal(effectiveInvoiceStatus('PAID', new Date(Date.UTC(2026, 10, 1)), new Date(Date.UTC(2026, 10, 2))), 'PAID')
})
