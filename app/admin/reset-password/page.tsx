import Link from 'next/link'
import { BaychLalaLogo } from '@/components/brand/BaychLala'
import { readResetLink } from '@/lib/auth/reset'
import { PASSWORD_MIN } from '@/lib/auth/password-min'
import ResetForm from './ResetForm'

export const metadata = { title: 'Choose a new password' }
export const dynamic = 'force-dynamic'

/** The page the emailed link opens. Opening it changes nothing; only pressing "Save new password" does. */
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams
  const link = await readResetLink(token)
  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8">
        <BaychLalaLogo className="h-8 w-auto mb-6" />
        <h1 className="text-2xl font-bold text-slate-900">Choose a new password</h1>
        {link.ok ? (
          <>
            <p className="text-slate-600 mb-6">For the account <strong className="text-slate-900">{link.email}</strong>.</p>
            <ResetForm token={token ?? ''} min={PASSWORD_MIN} />
          </>
        ) : (
          <div className="mt-4 space-y-5">
            <p role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">{link.error}</p>
            <Link href="/admin/forgot-password" className="block w-full text-center rounded-lg bg-slate-900 text-white py-3 font-semibold hover:bg-slate-800">Ask for a new link</Link>
          </div>
        )}
      </div>
    </div>
  )
}
