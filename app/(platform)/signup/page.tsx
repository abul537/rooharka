import type { Metadata } from 'next'
import Link from 'next/link'
import { getPlatformSettings } from '@/lib/signup/store'
import { getPublicPlans } from '@/lib/signup/public-plans'
import { listAllCities } from '@/lib/address-db'
import { TERMS_VERSION } from '@/lib/signup/rules'
import { PASSWORD_MIN } from '@/lib/auth/password-min'
import SignupForm, { type CityRow } from './SignupForm'

export const metadata: Metadata = { title: 'Create your store' }
export const dynamic = 'force-dynamic'

const isPopular = (p: { limits: unknown }) => !!p.limits && typeof p.limits === 'object' && (p.limits as { popular?: unknown }).popular === true

/**
 * The sign-up page: one card over a full-width photo (CSMI > Sign-ups > "Sign-up page photo"), or over a calm dark
 * background when no photo is set. The plan comes from the pricing page's link (?plan=), else the "popular" plan.
 */
export default async function SignupPage({ searchParams }: { searchParams: Promise<{ plan?: string; offer?: string; interval?: string }> }) {
  const [s, plans, sp, cities] = await Promise.all([getPlatformSettings(), getPublicPlans(), searchParams, listAllCities().catch(() => [])])
  const wa = s.supportWhatsapp ? `https://wa.me/${s.supportWhatsapp.replace(/\D/g, '')}` : null
  const unavailable = !s.signupsOpen ? 'Sign-ups are closed at the moment.' : plans.length === 0 ? 'Plans are being prepared.' : cities.length === 0 ? 'Sign-up is unavailable for a moment.' : null
  const plan = plans.find((p) => p.id === sp.plan) ?? plans.find(isPopular) ?? plans[0]
  // Sent to the browser as compact rows: [id, name, province].
  const cityRows: CityRow[] = cities.map((c) => [c.id, c.name, c.province])

  return (
    <section className="relative isolate -mb-24 flex min-h-[calc(100vh-4rem)] items-center justify-center overflow-hidden bg-stone-900 px-4 py-12 sm:py-16">
      {s.signupImage ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- the owner's own photo, any host */}
          <img src={s.signupImage} alt="" className="absolute inset-0 -z-10 h-full w-full object-cover" referrerPolicy="no-referrer" />
          <div className="absolute inset-0 -z-10 bg-stone-950/45" aria-hidden />
        </>
      ) : (
        <div aria-hidden className="absolute inset-0 -z-10"
          style={{ background: 'radial-gradient(60rem 40rem at 85% 15%, rgba(16,122,87,.35), transparent 60%), radial-gradient(50rem 35rem at 10% 90%, rgba(180,120,60,.22), transparent 60%), linear-gradient(160deg, #1c1917 0%, #292524 55%, #1c1917 100%)' }} />
      )}

      <div className="w-full max-w-[460px] rounded-3xl bg-white px-6 py-9 shadow-2xl shadow-black/30 sm:px-10">
        <h1 className="text-[1.65rem] font-bold tracking-tight text-stone-900 [font-family:var(--font-inter)]">Create your account</h1>
        <p className="mt-2 text-[0.95rem] text-stone-500">{s.trialDays > 0 ? 'Start your store today. No credit card required.' : 'Start your store today.'}</p>

        {unavailable || !plan ? (
          <div className="mt-7 rounded-2xl border border-stone-200 bg-stone-50 p-5">
            <p className="font-semibold">{unavailable}</p>
            <p className="mt-2 text-sm text-stone-600">Please check back soon{s.supportEmail || wa ? ', or get in touch and we will let you know when it opens.' : '.'}</p>
            <p className="mt-3 text-sm">{s.supportEmail && <a className="mr-4 underline" href={`mailto:${s.supportEmail}`}>{s.supportEmail}</a>}{wa && <a className="underline" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp us</a>}</p>
          </div>
        ) : (
          <SignupForm
            plan={{ id: plan.id, name: plan.name, yearly: !!plan.yearly }}
            choosePlan={plans.length > 1}
            interval={sp.interval?.toUpperCase() === 'YEARLY' && plan.yearly ? 'YEARLY' : 'MONTHLY'}
            offer={(sp.offer ?? '').slice(0, 24)}
            trialDays={s.trialDays}
            brand={s.brandName}
            terms={TERMS_VERSION}
            passwordMin={PASSWORD_MIN}
            cities={cityRows}
          />
        )}

        <p className="mt-7 text-center text-sm text-stone-500">Already have an account? <Link href="/admin/login" className="font-semibold text-emerald-700 hover:underline">Sign in</Link></p>
      </div>
    </section>
  )
}
