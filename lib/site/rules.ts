import type { Getter, Parsed } from '@/lib/admin/settings-rules'

/**
 * What the platform owner can change on the public home page, from CSMI. Pure parsing, so every limit is tested.
 * Anything missing or damaged falls back to the built-in wording, so the public site can never render empty.
 */
export const ICONS = ['map', 'shield', 'truck', 'wallet', 'package', 'users', 'lock', 'globe', 'banknote', 'star', 'zap', 'heart', 'chart', 'phone', 'clock', 'check'] as const
export type IconKey = (typeof ICONS)[number]

export interface SiteFeature { icon: IconKey; title: string; text: string }
export interface SiteFaq { q: string; a: string }
/** `highlights` = the sales-pitch sections (order check beside the headline, problems, three spotlights, promises). */
export interface SiteSections { highlights: boolean; features: boolean; compare: boolean; steps: boolean; pricing: boolean; faq: boolean; clients: boolean }
export interface SiteContent {
  heroBadge: string; heroTitle: string; heroText: string; ctaNote: string
  worksWith: string[]
  featuresTitle: string; featuresIntro: string
  features: SiteFeature[]
  faq: SiteFaq[]
  sections: SiteSections
  clientsTitle: string
  /** Show the real number of stores on the platform ("42 stores run on Baych Lala"). Never invented: it is counted. */
  showStoreCount: boolean
}

export const MAX_FEATURES = 12
export const MAX_FAQ = 12

export const DEFAULT_SITE: SiteContent = {
  heroBadge: 'Made for online sellers in Pakistan',
  heroTitle: 'The online store that stops fake COD orders before they ship',
  heroText: 'Every cash-on-delivery order is checked in seconds against a trust network shared by every shop on the platform. Couriers, customer updates and your shop counter run from one dashboard, with zero commission on your sales.',
  ctaNote: 'No card needed. Set up in minutes.',
  worksWith: ['Cash on delivery', 'JazzCash', 'Easypaisa', 'PostEx', 'Leopards', 'TCS', 'SMS and WhatsApp', 'English and Urdu'],
  featuresTitle: 'Everything else you need to grow',
  featuresIntro: 'The tools that turn visitors into buyers and keep a growing shop organised.',
  features: [
    { icon: 'star', title: 'Verified buyer reviews', text: 'You approve every review before it shows. A review is marked “verified buyer” only when the order was really delivered, so nobody can fake it.' },
    { icon: 'zap', title: 'Product pages that sell', text: 'Trust badges, “Only 3 left” warnings, a sticky Buy button on phones, questions and answers, and your own button and guarantee text.' },
    { icon: 'heart', title: 'Win back unfinished checkouts', text: 'See shoppers who typed their name and number but did not order, and message them on WhatsApp in one tap.' },
    { icon: 'banknote', title: 'Discount codes for every campaign', text: 'Percentage or fixed amount, minimum order, start and end dates, total uses and once per phone number. Ready for Eid sales and influencers.' },
    { icon: 'chart', title: 'Ad tracking that learns who buys', text: 'Views, add to cart, checkout and purchases go to your Meta, TikTok and Google Analytics accounts, so your ads find more buyers.' },
    { icon: 'clock', title: 'Live visitors and real shop speed', text: 'See who is on your shop right now, sales by day, best sellers and low stock, plus your shop’s speed measured on real visitors’ phones.' },
    { icon: 'users', title: 'Staff logins with roles', text: 'Give each person only the pages their job needs, with private notes on orders for your team.' },
    { icon: 'package', title: 'Returns and refunds, done properly', text: 'Customers ask from the tracking page, you approve or decline with a reason, items go back into stock and the refund is recorded.' },
    { icon: 'check', title: 'Bulk import and AI descriptions', text: 'Add products or update prices and stock from Excel or Google Sheets in one go, and write product descriptions in seconds.' },
    { icon: 'map', title: 'Pakistan address dropdowns', text: 'Customers pick province, city and locality from a full Pakistan list instead of typing. Cleaner addresses, fewer failed deliveries.' },
    { icon: 'globe', title: 'Your own .pk or .com address', text: 'Start on a free address, connect your own domain with step-by-step help, and run your shop in English or Urdu.' },
    { icon: 'lock', title: 'Security built in', text: 'Two-step sign-in, lockout after wrong passwords, encrypted keys, and each shop’s data kept strictly apart.' },
  ],
  faq: [
    { q: 'How does the fake-order check work?', a: 'Every cash-on-delivery order is checked in seconds: the phone number, the buyer’s history, how many orders the number placed today, an unusually large first order, and parcels delivered or refused at every shop on the platform. You get one answer per order: clear, hold for review or block. You can always overrule it.' },
    { q: 'Can other shops see my customers?', a: 'No. The trust network shares counts only, such as “2 parcels to this number came back”. No shop ever sees another shop’s customers, products or sales.' },
    { q: 'Do you take a commission or hold my money?', a: 'No. Customers pay you directly by cash on delivery, JazzCash or Easypaisa. You pay a monthly plan, with no cut of your sales.' },
    { q: 'Which couriers can I use?', a: 'PostEx and Leopards can be booked and tracked from your dashboard, and PostEx can book every new order automatically. TCS and any other local company work by entering the tracking number.' },
    { q: 'Can I sell in my physical shop too?', a: 'Yes. Counter sales use the same products and stock as your website, with barcode scanning, split payments and printed receipts.' },
    { q: 'Can you set up the WhatsApp Business API for my business?', a: 'Yes. Baych Lala is a Tech Provider on Meta’s WhatsApp Business Platform. We connect your WhatsApp Business Account through Meta’s official sign-up, and your shop then sends order updates and phone codes on WhatsApp automatically. The account stays yours, and Meta bills its messaging charges to you directly.' },
    { q: 'Who pays for SMS, WhatsApp and couriers?', a: 'You do, directly to those companies, on your own accounts. We never add a markup and the platform is not in the middle of that money.' },
    { q: 'Do I need my own domain?', a: 'No. Your store starts on a free address. You can connect your own .pk or .com domain later with step-by-step help.' },
    { q: 'How much does it cost?', a: 'Plans are listed under Pricing, including which features each plan has. You start with a free trial, and no card is needed to begin.' },
  ],
  sections: { highlights: true, features: true, compare: true, steps: true, pricing: true, faq: true, clients: true },
  clientsTitle: 'Trusted by growing brands',
  showStoreCount: false,
}

const s = (v: unknown, max: number, fallback: string) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback)
const isIcon = (v: unknown): v is IconKey => typeof v === 'string' && (ICONS as readonly string[]).includes(v)

/** Reads the stored JSON defensively: every field is checked and falls back to the built-in text. */
export function readSite(raw: unknown): SiteContent {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const features = Array.isArray(v.features)
    ? v.features.flatMap((f): SiteFeature[] => {
        const o = (f && typeof f === 'object' ? f : {}) as Record<string, unknown>
        const title = s(o.title, 60, ''), text = s(o.text, 300, '')
        return title && text ? [{ icon: isIcon(o.icon) ? o.icon : 'star', title, text }] : []
      }).slice(0, MAX_FEATURES)
    : []
  const faq = Array.isArray(v.faq)
    ? v.faq.flatMap((f): SiteFaq[] => {
        const o = (f && typeof f === 'object' ? f : {}) as Record<string, unknown>
        const q = s(o.q, 120, ''), a = s(o.a, 600, '')
        return q && a ? [{ q, a }] : []
      }).slice(0, MAX_FAQ)
    : []
  const sec = (v.sections && typeof v.sections === 'object' ? v.sections : {}) as Record<string, unknown>
  const flag = (k: keyof SiteSections) => (typeof sec[k] === 'boolean' ? (sec[k] as boolean) : DEFAULT_SITE.sections[k])
  const works = Array.isArray(v.worksWith) ? v.worksWith.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim().slice(0, 30)).slice(0, 12) : null
  return {
    heroBadge: s(v.heroBadge, 60, DEFAULT_SITE.heroBadge),
    heroTitle: s(v.heroTitle, 120, DEFAULT_SITE.heroTitle),
    heroText: s(v.heroText, 300, DEFAULT_SITE.heroText),
    ctaNote: s(v.ctaNote, 80, DEFAULT_SITE.ctaNote),
    worksWith: works && works.length ? works : DEFAULT_SITE.worksWith,
    featuresTitle: s(v.featuresTitle, 80, DEFAULT_SITE.featuresTitle),
    featuresIntro: s(v.featuresIntro, 200, DEFAULT_SITE.featuresIntro),
    features: features.length ? features : DEFAULT_SITE.features,
    faq: faq.length ? faq : DEFAULT_SITE.faq,
    sections: { highlights: flag('highlights'), features: flag('features'), compare: flag('compare'), steps: flag('steps'), pricing: flag('pricing'), faq: flag('faq'), clients: flag('clients') },
    clientsTitle: s(v.clientsTitle, 80, DEFAULT_SITE.clientsTitle),
    showStoreCount: v.showStoreCount === true,
  }
}

// ---------------------------------------------------- list <-> text (the editor uses one line per item)
export const featuresToText = (f: SiteFeature[]) => f.map((x) => `${x.icon} | ${x.title} | ${x.text}`).join('\n')
export const faqToText = (f: SiteFaq[]) => f.map((x) => `${x.q} | ${x.a}`).join('\n')

const lines = (t: string) => t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)

export function parseFeatures(t: string): Parsed<SiteFeature[]> {
  const out: SiteFeature[] = []
  for (const [i, line] of lines(t).entries()) {
    const [icon, title, ...rest] = line.split('|').map((x) => x.trim())
    const text = rest.join(' | ')
    if (!isIcon(icon)) return { ok: false, error: `Feature line ${i + 1}: the first part must be one of these icons: ${ICONS.join(', ')}.` }
    if (!title || title.length > 60) return { ok: false, error: `Feature line ${i + 1}: the title must be 1 to 60 characters.` }
    if (!text || text.length > 300) return { ok: false, error: `Feature line ${i + 1}: the description must be 1 to 300 characters.` }
    if (/[<>]/.test(line)) return { ok: false, error: `Feature line ${i + 1}: do not use < or >.` }
    out.push({ icon, title, text })
  }
  if (out.length === 0) return { ok: false, error: 'Add at least one feature (or leave the box as it was).' }
  if (out.length > MAX_FEATURES) return { ok: false, error: `Use at most ${MAX_FEATURES} features.` }
  return { ok: true, value: out }
}

export function parseFaq(t: string): Parsed<SiteFaq[]> {
  const out: SiteFaq[] = []
  for (const [i, line] of lines(t).entries()) {
    const [q, ...rest] = line.split('|').map((x) => x.trim())
    const a = rest.join(' | ')
    if (!q || q.length > 120) return { ok: false, error: `Question line ${i + 1}: the question must be 1 to 120 characters.` }
    if (!a || a.length > 600) return { ok: false, error: `Question line ${i + 1}: the answer must be 1 to 600 characters.` }
    if (/[<>]/.test(line)) return { ok: false, error: `Question line ${i + 1}: do not use < or >.` }
    out.push({ q, a })
  }
  if (out.length === 0) return { ok: false, error: 'Add at least one question.' }
  if (out.length > MAX_FAQ) return { ok: false, error: `Use at most ${MAX_FAQ} questions.` }
  return { ok: true, value: out }
}

const text = (g: Getter, k: string) => String(g.get(k) ?? '').trim().replace(/\s+/g, ' ')

export function parseSiteForm(g: Getter): Parsed<SiteContent> {
  const lim = (k: string, label: string, min: number, max: number): string | { error: string } => {
    const v = text(g, k)
    if (v.length < min || v.length > max) return { error: `${label} must be ${min} to ${max} characters.` }
    if (/[<>]/.test(v)) return { error: `${label}: do not use < or >.` }
    return v
  }
  const fields = {
    heroBadge: lim('heroBadge', 'The badge', 2, 60), heroTitle: lim('heroTitle', 'The main headline', 5, 120), heroText: lim('heroText', 'The headline text', 5, 300),
    ctaNote: lim('ctaNote', 'The note under the buttons', 0, 80), featuresTitle: lim('featuresTitle', 'The features heading', 3, 80), featuresIntro: lim('featuresIntro', 'The features intro', 0, 200),
    clientsTitle: lim('clientsTitle', 'The clients heading', 3, 80),
  }
  for (const v of Object.values(fields)) if (typeof v !== 'string') return { ok: false, error: v.error }
  const works = String(g.get('worksWith') ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  if (works.length === 0 || works.length > 12 || works.some((w) => w.length > 30 || /[<>]/.test(w))) return { ok: false, error: 'List 1 to 12 names separated by commas, each up to 30 characters.' }
  const features = parseFeatures(String(g.get('features') ?? '')); if (!features.ok) return features
  const faq = parseFaq(String(g.get('faq') ?? '')); if (!faq.ok) return faq
  const on = (k: string) => g.get(k) === 'on'
  return {
    ok: true,
    value: {
      ...(fields as Record<keyof typeof fields, string>), worksWith: works, features: features.value, faq: faq.value,
      sections: { highlights: on('sec_highlights'), features: on('sec_features'), compare: on('sec_compare'), steps: on('sec_steps'), pricing: on('sec_pricing'), faq: on('sec_faq'), clients: on('sec_clients') },
      showStoreCount: on('showStoreCount'),
    },
  }
}
