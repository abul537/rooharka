import Link from 'next/link'
import { ArrowRight, Check, ShieldCheck, Truck, Store, PhoneCall, Network, Scale, MessageCircle, Barcode, Receipt, Ban, Clock, PackageX, Percent } from 'lucide-react'

/**
 * THE SALES PITCH on the public home page (server-only markup, no browser JavaScript).
 *
 * Every claim here matches what the platform really does (checked against the code, Dec 2026). The pictures are
 * drawn illustrations of the dashboard, labelled as examples, never invented customers, reviews or numbers about
 * the business. Which features come with which plan is NOT said here: plans change in CSMI, so the pricing cards
 * (drawn from the database) are the one place that says it.
 */

const pill = 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold'
const VERDICT = {
  clear: { label: 'Clear', cls: `${pill} bg-emerald-100 text-emerald-800` },
  review: { label: 'Hold for review', cls: `${pill} bg-amber-100 text-amber-900` },
  block: { label: 'Blocked', cls: `${pill} bg-rose-100 text-rose-800` },
} as const

const EXAMPLE_ORDERS: { n: string; city: string; total: string; v: keyof typeof VERDICT; why: string }[] = [
  { n: '1048', city: 'Lahore', total: 'Rs. 3,200', v: 'clear', why: 'Phone verified · 4 parcels delivered across the network' },
  { n: '1049', city: 'Karachi', total: 'Rs. 12,500', v: 'review', why: 'First order, 4× your usual · 1 parcel refused at another shop' },
  { n: '1050', city: 'Multan', total: 'Rs. 2,900', v: 'block', why: '5 cash-on-delivery orders from this number today' },
]

/** The order-check card: under the hero (compact) and in the first spotlight. */
export function OrderCheckCard({ caption = true }: { caption?: boolean }) {
  return (
    <figure className="w-full">
      <div className="rounded-2xl border border-stone-200 bg-white shadow-xl shadow-emerald-900/5 text-left overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-5 py-3.5">
          <p className="flex items-center gap-2 text-sm font-semibold text-stone-800"><ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden />Fake-order check</p>
          <span className="text-xs text-stone-500">New cash-on-delivery orders</span>
        </div>
        <ul className="divide-y divide-stone-100">
          {EXAMPLE_ORDERS.map((o) => (
            <li key={o.n} className="px-5 py-3.5 grid gap-1.5 sm:grid-cols-[1fr_auto] sm:items-center">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-stone-900">Order #{o.n} <span className="font-normal text-stone-500">· {o.city} · {o.total}</span></p>
                <p className="text-xs text-stone-600 mt-0.5">{o.why}</p>
              </div>
              <span className={`${VERDICT[o.v].cls} justify-self-start sm:justify-self-end`}>{VERDICT[o.v].label}</span>
            </li>
          ))}
        </ul>
      </div>
      {caption && <figcaption className="mt-3 text-center text-xs text-stone-500">Illustration of the order check in your dashboard. You can always overrule it.</figcaption>}
    </figure>
  )
}

/** Where Pakistani online shops lose money, and the answer to each. */
export function ProblemsBand() {
  const rows = [
    { icon: PackageX, pain: 'Parcels come back refused', cost: 'You pay delivery both ways and your stock sits on the road for days.', fix: 'Every cash-on-delivery order is checked before it ships.' },
    { icon: Clock, pain: 'Hours lost on courier and phone calls', cost: 'Booking parcels one by one and answering “where is my order?” all day.', fix: 'Booking, tracking and customer updates run by themselves.' },
    { icon: Percent, pain: 'Commission and two separate systems', cost: 'A cut of every sale, and a website that doesn’t know what sold at the counter.', fix: 'Zero commission, and one stock for website and shop.' },
  ]
  return (
    <section aria-labelledby="problems" className="mx-auto max-w-6xl px-4 sm:px-6 pt-24">
      <div className="text-center max-w-2xl mx-auto">
        <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">The real cost of selling online</p>
        <h2 id="problems" className="mt-3 text-3xl sm:text-4xl font-bold tracking-tight text-balance">Three things quietly eating your profit</h2>
      </div>
      <div className="mt-12 grid gap-6 md:grid-cols-3">
        {rows.map(({ icon: Icon, pain, cost, fix }) => (
          <article key={pain} className="rounded-2xl border border-stone-200 bg-white p-7 flex flex-col">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-700"><Icon className="h-5 w-5" aria-hidden /></span>
            <h3 className="mt-4 font-semibold text-lg">{pain}</h3>
            <p className="mt-2 text-sm text-stone-600 leading-relaxed flex-1">{cost}</p>
            <p className="mt-5 pt-4 border-t border-stone-100 flex gap-2 text-sm font-medium text-emerald-900"><Check className="h-4 w-4 mt-0.5 shrink-0 text-emerald-700" aria-hidden />{fix}</p>
          </article>
        ))}
      </div>
    </section>
  )
}

function Point({ icon: Icon, title, children }: { icon: typeof Check; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800"><Icon className="h-5 w-5" aria-hidden /></span>
      <div><h3 className="font-semibold">{title}</h3><p className="mt-1 text-sm text-stone-600 leading-relaxed">{children}</p></div>
    </li>
  )
}

function Spotlight({ id, eyebrow, title, intro, points, visual, flip = false, tint = false }: { id: string; eyebrow: string; title: string; intro: string; points: React.ReactNode; visual: React.ReactNode; flip?: boolean; tint?: boolean }) {
  return (
    <section aria-labelledby={id} className={tint ? 'bg-emerald-50/60 border-y border-emerald-100 mt-24' : 'mt-24'}>
      <div className={`mx-auto max-w-6xl px-4 sm:px-6 ${tint ? 'py-20' : ''} grid gap-12 lg:grid-cols-2 lg:items-center`}>
        <div className={flip ? 'lg:order-2' : ''}>
          <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">{eyebrow}</p>
          <h2 id={id} className="mt-3 text-3xl sm:text-4xl font-bold tracking-tight text-balance">{title}</h2>
          <p className="mt-4 text-stone-600 leading-relaxed">{intro}</p>
          <ul className="mt-8 space-y-6">{points}</ul>
        </div>
        <div className={flip ? 'lg:order-1' : ''}>{visual}</div>
      </div>
    </section>
  )
}

/** One held order, opened: the reasons, the network's counts and the owner's choices (the dashboard's own buttons). */
function HeldOrderVisual() {
  const reasons: [string, boolean][] = [['Real Pakistani mobile number, verified by code', true], ['First order, 4× the size of your usual first order', false], ['This number refused or did not collect 1 parcel at another shop', false]]
  return (
    <figure>
      <div className="rounded-2xl border border-stone-200 bg-white shadow-xl shadow-emerald-900/5 overflow-hidden text-left">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-5 py-4">
          <div><p className="text-sm font-semibold">Order #1049 · Rs. 12,500</p><p className="text-xs text-stone-500">Karachi · Cash on delivery</p></div>
          <span className={VERDICT.review.cls}>Hold for review</span>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">Why it was held</p>
          <ul className="mt-3 space-y-2.5">
            {reasons.map(([t, ok]) => (
              <li key={t} className="flex gap-2.5 text-sm text-stone-700">
                <span className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${ok ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`} aria-hidden>{ok ? '✓' : '!'}</span>{t}
              </li>
            ))}
          </ul>
          <div className="mt-5 rounded-xl bg-stone-50 border border-stone-100 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">Trust network for 0300 ••••521</p>
            <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-stone-200" aria-hidden><span className="bg-emerald-500" style={{ width: '75%' }} /><span className="bg-rose-500" style={{ width: '25%' }} /></div>
            <p className="mt-2 flex justify-between text-xs text-stone-600"><span><strong className="text-emerald-800">3</strong> delivered</span><span><strong className="text-rose-700">1</strong> refused</span><span>across all shops</span></p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="rounded-lg bg-emerald-700 text-white text-xs font-semibold px-3 py-2">I checked it: approve</span>
            <span className="rounded-lg border border-stone-300 text-xs font-semibold px-3 py-2 text-stone-700">Ask the buyer to confirm on WhatsApp</span>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-xs text-stone-500">Illustration: a held order in your dashboard. Other shops are never named.</figcaption>
    </figure>
  )
}

/** The customer's phone, receiving the order updates (the real wording the platform sends). */
function MessagesVisual() {
  const msgs = [
    ['Received', 'Ayesha, Your Shop received your order #1048 (Rs. 3,200). Track: yourshop.pk/track'],
    ['Shipped', 'Ayesha, your order #1048 from Your Shop has been shipped with PostEx.'],
    ['Out for delivery', 'Ayesha, your order #1048 from Your Shop is out for delivery today. Please keep Rs. 3,200 ready.'],
    ['Delivered', 'Ayesha, your order #1048 from Your Shop was delivered. Thank you for shopping with us!'],
  ]
  return (
    <figure>
      <div className="mx-auto max-w-sm rounded-[2.25rem] border-[10px] border-stone-900 bg-stone-100 shadow-2xl overflow-hidden">
        <div className="bg-emerald-800 text-white px-4 py-3 flex items-center gap-3">
          <span className="h-8 w-8 rounded-full bg-white/20 grid place-items-center text-sm font-bold" aria-hidden>Y</span>
          <div><p className="text-sm font-semibold leading-tight">Your Shop</p><p className="text-[11px] text-emerald-100">Order updates</p></div>
        </div>
        <ol className="p-3 space-y-2.5">
          {msgs.map(([step, text]) => (
            <li key={step} className="max-w-[88%] rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5 shadow-sm">
              <p className="text-[11px] font-semibold text-emerald-700">{step}</p>
              <p className="text-[13px] text-stone-800 leading-snug">{text}</p>
            </li>
          ))}
        </ol>
      </div>
      <figcaption className="mt-4 text-center text-xs text-stone-500">Illustration: the messages your customer receives by SMS or WhatsApp.</figcaption>
    </figure>
  )
}

/** One stock count shared by the counter and the website. */
function OneStockVisual() {
  const moves: [string, string, string][] = [['Opening stock', '', '12'], ['Sold at your counter', '−1', '11'], ['Sold on your website', '−2', '9'], ['Returned by a customer', '+1', '10']]
  return (
    <figure className="grid gap-5 sm:grid-cols-[1fr_auto] sm:items-start">
      <div className="rounded-2xl border border-stone-200 bg-white shadow-xl shadow-emerald-900/5 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-100"><p className="text-sm font-semibold">Lawn suit, Medium</p><p className="text-xs text-stone-500">One stock count, everywhere you sell</p></div>
        <table className="w-full text-sm">
          <tbody className="divide-y divide-stone-100">
            {moves.map(([what, change, left]) => (
              <tr key={what}><th scope="row" className="px-5 py-2.5 text-left font-normal text-stone-700">{what}</th><td className={`px-2 py-2.5 text-right font-medium ${change.startsWith('−') ? 'text-rose-700' : 'text-emerald-700'}`}>{change}</td><td className="px-5 py-2.5 text-right font-semibold tabular-nums">{left}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mx-auto w-56 rounded-xl bg-white border border-stone-200 shadow-lg p-4 font-mono text-[11px] text-stone-700 rotate-1">
        <p className="text-center font-bold text-xs">YOUR SHOP</p>
        <p className="text-center text-stone-500">Counter sale #1051</p>
        <div className="my-2 border-t border-dashed border-stone-300" />
        <p className="flex justify-between"><span>Lawn suit (M)</span><span>4,500</span></p>
        <p className="flex justify-between"><span>Dupatta</span><span>1,200</span></p>
        <div className="my-2 border-t border-dashed border-stone-300" />
        <p className="flex justify-between font-bold"><span>Total</span><span>5,700</span></p>
        <p className="flex justify-between"><span>Cash</span><span>3,000</span></p>
        <p className="flex justify-between"><span>JazzCash</span><span>2,700</span></p>
      </div>
      <figcaption className="sm:col-span-2 text-center text-xs text-stone-500">Illustration: a stock history and a counter receipt with a split payment.</figcaption>
    </figure>
  )
}

/** The three big strengths, each with its picture. */
export function Spotlights() {
  return (
    <div id="how-it-works" className="scroll-mt-20">
      <Spotlight
        id="spot-fraud" tint eyebrow="Fake-order protection"
        title="Stop fake cash-on-delivery orders before they ship"
        intro="Refused parcels are the biggest loss for online sellers in Pakistan. Every cash-on-delivery order is checked in seconds, and the check gets smarter with every shop that joins."
        points={<>
          <Point icon={PhoneCall} title="Phone verification before checkout">Switch it on and buyers confirm a code sent to their phone before the order form opens. Orders without it are refused, so it can’t be skipped.</Point>
          <Point icon={Network} title="A trust network shared by every shop">Each number is checked against parcels delivered and refused at every shop on the platform. You see counts only, never another shop’s customers or sales.</Point>
          <Point icon={Scale} title="One clear decision on every order">Clear, hold for review with plain reasons, or block. It looks at the number, the buyer’s history, too many orders in a day and unusually large first orders. You always have the final word.</Point>
        </>}
        visual={<HeldOrderVisual />}
      />
      <Spotlight
        id="spot-ship" flip eyebrow="Shipping on autopilot"
        title="Your courier and your customers, kept up to date for you"
        intro="Stop copying addresses into courier portals and answering the same question all day."
        points={<>
          <Point icon={Truck} title="Courier booking from your dashboard">PostEx and Leopards are booked in one click, and PostEx can book every new order automatically. A parcel is never booked twice, even if the connection drops.</Point>
          <Point icon={MessageCircle} title="SMS or WhatsApp at every step">Received, confirmed, shipped, out for delivery, delivered. Sent through your own provider, with a daily limit that protects your bill.</Point>
          <Point icon={ShieldCheck} title="A tracking page buyers trust">Customers follow their parcel with a tracking code, optionally locked with the last 4 digits of their phone. Courier statuses update by themselves every day.</Point>
        </>}
        visual={<MessagesVisual />}
      />
      <Spotlight
        id="spot-pos" tint eyebrow="Online and in your shop"
        title="One stock for your website and your counter"
        intro="Sell at the counter with the same products and stock as your website, so nothing is ever sold twice."
        points={<>
          <Point icon={Barcode} title="Counter sales with barcode scanning">Scan, ring up and print a receipt. Payments can be split across cash, card, JazzCash, Easypaisa and bank transfer.</Point>
          <Point icon={Store} title="Units Pakistani traders use">Piece, dozen, carton and pair, or weights including tola, seer and maund, with proper minimums for loose goods.</Point>
          <Point icon={Receipt} title="Zero commission on your sales">Customers pay you directly by cash on delivery, JazzCash or Easypaisa. We never hold your money.</Point>
        </>}
        visual={<OneStockVisual />}
      />
      <p className="mx-auto max-w-6xl px-4 sm:px-6 mt-10 text-center text-sm text-stone-500">What each plan includes is listed under <Link href="/pricing" className="underline underline-offset-2 hover:text-stone-800">Pricing</Link>.</p>
    </div>
  )
}

/** The three headline promises, before the prices. */
export function PromiseBand({ cta }: { cta: string }) {
  const lines = ['Stop losing money on fake COD orders.', 'Your shop, your courier, your customers’ updates, on autopilot.', 'One stock for your website and your counter. Zero commission.']
  return (
    <section aria-label="Our promise" className="mx-auto max-w-6xl px-4 sm:px-6 pt-24">
      <div className="rounded-3xl bg-gradient-to-br from-emerald-900 to-stone-900 text-white px-6 py-14 sm:px-12">
        <ul className="grid gap-8 md:grid-cols-3">
          {lines.map((l, i) => <li key={l}><span className="text-emerald-300 text-sm font-semibold">0{i + 1}</span><p className="mt-2 text-xl sm:text-2xl font-semibold leading-snug text-balance">{l}</p></li>)}
        </ul>
        <div className="mt-12 flex flex-col sm:flex-row gap-3 sm:items-center">
          <Link href="/signup" className="inline-flex items-center justify-center gap-2 rounded-lg bg-white text-emerald-900 px-7 py-3.5 font-semibold hover:bg-emerald-50">{cta}<ArrowRight className="h-4 w-4" aria-hidden /></Link>
          <p className="text-sm text-emerald-100/80 flex items-center gap-2"><Ban className="h-4 w-4" aria-hidden />No commission on your sales, on any plan.</p>
        </div>
      </div>
    </section>
  )
}
