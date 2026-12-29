'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { resetAction, type ResetState } from '../forgot-password/actions'

const input = 'w-full rounded-lg border border-slate-300 px-4 py-3 focus:ring-2 focus:ring-bl-500 focus:border-bl-500'

export default function ResetForm({ token, min }: { token: string; min: number }) {
  const [state, action, pending] = useActionState<ResetState, FormData>(resetAction, {})
  const [show, setShow] = useState(false)
  if (state.done) return (
    <div className="space-y-5">
      <p role="status" className="rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-3 text-sm">Your password has been changed. For your safety, every browser signed in to this account has been signed out.</p>
      <Link href={state.done} className="block w-full text-center rounded-lg bg-slate-900 text-white py-3 font-semibold hover:bg-slate-800">Sign in</Link>
    </div>
  )
  if (state.dead) return (
    <div className="space-y-5">
      <p role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">{state.error}</p>
      <Link href="/admin/forgot-password" className="block w-full text-center rounded-lg bg-slate-900 text-white py-3 font-semibold hover:bg-slate-800">Ask for a new link</Link>
    </div>
  )
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="token" value={token} />
      <div>
        <div className="flex items-center justify-between mb-1">
          <label htmlFor="password" className="block text-sm font-medium text-slate-700">New password</label>
          <button type="button" onClick={() => setShow((v) => !v)} className="text-sm text-slate-600 underline">{show ? 'Hide' : 'Show'}</button>
        </div>
        <input id="password" name="password" type={show ? 'text' : 'password'} required minLength={min} maxLength={128} autoComplete="new-password" autoFocus className={input} />
        <p className="text-xs text-slate-500 mt-1.5">At least {min} characters. Avoid common passwords and your email name.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="block text-sm font-medium text-slate-700 mb-1">Type it again</label>
        <input id="confirm" name="confirm" type={show ? 'text' : 'password'} required minLength={min} maxLength={128} autoComplete="new-password" className={input} />
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">{state.error}</p>}
      <button type="submit" disabled={pending} className="w-full rounded-lg bg-slate-900 text-white py-3 font-semibold hover:bg-slate-800 disabled:opacity-60">{pending ? 'Saving…' : 'Save new password'}</button>
    </form>
  )
}
