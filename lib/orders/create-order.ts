import { logStock } from '@/lib/stock-log'
import { db } from '@/lib/db'
import { resolveAddress } from '@/lib/address-db'
import { generateTrackingCode } from '@/lib/tracking-code'
import { buildPaymentOptions, type Cut, type PaymentOption } from '@/lib/pricing'
import { discountCut, discountProblem } from '@/lib/discounts'
import { findDiscount } from '@/lib/discounts-data'
import type { CheckoutConfig } from '@/lib/data/checkout'
import { lineTotal, quantityProblem, quantityRule, stockLimited } from '@/lib/units/quantity'
import { formatQuantity } from '@/lib/units/registry'
import type { ValidOrder } from './validate'
import { hasFeature } from '@/lib/plans/access'
import { inLockOrder, isTemporaryClash, takeOrderNumber } from './number'

/** Errors we expect and can explain to the customer. Anything else is a genuine bug (HTTP 500). */
export class OrderError extends Error {
  constructor(
    public code: 'ITEM_UNAVAILABLE' | 'OUT_OF_STOCK' | 'BAD_ADDRESS' | 'PAYMENT_UNAVAILABLE' | 'BLOCKED' | 'BAD_DISCOUNT',
    message: string,
    public details?: Record<string, string>
  ) {
    super(message)
  }
}

export interface CreatedOrder {
  number: string
  trackingCode: string
  total: number
  advance: number
  dueOnDelivery: number
  paymentMethod: string
  awaitingPayment: boolean
}


const existingSelect = {
  method: true,
  amount: true,
  order: { select: { number: true, trackingCode: true, total: true } },
} as const

type ExistingPayment = { method: string; amount: { toNumber(): number }; order: { number: string; trackingCode: string; total: { toNumber(): number } } }

/** The order created earlier by a request with this idempotency key, if any. */
async function findExistingOrder(idempotencyKey: string): Promise<CreatedOrder | null> {
  const row = await db.payment.findUnique({ where: { idempotencyKey }, select: existingSelect })
  return row ? summarise(row) : null
}

function summarise(p: ExistingPayment): CreatedOrder {
  const total = p.order.total.toNumber()
  const advance = p.method === 'COD' ? 0 : p.amount.toNumber()
  return {
    number: p.order.number,
    trackingCode: p.order.trackingCode,
    total,
    advance,
    dueOnDelivery: total - advance,
    paymentMethod: p.method,
    awaitingPayment: advance > 0,
  }
}

const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === 'P2002'

/**
 * Turns a validated request into a saved order. The server is the only authority on
 * prices, stock and payment rules: it ignores anything the browser claims about money.
 */
export async function createOrder(
  config: CheckoutConfig,
  input: ValidOrder,
  context: { ip: string }
): Promise<CreatedOrder> {
  const storeId = config.storeId

  // 0-4. Everything we must READ before writing, fetched at the same time. Each database trip is slow over
  //      a long distance, so five sequential reads would cost five times as long as one round of parallel ones.
  const [already, variants, address, blocked] = await Promise.all([
    // The same button double-clicked / request retried: hand back the order we already made, before any
    // stock check (the first request may have taken the last item).
    findExistingOrder(input.idempotencyKey),
    db.productVariant.findMany({
      where: { id: { in: input.items.map((i) => i.variantId) }, isActive: true, product: { storeId, status: 'ACTIVE' } },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            type: true, unitCode: true, qtyMin: true, qtyStep: true,
            media: { where: { media: { kind: 'IMAGE' } }, orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], take: 1, select: { media: { select: { url: true } } } },
          },
        },
      },
    }),
    // Must be a real province > city > locality chain (answered from memory; no database trip).
    resolveAddress(input.address.provinceId, input.address.cityId, input.address.localityId),
    // Known fake-order offenders are turned away.
    db.blocklistEntry.findFirst({
      where: { storeId, OR: [{ type: 'PHONE', value: input.customer.phone }, { type: 'IP', value: context.ip }] },
      select: { id: true },
    }),
  ])
  if (already) return already

  // Items: real, active, belong to this store. Prices come from the database.
  if (variants.length !== input.items.length) {
    throw new OrderError('ITEM_UNAVAILABLE', 'One of the items in your order is no longer available.')
  }
  const lines = input.items.map((item) => {
    const v = variants.find((x) => x.id === item.variantId)!
    const unitPrice = v.price.toNumber()
    // Price is per selling unit (per kg); the quantity is in whole base units (grams). One rule for both kinds.
    return { v, quantity: item.quantity, unitPrice, unitCode: v.product.unitCode, lineTotal: lineTotal(unitPrice, item.quantity, v.product.unitCode) }
  })
  for (const l of lines) {
    const name = `${l.v.product.name} (${l.v.label})`
    const rule = quantityRule(l.v.product, stockLimited(l.v) ? l.v.stock : null, config.maxQuantity)
    if (stockLimited(l.v) && l.v.stock < l.quantity) {
      throw new OrderError('OUT_OF_STOCK', l.v.stock > 0
        ? `Only ${formatQuantity(l.v.stock, l.v.product.unitCode)} of "${name}" left in stock.`
        : `"${name}" is sold out.`)
    }
    // Counted: at most the store's per-order limit. Measured: at least the minimum, in whole steps. Checked on the server, always.
    const problem = quantityProblem(rule, l.quantity, name)
    if (problem) throw new OrderError('ITEM_UNAVAILABLE', problem)
  }

  // Money + payment rule for this store.
  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0)
  // A discount code is looked up in THIS store and judged here, on the server; the browser's idea of it is ignored.
  let discount: Awaited<ReturnType<typeof findDiscount>> = null, cut: Cut | null = null
  if (input.discountCode) {
    // Codes work only while the shop's plan includes them (Pro); otherwise any code is simply not valid.
    discount = (await hasFeature(storeId, 'discounts')) ? await findDiscount(storeId, input.discountCode) : null
    const used = discount?.oncePerCustomer ? await db.order.count({ where: { storeId, customerPhone: input.customer.phone, discountCode: discount.code, status: { not: 'CANCELLED' } } }) : 0
    const problem = discount ? discountProblem(discount, subtotal, new Date(), used > 0) : 'That discount code is not valid.'
    if (problem || !discount) throw new OrderError('BAD_DISCOUNT', problem ?? 'That discount code is not valid.', { discountCode: problem ?? 'That discount code is not valid.' })
    cut = discountCut(discount, subtotal)
  }
  const option: PaymentOption | undefined = buildPaymentOptions(config.pricing, subtotal, cut).find((o) => o.method === input.paymentMethod)
  if (!option) {
    throw new OrderError('PAYMENT_UNAVAILABLE', 'That payment method is not available for this store. Please choose another.', { paymentMethod: 'Please choose another payment method' })
  }
  const { charges } = option
  const awaitingPayment = charges.advance > 0

  if (!address) throw new OrderError('BAD_ADDRESS', 'Please re-select your province, city and locality.', { locality: 'Please re-select your address' })
  if (blocked) throw new OrderError('BLOCKED', 'We are unable to process this order online. Please contact the store.')

  const customerName = [input.customer.firstName, input.customer.lastName].filter(Boolean).join(' ')
  const purpose = input.paymentMethod === 'COD' ? 'COD_COLLECTION' : charges.advance >= charges.total ? 'FULL_PAYMENT' : 'DELIVERY_ADVANCE'

  // 5. Save everything in ONE transaction: stock, customer, order, items, payment, history.
  //    Tracking codes are unique; on the rare collision (or a temporary database clash) the whole transaction is retried.
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        // A retry after a unique-key clash may mean a twin request already saved this order.
        if (attempt > 1) {
          const existing = await tx.payment.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: existingSelect })
          if (existing) return summarise(existing)
        }

        // Stock: decrement only if enough is left. Two buyers can't both take the last bottle.
        for (const l of inLockOrder(lines)) {
          if (!l.v.trackStock) continue
          const res = await tx.productVariant.updateMany({
            // "Continue selling when out of stock": still counted down, but never refused.
            where: { id: l.v.id, ...(stockLimited(l.v) ? { stock: { gte: l.quantity } } : {}) },
            data: { stock: { decrement: l.quantity } },
          })
          if (res.count === 0) throw new OrderError('OUT_OF_STOCK', `"${l.v.product.name} (${l.v.label})" just sold out.`)
        }
        await logStock(tx, storeId, lines.filter((l) => l.v.trackStock).map((l) => ({ productId: l.v.product.id, variantId: l.v.id, delta: -l.quantity, reason: 'ORDER' as const, note: `Order by ${input.customer.firstName}` })))

        // The discount code is claimed inside the same transaction: with a limit of 100 uses, the 101st order is
        // refused even if two customers press the button in the same instant.
        if (discount) {
          const claimed = await tx.$executeRaw`UPDATE "Discount" SET "usedCount" = "usedCount" + 1 WHERE "id" = ${discount.id} AND "storeId" = ${storeId} AND "isActive" = true AND ("maxUses" IS NULL OR "usedCount" < "maxUses")`
          if (claimed === 0) throw new OrderError('BAD_DISCOUNT', 'That discount code has just been used up.', { discountCode: 'That discount code has just been used up.' })
        }

        const customer = await tx.customer.upsert({
          where: { storeId_phone: { storeId, phone: input.customer.phone } },
          create: {
            storeId,
            phone: input.customer.phone,
            firstName: input.customer.firstName,
            lastName: input.customer.lastName,
            email: input.customer.email,
            ordersCount: 1,
            totalSpent: charges.total,
            lastOrderAt: new Date(),
          },
          update: {
            firstName: input.customer.firstName,
            lastName: input.customer.lastName,
            ...(input.customer.email ? { email: input.customer.email } : {}),
            ordersCount: { increment: 1 },
            totalSpent: { increment: charges.total },
            lastOrderAt: new Date(),
          },
        })

        // A checkout this customer started earlier and left is now finished.
        await tx.checkoutLead.updateMany({ where: { storeId, phone: input.customer.phone, recoveredAt: null }, data: { recoveredAt: new Date() } })

        const sameAddress = await tx.customerAddress.findFirst({
          where: { customerId: customer.id, localityId: input.address.localityId, landmark: input.address.landmark },
          select: { id: true },
        })
        if (!sameAddress) {
          await tx.customerAddress.create({
            data: {
              customerId: customer.id,
              type: input.address.addressType,
              provinceId: input.address.provinceId,
              cityId: input.address.cityId,
              localityId: input.address.localityId,
              landmark: input.address.landmark,
              isDefault: false,
            },
          })
        }

        // This store's next number, taken one order at a time (see ./number).
        const number = await takeOrderNumber(tx, storeId)
        const trackingCode = generateTrackingCode(config.storeSlug)

        await tx.order.create({
          data: {
            storeId,
            customerId: customer.id,
            number,
            trackingCode,
            status: 'PLACED',
            paymentStatus: 'UNPAID',
            paymentPolicy: config.pricing.paymentPolicy,
            customerName,
            customerPhone: input.customer.phone,
            customerEmail: input.customer.email,
            provinceName: address.province,
            cityName: address.city,
            localityName: address.locality,
            landmark: input.address.landmark,
            addressType: input.address.addressType,
            subtotal: charges.subtotal,
            discount: charges.discount,
            discountCode: discount?.code ?? null,
            deliveryCharge: charges.delivery,
            total: charges.total,
            amountPaid: 0,
            amountDue: charges.total, // nothing is confirmed as paid yet; a wallet advance is confirmed by the store
            items: {
              create: lines.map((l) => ({
                productId: l.v.product.id,
                variantId: l.v.id,
                name: l.v.product.name,
                variantLabel: l.v.label,
                sku: l.v.sku,
                imageUrl: l.v.product.media[0]?.media.url ?? null,
                unitPrice: l.unitPrice,
                quantity: l.quantity,
                unitCode: l.unitCode,
                lineTotal: l.lineTotal,
              })),
            },
            history: {
              create: [
                { status: 'PLACED', note: 'Order placed', isPublic: true },
                ...(awaitingPayment ? [{ status: 'PLACED' as const, note: 'Waiting for your payment to be confirmed', isPublic: true }] : []),
              ],
            },
            payments: {
              create: {
                method: input.paymentMethod,
                purpose,
                status: 'PENDING',
                amount: input.paymentMethod === 'COD' ? charges.total : charges.advance,
                providerRef: input.transactionId,
                idempotencyKey: input.idempotencyKey,
              },
            },
          },
        })

        return {
          number,
          trackingCode,
          total: charges.total,
          advance: charges.advance,
          dueOnDelivery: charges.dueOnDelivery,
          paymentMethod: input.paymentMethod,
          awaitingPayment,
        }
      })
    } catch (e) {
      if ((isUniqueViolation(e) || isTemporaryClash(e)) && attempt < 4) continue
      throw e
    }
  }
  throw new Error('Could not allocate an order number')
}
