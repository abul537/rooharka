/**
 * The sales site's illustrations must be what the real fake-order check would say. These run the REAL rules
 * (lib/fraud/rules.ts) on each example shown on the home page (components/platform/Pitch.tsx) and fail if the
 * picture and the product ever disagree.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { decide } from '@/lib/fraud/rules'

const pitch = readFileSync('components/platform/Pitch.tsx', 'utf8')
const none = { delivered: 0, returned: 0, blockedByStores: 0, addressReturned: 0 }

test('held order #1049: two warnings, no block reason, so the real check says REVIEW with the same words', () => {
  const d = decide({ phone: '+923005810521', network: { ...none, addressReturned: 1 }, codLast24h: 1, own: { orders: 0, delivered: 0 }, total: 12500, firstOrderAverage: 3100 })
  assert.equal(d.status, 'REVIEW')
  const risks = d.reasons.filter((r) => r.level === 'risk').map((r) => r.text)
  assert.deepEqual(risks.map((t) => t.replace(/\.$/, '')).sort(), [
    'A first-time buyer ordering Rs. 12,500: more than 3 times your usual first order (Rs. 3,100)',
    'This same address sent back 1 parcel ordered under a different phone number',
  ])
  for (const t of risks) assert.ok(pitch.includes(t.replace(/\.$/, '')), `the illustration shows: ${t}`)
  assert.ok(pitch.includes('New to the network'), 'the network panel shows no history, matching the inputs above')
})

test('order #1048 clears (trusted buyer) and order #1050 is blocked (too many orders in a day)', () => {
  assert.equal(decide({ phone: '+923004719283', network: { ...none, delivered: 4 }, codLast24h: 1, own: { orders: 0, delivered: 0 }, total: 3200, firstOrderAverage: 3100 }).status, 'CLEAR')
  assert.equal(decide({ phone: '+923338461527', network: none, codLast24h: 5, own: { orders: 0, delivered: 0 }, total: 2900, firstOrderAverage: 3100 }).status, 'BLOCK')
  assert.ok(pitch.includes('4 parcels delivered across the network') && pitch.includes('5 cash-on-delivery orders from this number today'))
})
