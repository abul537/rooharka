import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DEFAULT_STORE_MB, NO_STORAGE, parseStorageForm, readStorageRow, roomProblem } from '@/lib/media/storage-rules'
import { formatBytes } from '@/lib/media/constants'
import { createUploadSignature, verifyUpload } from '@/lib/media/cloudinary'
import { encryptJson } from '@/lib/secrets'

const form = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null })
const MB = 1024 * 1024
const creds = { cloudName: 'rooharka-site', apiKey: '123456789012345', apiSecret: 'abcdefghijklmnopqrstuvwx' }

test('built-in storage settings: read safely, the secret only ever encrypted', () => {
  assert.deepEqual(readStorageRow(null), { creds: null, perStoreMb: DEFAULT_STORE_MB })
  assert.deepEqual(readStorageRow({ perStoreMb: 5, credentialsEnc: 'garbage' }), { creds: null, perStoreMb: DEFAULT_STORE_MB }) // bad allowance, unreadable secret
  const saved = readStorageRow({ perStoreMb: 2048, credentialsEnc: encryptJson(creds) })
  assert.deepEqual(saved, { creds, perStoreMb: 2048 })
  assert.equal(readStorageRow({ credentialsEnc: encryptJson({ cloudName: 'x' }) }).creds, null) // incomplete account = not set up
})

test('built-in storage form: checked like Cloudinary expects; an empty secret keeps the saved one', () => {
  const good = { cloudName: 'rooharka-site', apiKey: '123456789012345', apiSecret: 'abcdefghijklmnopqrstuvwx', perStoreMb: '1024' }
  assert.deepEqual(parseStorageForm(form(good), false), { ok: true, value: { creds, perStoreMb: 1024 } })
  assert.deepEqual(parseStorageForm(form({ perStoreMb: '500' }), true), { ok: true, value: { perStoreMb: 500 } }) // keeps the saved account
  assert.equal(parseStorageForm(form({ perStoreMb: '500' }), false).ok, false) // nothing saved yet: the account is needed
  assert.deepEqual(parseStorageForm(form({ perStoreMb: '500', remove: 'on' }), true), { ok: true, value: { creds: null, perStoreMb: 500 } })
  const bad: [Record<string, string>, RegExp][] = [
    [{ perStoreMb: '10' }, /50 to 100000/], [{ perStoreMb: 'lots' }, /50 to 100000/], [{ perStoreMb: '200000' }, /50 to 100000/],
    [{ cloudName: 'my cloud!' }, /cloud name/], [{ apiKey: 'abc' }, /API key/], [{ apiSecret: 'short' }, /API secret/],
  ]
  for (const [patch, re] of bad) { const r = parseStorageForm(form({ ...good, ...patch }), true); assert.equal(r.ok, false, JSON.stringify(patch)); if (!r.ok) assert.match(r.error, re) }
})

test('storage allowance: room is checked before and after an upload', () => {
  assert.equal(roomProblem({ usedBytes: 900 * MB, limitBytes: 1024 * MB }, 100 * MB), null)
  assert.match(roomProblem({ usedBytes: 1000 * MB, limitBytes: 1024 * MB }, 30 * MB)!, /storage is full \(1000 MB of 1 GB used\)/)
  assert.equal(roomProblem({ usedBytes: 10 ** 12, limitBytes: null }, 10 ** 9), null) // the store's own account: no allowance
  assert.match(NO_STORAGE, /paste a link/)
  assert.equal(formatBytes(512), '1 KB'); assert.equal(formatBytes(820 * 1024), '820 KB'); assert.equal(formatBytes(12 * MB), '12 MB'); assert.equal(formatBytes(1.5 * 1024 * MB), '1.5 GB'); assert.equal(formatBytes(1024 * MB), '1 GB')
})

test('an upload into built-in storage is proven before it is trusted, and only for its own store', () => {
  const up = createUploadSignature(creds, 'store_A', 'image', 1_800_000_000_000)
  assert.equal(up.folder, 'rooharka/store_A/products')
  const sign = (publicId: string, version: number) => createHash('sha1').update(`public_id=${publicId}&version=${version}${creds.apiSecret}`).digest('hex')
  const report = { public_id: 'rooharka/store_A/products/abc123', version: 17, signature: sign('rooharka/store_A/products/abc123', 17), resource_type: 'image', format: 'jpg', bytes: 2048, width: 800, height: 600 }
  const ok = verifyUpload(report, creds, 'store_A')
  assert.ok(ok.ok && ok.url === 'https://res.cloudinary.com/rooharka-site/image/upload/v17/rooharka/store_A/products/abc123.jpg')
  assert.equal(verifyUpload(report, creds, 'store_B').ok, false) // another store's file
  assert.equal(verifyUpload({ ...report, signature: sign('rooharka/store_A/products/abc123', 18) }, creds, 'store_A').ok, false) // forged
  assert.equal(verifyUpload(report, { ...creds, apiSecret: 'another-secret-entirely-xx' }, 'store_A').ok, false) // a different account
})

test('code review: every upload path goes through the storage rules', () => {
  const storage = readFileSync('lib/media/storage.ts', 'utf8')
  assert.match(storage, /if \(own\) return \{ provider: 'cloudinary'/, 'the store’s own account comes first')
  assert.match(storage, /const room = roomProblem\(place/, 'the allowance is checked before signing')
  assert.match(storage, /if \(room\) \{ await destroyFiles/, 'a file over the allowance is deleted again')
  for (const f of ['app/admin/(panel)/products/[id]/actions.ts', 'app/admin/(panel)/storefront/media-actions.ts']) {
    const src = readFileSync(f, 'utf8')
    assert.match(src, /signStoreUpload\(g\.admin\.storeId/, `${f} signs through the storage rules`)
    assert.doesNotMatch(src, /createUploadSignature|getServiceSecrets\(.*'cloudinary'/, `${f} never signs on its own`)
  }
  assert.match(readFileSync('app/admin/(panel)/products/[id]/actions.ts', 'utf8'), /verifyStoreUpload\(g\.admin\.storeId/)
  const csmi = readFileSync('app/csmi/(panel)/actions.ts', 'utf8')
  for (const fn of ['siteMediaSignAction', 'siteMediaSaveAction']) assert.match(csmi, new RegExp(`export async function ${fn}\\(.*\\n  const g = await platformOrError\\('csmi\\.manage'\\)`), `${fn} checks the platform owner first`)
  assert.match(csmi, /const t = await testConnection\('cloudinary', v\.creds/, 'an account is tested before it is saved')
})
