'use server'

import { completePasswordReset, requestPasswordReset } from '@/lib/auth/reset'

export interface ForgotState { message?: string; error?: string }
export interface ResetState { error?: string; done?: string; dead?: boolean }

export async function forgotAction(_prev: ForgotState, fd: FormData): Promise<ForgotState> {
  const r = await requestPasswordReset(String(fd.get('email') ?? ''))
  return r.ok ? { message: r.message } : { error: r.error }
}

export async function resetAction(_prev: ResetState, fd: FormData): Promise<ResetState> {
  const r = await completePasswordReset({ token: String(fd.get('token') ?? ''), password: String(fd.get('password') ?? ''), confirm: String(fd.get('confirm') ?? '') })
  return r.ok ? { done: r.loginPath } : { error: r.error, dead: r.dead }
}
