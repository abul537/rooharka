import Link from 'next/link'
import { ArrowRight, BadgeCheck, MessagesSquare, ShieldCheck, Wallet } from 'lucide-react'

/**
 * WHATSAPP BUSINESS PLATFORM: Baych Lala onboards businesses to the official WhatsApp Business API as a Tech Provider.
 *
 * The animated mark is an ORIGINAL drawing (message bubble, typing dots, delivery ticks, pulse rings). Meta's brand
 * rules do not allow partners to redraw, recolour or animate the WhatsApp logo, so it is deliberately not used; the
 * name "WhatsApp" appears only as words, with the trademark note at the end of the section.
 * Pure SVG + CSS (keyframes in app/globals.css), no browser JavaScript; still for people who ask for less motion.
 */
const GREEN = '#25D366', DEEP = '#0E7A5A'

/** The animated messaging mark. `size` in pixels. */
export function MessagingMark({ size = 280, label = 'Animated message bubble with delivery ticks' }: { size?: number; label?: string }) {
  return (
    <svg viewBox="0 0 240 240" width={size} height={size} role="img" aria-label={label} className="overflow-visible">
      <defs>
        <linearGradient id="bl-wa-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={GREEN} /><stop offset="1" stopColor={DEEP} /></linearGradient>
        <filter id="bl-wa-s" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="10" stdDeviation="12" floodColor={DEEP} floodOpacity=".28" /></filter>
      </defs>
      {/* Two rings pulsing outwards, out of step, like a message arriving */}
      <circle className="bl-ring" cx="120" cy="120" r="84" fill="none" stroke={GREEN} strokeWidth="2" />
      <circle className="bl-ring bl-ring-2" cx="120" cy="120" r="84" fill="none" stroke={GREEN} strokeWidth="2" />
      <g className="bl-float">
        <circle cx="120" cy="120" r="78" fill="url(#bl-wa-g)" filter="url(#bl-wa-s)" />
        {/* The bubble: rounded, with a tail at the lower left */}
        <path d="M84 86h72a20 20 0 0 1 20 20v28a20 20 0 0 1-20 20h-42l-22 16 4-16h-12a20 20 0 0 1-20-20v-28a20 20 0 0 1 20-20z" fill="#fff" />
        {/* Typing dots */}
        <circle className="bl-dot" cx="102" cy="120" r="6" fill={DEEP} />
        <circle className="bl-dot bl-dot-2" cx="120" cy="120" r="6" fill={DEEP} />
        <circle className="bl-dot bl-dot-3" cx="138" cy="120" r="6" fill={DEEP} />
      </g>
      {/* "Delivered" chip with two ticks drawing themselves */}
      <g className="bl-pop" style={{ animationDelay: '.3s' }}>
        <rect x="140" y="160" width="84" height="32" rx="16" fill="#fff" stroke="#d1fae5" />
        <path className="bl-tick" d="M152 176l5 5 9-10" fill="none" stroke={DEEP} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <path className="bl-tick" style={{ animationDelay: '.85s' }} d="M160 176l5 5 9-10" fill="none" stroke={DEEP} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <text x="180" y="181" fontSize="12" fontWeight="600" fill={DEEP} fontFamily="Inter, system-ui, sans-serif">Read</text>
      </g>
    </svg>
  )
}

/** The small pill used near the headline: mini mark + "Tech Provider · WhatsApp Business Platform". */
export function TechProviderPill() {
  return (
    <a href="#whatsapp" className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white/80 px-3 py-1.5 text-xs sm:text-sm font-medium text-stone-700 shadow-sm hover:border-emerald-300">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden className="overflow-visible">
        <circle className="bl-ring" cx="12" cy="12" r="9" fill="none" stroke={GREEN} strokeWidth="1.5" />
        <circle cx="12" cy="12" r="9" fill={GREEN} />
        <path d="M7.5 9.5h9a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-5l-2.5 2 .5-2h-2a1.5 1.5 0 0 1-1.5-1.5v-3a1.5 1.5 0 0 1 1.5-1.5z" fill="#fff" />
      </svg>
      <span><strong className="font-semibold text-stone-900">Tech Provider</strong> · WhatsApp Business Platform</span>
    </a>
  )
}

function Point({ icon: Icon, title, children }: { icon: typeof BadgeCheck; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800"><Icon className="h-5 w-5" aria-hidden /></span>
      <div><h3 className="font-semibold">{title}</h3><p className="mt-1 text-sm text-stone-600 leading-relaxed">{children}</p></div>
    </li>
  )
}

/** The section on the sales home page. */
export function WhatsAppPlatform({ cta }: { cta: string }) {
  return (
    <section id="whatsapp" aria-labelledby="wa-title" className="mt-24 scroll-mt-20 bg-gradient-to-b from-emerald-50/70 to-white border-y border-emerald-100">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-20 grid gap-12 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-emerald-800"><BadgeCheck className="h-4 w-4" aria-hidden />Tech Provider · WhatsApp Business Platform</p>
          <h2 id="wa-title" className="mt-4 text-3xl sm:text-4xl font-bold tracking-tight text-balance">Your business on the official WhatsApp Business API, set up for you</h2>
          <p className="mt-4 text-stone-600 leading-relaxed">Baych Lala onboards businesses to Meta's WhatsApp Business Platform as a Tech Provider: the official API, not unofficial tools that put your number at risk.</p>
          <ul className="mt-8 space-y-6">
            <Point icon={ShieldCheck} title="Guided, official onboarding">We connect your WhatsApp Business Account through Meta's own sign-up flow: your business number, your display name and your business verification.</Point>
            <Point icon={MessagesSquare} title="Messages your customers expect">Order confirmations, shipping updates and phone codes go out from your shop automatically, using message templates approved by Meta. Customers reply to the same number.</Point>
            <Point icon={Wallet} title="Your account, your number">The WhatsApp Business Account belongs to your business. Meta bills its messaging charges to you directly; we add no markup.</Point>
          </ul>
          <div className="mt-10 flex flex-col sm:flex-row gap-3 sm:items-center">
            <Link href="/signup" className="inline-flex shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-lg bg-bl-600 text-white px-6 py-3 font-semibold hover:bg-bl-700">{cta}<ArrowRight className="h-4 w-4" aria-hidden /></Link>
            <p className="text-sm text-stone-500">Already selling on WhatsApp? Ask us about moving to the API.</p>
          </div>
        </div>
        <div className="flex flex-col items-center">
          <MessagingMark />
          <p className="mt-4 text-center text-xs text-stone-500 max-w-xs">WhatsApp is a trademark of Meta Platforms, Inc. Baych Lala is an independent company.</p>
        </div>
      </div>
    </section>
  )
}
