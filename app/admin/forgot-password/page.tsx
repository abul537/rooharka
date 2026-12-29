import Link from 'next/link'
import { BaychLalaLogo } from '@/components/brand/BaychLala'
import ForgotForm from './ForgotForm'

export const metadata = { title: 'Forgot your password' }

/** "Forgot your password?" for everyone with a login: store owners and staff, and platform (CSMI) staff. */
export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ area?: string }> }) {
  const { area } = await searchParams
  const back = area === 'csmi' ? '/csmi/login' : '/admin/login'
  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8">
        <BaychLalaLogo className="h-8 w-auto mb-6" />
        <h1 className="text-2xl font-bold text-slate-900">Forgot your password?</h1>
        <p className="text-slate-600 mb-6">Enter the email you sign in with. We'll send you a link to choose a new password.</p>
        <ForgotForm />
        <p className="mt-6 text-sm text-center"><Link href={back} className="text-slate-600 underline">Back to sign in</Link></p>
      </div>
    </div>
  )
}
