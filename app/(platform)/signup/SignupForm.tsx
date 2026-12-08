'use client'

import { startTransition, useActionState, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ChevronDown } from 'lucide-react'
import { signupAction, type SignupState } from './actions'
import { INDUSTRIES } from '@/lib/signup/industries'

/** [id, name, province] from the cities table. */
export type CityRow = [string, string, string]

const field = 'w-full h-[52px] rounded-xl border border-stone-300 bg-white px-4 text-[0.95rem] text-stone-900 placeholder:text-stone-500 transition focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/25'
const sr = 'sr-only'

interface Props {
  plan: { id: string; name: string; yearly: boolean }
  /** More than one plan is on offer: show which one was picked, with a way to change it. */
  choosePlan: boolean
  interval: 'MONTHLY' | 'YEARLY'
  offer: string
  trialDays: number
  brand: string
  terms: string
  passwordMin: number
  cities: CityRow[]
}

export default function SignupForm({ plan, choosePlan, interval, offer, trialDays, brand, terms, passwordMin, cities }: Props) {
  const [state, action, pending] = useActionState<SignupState, FormData>(signupAction, {})
  const v = state.values ?? {}
  const [showPw, setShowPw] = useState(false)
  const [industry, setIndustry] = useState(v.industry ?? '')
  const [cityError, setCityError] = useState('')
  const cityRef = useRef<HTMLInputElement>(null)

  return (
    <form
      action={action}
      className="mt-7 space-y-4"
      onSubmit={(e) => {
        // The city is chosen from a list, so a typed name that matches no city must be fixed before sending.
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        if (!fd.get('cityId')) { setCityError('Choose your city from the list.'); cityRef.current?.focus(); return }
        // Sent by hand (not through the form's action) so React does not clear the form when the server answers with a
        // message: everything typed, the password included, stays for the person to correct.
        startTransition(() => action(fd))
      }}
    >
      {choosePlan && (
        <p className="-mt-3 mb-5 text-sm text-stone-500">
          Plan: <span className="font-medium text-stone-800">{plan.name}</span>{trialDays > 0 && <> · {trialDays}-day free trial</>} · <a href="/pricing" className="font-medium text-emerald-700 hover:underline">Change</a>
        </p>
      )}
      <input type="hidden" name="planId" value={plan.id} />
      <input type="hidden" name="interval" value={v.interval === 'YEARLY' && plan.yearly ? 'YEARLY' : interval} />
      <input type="hidden" name="offerCode" value={v.offerCode ?? offer} />
      <input type="hidden" name="terms" value={terms} />

      <label className="block"><span className={sr}>Store name</span>
        <input name="storeName" required minLength={2} maxLength={50} defaultValue={v.storeName} placeholder="Store name" autoComplete="organization" className={field} /></label>

      <label className="relative block"><span className={sr}>Industry</span>
        <select name="industry" aria-label="Industry" required value={industry} onChange={(e) => setIndustry(e.target.value)} className={`${field} appearance-none pr-11 invalid:text-stone-500`}>
          <option value="" disabled hidden>Industry</option>
          {INDUSTRIES.map((i) => <option key={i.key} value={i.key} className="text-stone-900">{i.label}</option>)}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-500" /></label>

      <label className="block"><span className={sr}>Full name</span>
        <input name="ownerName" required minLength={2} maxLength={60} defaultValue={v.ownerName} placeholder="Full name" autoComplete="name" className={field} /></label>

      <label className="block"><span className={sr}>Email address</span>
        <input name="email" type="email" required maxLength={254} defaultValue={v.email} placeholder="Email address" autoComplete="email" autoCapitalize="none" spellCheck={false} className={field} /></label>

      <div>
        <label className="relative block"><span className={sr}>Password</span>
          <input name="password" type={showPw ? 'text' : 'password'} required minLength={passwordMin} maxLength={128} placeholder="Password" autoComplete="new-password" aria-describedby="pw-hint" className={`${field} pr-[5.5rem]`} />
          <button type="button" onClick={() => setShowPw((s) => !s)} aria-pressed={showPw} aria-label={showPw ? 'Hide password' : 'Show password'}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg bg-stone-100 px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-200">{showPw ? 'Hide' : 'Show'}</button></label>
        <p id="pw-hint" className="mt-1.5 text-[0.8rem] text-stone-500">Min length: {passwordMin} characters</p>
      </div>

      <CityPicker cities={cities} initial={v.cityId} inputRef={cityRef} error={cityError} onChange={() => setCityError('')} />

      <label className="flex h-[52px] items-center rounded-xl border border-stone-300 bg-white transition focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/25">
        <span className={sr}>Mobile number</span>
        <span className="flex h-full shrink-0 items-center gap-2 pl-4 pr-1 text-[0.95rem] text-stone-900" aria-hidden><PkFlag /> +92</span>
        <input name="phone" type="tel" inputMode="numeric" required maxLength={13} defaultValue={v.phone?.replace(/^\+?92/, '')} placeholder="301 2345678" autoComplete="tel-national"
          pattern="\s*0?3[0-9]{2}\s?[0-9]{7}\s*" title="A Pakistani mobile number, like 301 2345678"
          className="h-full min-w-0 flex-1 rounded-r-xl bg-transparent px-3 text-[0.95rem] text-stone-900 placeholder:text-stone-400 focus:outline-none" /></label>

      {/* Honeypot: invisible to people, tempting to bots. */}
      <div aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>

      <p className="pt-3 text-center text-[0.8rem] text-stone-500">
        By creating your store, you agree to the {brand} <a href="/terms" target="_blank" className="font-semibold text-emerald-700 hover:underline">Terms of Service</a> and <a href="/privacy" target="_blank" className="font-semibold text-emerald-700 hover:underline">Privacy Policy</a>.
      </p>

      {state.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{state.error}</p>}

      <button disabled={pending} className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 text-[0.95rem] font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-60">
        {pending ? 'Creating your store…' : <>Create my store <span aria-hidden>→</span></>}
      </button>
    </form>
  )
}

// ------------------------------------------------------------------ city picker
const POPULAR = ['Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta', 'Hyderabad', 'Gujranwala', 'Sialkot']
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
const MAX_SHOWN = 80

/**
 * A searchable "City" box (about 1,000 cities is too many to scroll). Type a few letters and pick from the list with
 * the mouse or the arrow keys and Enter. Built on the standard combobox pattern, so screen readers announce it.
 * Only a city from the list can be chosen: its id goes in the hidden "cityId" field.
 */
function CityPicker({ cities, initial, inputRef, error, onChange }: { cities: CityRow[]; initial?: string; inputRef: RefObject<HTMLInputElement | null>; error: string; onChange: () => void }) {
  const listId = useId()
  const start = initial ? cities.find((c) => c[0] === initial) : undefined
  const [chosen, setChosen] = useState<CityRow | undefined>(start)
  const [query, setQuery] = useState(start?.[1] ?? '')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const indexed = useMemo(() => cities.map((c) => ({ c, key: norm(c[1]) })), [cities])
  const popular = useMemo(() => POPULAR.map((n) => cities.find((c) => c[1].toLowerCase() === n.toLowerCase())).filter((c): c is CityRow => !!c), [cities])
  const results = useMemo(() => {
    const q = norm(query)
    if (!q || (chosen && query === chosen[1])) return { rows: [...popular, ...cities.filter((c) => !popular.includes(c))].slice(0, MAX_SHOWN), popularCount: popular.length }
    const starts: CityRow[] = [], inside: CityRow[] = []
    for (const { c, key } of indexed) {
      if (key.startsWith(q)) starts.push(c)
      else if (key.includes(q)) inside.push(c)
      if (starts.length >= MAX_SHOWN) break
    }
    return { rows: [...starts, ...inside].slice(0, MAX_SHOWN), popularCount: 0 }
  }, [query, chosen, indexed, popular, cities])

  const pick = (c: CityRow) => { setChosen(c); setQuery(c[1]); setOpen(false); onChange() }
  const move = (to: number) => {
    const n = Math.max(0, Math.min(results.rows.length - 1, to))
    setActive(n)
    const row = results.rows[n]
    if (row) document.getElementById(`${listId}-${row[0]}`)?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <div className="relative">
      <label className="relative block"><span className="sr-only">City</span>
        <input
          ref={inputRef} role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" aria-invalid={!!error || undefined}
          aria-activedescendant={open && results.rows[active] ? `${listId}-${results.rows[active][0]}` : undefined}
          value={query} placeholder="City" autoComplete="off" spellCheck={false}
          className={`${field} pr-11 ${error ? 'border-red-400' : ''}`}
          onFocus={() => { setOpen(true); setActive(0) }}
          onClick={() => setOpen(true)}
          onChange={(e) => { setQuery(e.target.value); setChosen(undefined); setOpen(true); setActive(0); onChange() }}
          onBlur={() => {
            setOpen(false)
            // A typed name that is exactly one city counts as choosing it; anything else waits for a choice.
            if (!chosen) { const q = norm(query); const exact = q ? cities.filter((c) => norm(c[1]) === q) : []; if (exact.length === 1) pick(exact[0]) }
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) setOpen(true); else move(active + 1) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); move(active - 1) }
            else if (e.key === 'Enter' && open) { e.preventDefault(); const c = results.rows[active]; if (c) pick(c) }
            else if (e.key === 'Escape') setOpen(false)
          }}
        />
        <ChevronDown aria-hidden className={`pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-500 transition ${open ? 'rotate-180' : ''}`} />
      </label>
      <input type="hidden" name="cityId" value={chosen?.[0] ?? ''} />
      {error && <p className="mt-1.5 text-[0.8rem] text-red-700" role="alert">{error}</p>}

      {open && (
        <ul id={listId} role="listbox" aria-label="Cities"
          className="absolute z-30 mt-1.5 max-h-64 w-full overflow-auto rounded-xl border border-stone-200 bg-white py-1.5 shadow-xl"
          onMouseDown={(e) => e.preventDefault() /* keep focus in the box while clicking */}>
          {results.rows.length === 0 && <li className="px-4 py-3 text-sm text-stone-500">No city matches “{query}”. Check the spelling, or choose the nearest city.</li>}
          {results.popularCount > 0 && <li role="presentation" className="px-4 pb-1 pt-1.5 text-[0.7rem] font-semibold uppercase tracking-wide text-stone-400">Popular</li>}
          {results.rows.map((c, i) => (
            <FragmentRow key={c[0]} divider={results.popularCount > 0 && i === results.popularCount}>
              <li id={`${listId}-${c[0]}`} role="option" aria-selected={chosen?.[0] === c[0]}
                onMouseEnter={() => setActive(i)} onClick={() => pick(c)}
                className={`flex cursor-pointer items-baseline justify-between gap-3 px-4 py-2 text-[0.95rem] ${i === active ? 'bg-emerald-50 text-emerald-900' : 'text-stone-800'}`}>
                <span className="truncate">{c[1]}</span><span className="shrink-0 text-xs text-stone-400">{c[2]}</span>
              </li>
            </FragmentRow>
          ))}
          {results.rows.length === MAX_SHOWN && <li role="presentation" className="px-4 py-2 text-xs text-stone-400">Type to search all {cities.length.toLocaleString('en')} cities</li>}
        </ul>
      )}
    </div>
  )
}

function FragmentRow({ divider, children }: { divider: boolean; children: ReactNode }) {
  return <>{divider && <li role="presentation" className="px-4 pb-1 pt-3 text-[0.7rem] font-semibold uppercase tracking-wide text-stone-400">All cities</li>}{children}</>
}

/** Pakistan's flag, drawn (flag emoji show as "PK" letters on Windows). */
function PkFlag() {
  return (
    <svg viewBox="0 0 30 20" className="h-[15px] w-[22px] shrink-0 rounded-[2px] ring-1 ring-black/10">
      <rect width="30" height="20" fill="#01411C" />
      <rect width="7.5" height="20" fill="#fff" />
      <circle cx="19.5" cy="10" r="5.6" fill="#fff" />
      <circle cx="21" cy="8.9" r="5" fill="#01411C" />
      <path fill="#fff" d="m22.6 5.9.55 1.7h1.78l-1.44 1.05.55 1.7-1.44-1.05-1.44 1.05.55-1.7-1.44-1.05h1.78z" />
    </svg>
  )
}
