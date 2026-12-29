import { platformHosts } from '@/lib/platform-host'

/**
 * BAYCH LALA, the platform's own brand marks (files in public/brand, vector SVG from the official logo files).
 *  - BaychLalaLogo:  the full logo (cart mark + wordmark). Sales site, sign-in pages, dashboards.
 *  - PoweredByBaychLala: the "Powered by Baych Lala" badge. Bottom of every shop and of each store's dashboard.
 * Plain <img>: SVG needs no resizing service, stays sharp at every size and is cached by the browser.
 */
export const BRAND = { name: 'Baych Lala', logo: '/brand/baych-lala-logo.svg', badge: '/brand/powered-by-baych-lala.svg', mark: '/brand/baych-lala-mark.svg' } as const

/** The full logo. Height decides the size; the width follows (the artwork is about 5 : 1). */
export function BaychLalaLogo({ className = 'h-8 w-auto' }: { className?: string }) {
  return <img src={BRAND.logo} alt={BRAND.name} width={758} height={150} className={className} decoding="async" />
}

/** The platform's public address, for the badge link: the first PLATFORM_HOST, or none on a computer without one. */
export const platformUrl = (env: string | undefined = process.env.PLATFORM_HOST) => {
  const host = platformHosts(env)[0]
  return host ? `https://${host}` : null
}

/** "Powered by Baych Lala". Links to the platform's site when its address is known (opens in a new tab). */
export function PoweredByBaychLala({ className = 'h-7 w-auto' }: { className?: string }) {
  const img = <img src={BRAND.badge} alt={`Powered by ${BRAND.name}`} width={758} height={152} className={className} loading="lazy" decoding="async" />
  const href = platformUrl()
  return href
    ? <a href={href} target="_blank" rel="noopener" className="inline-block rounded-md opacity-90 transition hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bl-600" title={`Online store by ${BRAND.name}`}>{img}</a>
    : img
}
