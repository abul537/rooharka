import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FIRST_NUMBER, inLockOrder, isTemporaryClash, nextNumberAfter } from '@/lib/orders/number'

test('order numbers: first is 1001, then highest + 1, counted as numbers', () => {
  assert.equal(nextNumberAfter(null), String(FIRST_NUMBER))
  assert.equal(nextNumberAfter(undefined), '1001')
  assert.equal(nextNumberAfter(0), '1001')
  assert.equal(nextNumberAfter(1000), '1001')
  assert.equal(nextNumberAfter(1041), '1042')
  assert.equal(nextNumberAfter(9999), '10000') // never "9999" + 1 by text order
  assert.equal(nextNumberAfter(BigInt(123456)), '123457') // the database answers MAX() as a bigint
  assert.equal(nextNumberAfter(Number.NaN), '1001')
})

test('stock is always locked in one fixed order, whatever the cart order', () => {
  const a = { v: { id: 'cm_a' }, q: 1 }, b = { v: { id: 'cm_b' }, q: 2 }, c = { v: { id: 'cm_c' }, q: 3 }
  assert.deepEqual(inLockOrder([c, a, b]).map((l) => l.v.id), ['cm_a', 'cm_b', 'cm_c'])
  assert.deepEqual(inLockOrder([b, a]), inLockOrder([a, b]))
  const original = [b, a]; inLockOrder(original)
  assert.deepEqual(original.map((l) => l.v.id), ['cm_b', 'cm_a']) // the cart itself is not reordered
})

test('only temporary database clashes are retried', () => {
  assert.equal(isTemporaryClash({ code: 'P2034' }), true)
  assert.equal(isTemporaryClash({ code: '40P01' }), true)
  assert.equal(isTemporaryClash({ meta: { code: '40001' } }), true)
  assert.equal(isTemporaryClash(new Error('ERROR: deadlock detected')), true)
  assert.equal(isTemporaryClash(new Error('could not serialize access due to concurrent update')), true)
  assert.equal(isTemporaryClash({ code: 'P2002' }), false) // a duplicate is handled separately
  assert.equal(isTemporaryClash(new Error('"Shirt (M)" just sold out.')), false) // a real answer for the buyer
  assert.equal(isTemporaryClash(null), false)
})
