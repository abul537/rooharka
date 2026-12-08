import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DEFAULT_A, DEFAULT_CNAME, connectState, dnsPointsHere, dnsRecords, isApex, parseHostingForm, readHostingRow, splitDomain, type HostingView } from '@/lib/domains/connect-rules'
import { addToHosting, inspectHosting, removeFromHosting, testHosting } from '@/lib/domains/vercel'
import { encryptJson } from '@/lib/secrets'

const form = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null })
const creds = { token: 'vercel_token_abcdefghijklmnop', projectId: 'prj_cBJ816Y4gTxLHy6cE7EY', teamId: 'team_gaM9NrBuIbjKHlWdsC3q' }

test('domain parts: what was bought, and the sub-address in front of it', () => {
  assert.deepEqual(splitDomain('darwaish.pk'), { apex: 'darwaish.pk', sub: '' })
  assert.deepEqual(splitDomain('darwaish.com.pk'), { apex: 'darwaish.com.pk', sub: '' }) // .com.pk is sold as one ending
  assert.deepEqual(splitDomain('shop.darwaish.com.pk'), { apex: 'darwaish.com.pk', sub: 'shop' })
  assert.deepEqual(splitDomain('a.b.example.com'), { apex: 'example.com', sub: 'a.b' })
  assert.ok(isApex('ali.store') && !isApex('www.ali.store'))
})

test('DNS records: the whole domain gets A + www; a sub-address gets one CNAME', () => {
  assert.deepEqual(dnsRecords('darwaish.pk').map((r) => [r.type, r.name, r.value]), [['A', '@', DEFAULT_A], ['CNAME', 'www', DEFAULT_CNAME]])
  assert.deepEqual(dnsRecords('shop.darwaish.pk').map((r) => [r.type, r.name, r.value]), [['CNAME', 'shop', DEFAULT_CNAME]])
  assert.deepEqual(dnsRecords('darwaish.pk', { a: '216.198.79.1', cname: 'abc.vercel-dns-017.com.' }).map((r) => r.value), ['216.198.79.1', 'abc.vercel-dns-017.com']) // the hosting's own advice wins
})

test('DNS check without the hosting: pointing at us is recognised, anything else is not', () => {
  assert.ok(dnsPointsHere('x.pk', { a: [DEFAULT_A], cname: [] }))
  assert.ok(dnsPointsHere('shop.x.pk', { a: [], cname: ['cname.vercel-dns.com.'] }))
  assert.ok(dnsPointsHere('shop.x.pk', { a: [], cname: ['d1e2.vercel-dns-017.com'] }))
  assert.ok(!dnsPointsHere('x.pk', { a: ['1.2.3.4'], cname: [] }))
  assert.ok(!dnsPointsHere('x.pk', { a: [], cname: ['vercel-dns.com.evil.pk'] }))
})

test('the one answer the owner sees for each domain', () => {
  const view = (o: Partial<HostingView>): HostingView => ({ added: true, verified: true, verification: [], misconfigured: false, target: { a: null, cname: null }, ...o })
  const none = { a: [], cname: [] }
  assert.equal(connectState('x.pk', false, view({}), none).state, 'READY') // the hosting says all is right: goes live
  const dns = connectState('x.pk', false, view({ misconfigured: true }), none)
  assert.equal(dns.state, 'NEEDS_DNS'); assert.ok('records' in dns && dns.records.length === 2)
  const own = connectState('x.pk', false, view({ verified: false, verification: [{ type: 'TXT', name: '_vercel.x.pk', value: 'vc-domain-verify=x.pk,abc', why: '' }] }), none)
  assert.equal(own.state, 'NEEDS_OWNERSHIP'); assert.ok('records' in own && own.records[0].type === 'TXT' && own.records[0].name === '_vercel', 'short name, as DNS panels want it')
  assert.equal(connectState('x.pk', false, view({ added: false, takenElsewhere: true }), none).state, 'TAKEN')
  assert.equal(connectState('x.pk', false, view({ added: false }), none).state, 'UNKNOWN')
  // Without the hosting connection: DNS decides "almost there", the platform owner finishes.
  assert.equal(connectState('x.pk', false, null, { a: [DEFAULT_A], cname: [] }).state, 'WAITING_PLATFORM')
  assert.equal(connectState('x.pk', false, null, none).state, 'NEEDS_DNS')
  // Live stays live; a broken record afterwards is a warning, not an outage of the switch.
  const live = connectState('x.pk', true, view({ misconfigured: true }), none)
  assert.ok(live.state === 'LIVE' && !!live.warn)
  const fine = connectState('x.pk', true, view({}), none)
  assert.ok(fine.state === 'LIVE' && !fine.warn)
})

test('hosting connection settings: checked, the token only ever stored encrypted', () => {
  assert.equal(readHostingRow(null), null)
  assert.equal(readHostingRow({ credentialsEnc: 'garbage' }), null)
  assert.deepEqual(readHostingRow({ credentialsEnc: encryptJson(creds) }), creds)
  assert.deepEqual(parseHostingForm(form({ token: creds.token, projectId: creds.projectId, teamId: creds.teamId }), null), { ok: true, value: creds })
  assert.deepEqual(parseHostingForm(form({ projectId: creds.projectId, teamId: '' }), creds), { ok: true, value: { ...creds, teamId: '' } }) // empty token keeps the saved one
  assert.deepEqual(parseHostingForm(form({ remove: 'on' }), creds), { ok: true, value: null })
  for (const [patch, re] of [[{ token: '' }, /access token/], [{ token: 'short' }, /does not look right/], [{ projectId: 'abc' }, /prj_/], [{ teamId: 'team' }, /team_/]] as const) {
    const r = parseHostingForm(form({ token: creds.token, projectId: creds.projectId, teamId: creds.teamId, ...patch }), null)
    assert.equal(r.ok, false); if (!r.ok) assert.match(r.error, re)
  }
})

/** A pretend Vercel: answers by "METHOD path" and records what was asked. */
function fakeVercel(routes: Record<string, [number, unknown]>) {
  const seen: { method: string; path: string; team: string | null; auth: string; body: unknown }[] = []
  const f = (async (u: URL | string, init: RequestInit) => {
    const url = new URL(String(u)); const key = `${init.method} ${url.pathname}`
    seen.push({ method: String(init.method), path: url.pathname, team: url.searchParams.get('teamId'), auth: String((init.headers as Record<string, string>).Authorization), body: init.body ? JSON.parse(String(init.body)) : null })
    const [status, body] = routes[key] ?? [404, { error: { code: 'not_found' } }]
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { f, seen }
}

test('hosting: a new domain is added with its www., on the right project and team', async () => {
  const v = fakeVercel({ 'POST /v10/projects/prj_cBJ816Y4gTxLHy6cE7EY/domains': [200, { name: 'x.pk', verified: true }] })
  assert.deepEqual(await addToHosting(creds, 'x.pk', v.f), { ok: true })
  assert.deepEqual(v.seen.map((s) => s.body), [{ name: 'x.pk' }, { name: 'www.x.pk', redirect: 'x.pk', redirectStatusCode: 308 }])
  assert.ok(v.seen.every((s) => s.team === creds.teamId && s.auth === `Bearer ${creds.token}`))
})

test('hosting: a domain on someone else’s project is refused; already ours is fine', async () => {
  const taken = fakeVercel({ 'POST /v10/projects/prj_cBJ816Y4gTxLHy6cE7EY/domains': [409, { error: { code: 'domain_already_in_use' } }] })
  const r = await addToHosting(creds, 'x.pk', taken.f)
  assert.ok(!r.ok && r.takenElsewhere)
  const ours = fakeVercel({ 'POST /v10/projects/prj_cBJ816Y4gTxLHy6cE7EY/domains': [409, {}], 'GET /v9/projects/prj_cBJ816Y4gTxLHy6cE7EY/domains/x.pk': [200, { name: 'x.pk' }] })
  assert.ok((await addToHosting(creds, 'x.pk', ours.f)).ok)
})

test('hosting: inspecting reads verification, the DNS verdict and the advised targets strictly', async () => {
  const v = fakeVercel({
    'GET /v9/projects/prj_cBJ816Y4gTxLHy6cE7EY/domains/x.pk': [200, { verified: false, verification: [{ type: 'TXT', domain: '_vercel.x.pk', value: 'vc-domain-verify=x.pk,123', reason: 'pending' }, { type: 'junk' }] }],
    'POST /v9/projects/prj_cBJ816Y4gTxLHy6cE7EY/domains/x.pk/verify': [400, { error: { code: 'not_yet' } }],
    'GET /v6/domains/x.pk/config': [200, { misconfigured: true, recommendedIPv4: [{ rank: 2, value: ['9.9.9.9'] }, { rank: 1, value: ['216.198.79.1'] }], recommendedCNAME: [{ rank: 1, value: 'abc.vercel-dns-017.com.' }] }],
  })
  const view = await inspectHosting(creds, 'x.pk', v.f)
  assert.deepEqual(view, { added: true, verified: false, verification: [{ type: 'TXT', name: '_vercel.x.pk', value: 'vc-domain-verify=x.pk,123', why: 'Proves the domain is yours.' }], misconfigured: true, target: { a: '216.198.79.1', cname: 'abc.vercel-dns-017.com' } })
  // Vercel down or answering nonsense: "not added", never "live".
  const down = (async () => { throw new Error('offline') }) as unknown as typeof fetch
  assert.equal((await inspectHosting(creds, 'x.pk', down)).added, false)
  const odd = fakeVercel({ 'GET /v9/projects/prj_cBJ816Y4gTxLHy6cE7EY/domains/x.pk': [500, 'nonsense'] })
  assert.deepEqual(await inspectHosting(creds, 'x.pk', odd.f), { added: false, verified: false, verification: [], misconfigured: null, target: { a: null, cname: null } })
})

test('hosting: removing takes the www. too; testing tells a wrong token from a wrong project', async () => {
  const v = fakeVercel({ 'DELETE /v9/projects/prj_cBJ816Y4gTxLHy6cE7EY/domains/www.x.pk': [200, {}], 'DELETE /v9/projects/prj_cBJ816Y4gTxLHy6cE7EY/domains/x.pk': [200, {}] })
  await removeFromHosting(creds, 'x.pk', v.f)
  assert.deepEqual(v.seen.map((s) => s.path.split('/').pop()), ['www.x.pk', 'x.pk'])
  assert.deepEqual(await testHosting(creds, fakeVercel({ 'GET /v9/projects/prj_cBJ816Y4gTxLHy6cE7EY': [200, { name: 'rooharka' }] }).f), { ok: true, name: 'rooharka' })
  assert.match((await testHosting(creds, fakeVercel({ 'GET /v9/projects/prj_cBJ816Y4gTxLHy6cE7EY': [403, {}] }).f) as { error: string }).error, /refused this token/)
  assert.match((await testHosting(creds, fakeVercel({}).f) as { error: string }).error, /did not find that project/)
})

test('code review: domains stay with their store and only go live when the records are right', () => {
  const svc = readFileSync('lib/domains/service.ts', 'utf8')
  for (const m of svc.matchAll(/db\.storeDomain\.(findFirst|findMany|updateMany|count)\(\{ where: \{([^}]*)/g)) assert.match(m[2], /storeId/, m[0])
  assert.match(svc, /if \(status\.state === 'READY'\) \{\n\s+await db\.storeDomain\.updateMany\(\{ where: \{ id: d\.id, storeId, verifiedAt: null \}/, 'only READY switches a domain live')
  assert.match(svc, /STALE_CLAIM_HOURS \* 3_600_000/, 'an unfinished claim cannot block the real owner forever')
  assert.match(svc, /if \(!r\.ok && r\.takenElsewhere\) \{ await db\.storeDomain\.delete/, 'a domain on another host is not kept')
  const actions = readFileSync('app/admin/(panel)/domains/actions.ts', 'utf8')
  assert.equal([...actions.matchAll(/export async function/g)].length, [...actions.matchAll(/adminOrError\('settings\.edit'\)/g)].length + 2, 'every action checks the owner (run() covers three)')
  assert.match(readFileSync('app/admin/(panel)/domains/page.tsx', 'utf8'), /has\('custom-domain'\)\) return <ProLock/)
})
