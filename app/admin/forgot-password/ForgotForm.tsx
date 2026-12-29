'use client'

import { useActionState } from 'react'
import { forgotAction, type ForgotState } from './actions'

const input = 'w-full rounded-lg border border-slate-300 px-4 py-3 focus:ring-2 focus:ring-bl-500 focus:border-bl-500'

export default function ForgotForm() {
  const [state, action, pending] = useActionState<ForgotState, FormData>(forgotAction, {})
  if (state.message) return <p role="status" className="rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-3 text-sm leading-relaxed">{state.message}</p>
  return (
    <form action={action} className="space-y-5">
      <div>
        <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1">Email</label>
        <input id="email" name="email" type="email" required autoComplete="username" autoFocus maxLength={254} className={input} />
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">{state.error}</p>}
      <button type="submit" disabled={pending} className="w-full rounded-lg bg-slate-900 text-white py-3 font-semibold hover:bg-slate-800 disabled:opacity-60">{pending ? 'Sending…' : 'Send me a link'}</button>
    </form>
  )
}
