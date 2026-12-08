'use server'

import { revalidatePath } from 'next/cache'
import { adminOrError } from '@/lib/auth/guard'
import { audit } from '@/lib/audit'
import { rateLimit } from '@/lib/rate-limit'
import { CsmiError } from '@/lib/csmi/manage-error'
import { addDomain, removeDomain, setPrimaryDomain } from '@/lib/domains/service'
import type { ActionState } from '@/components/admin/ActionForm'

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '')

/** Every domain action: the owner's permission, a gentle limit, a clear message, an audit line. */
async function run(action: string, work: (storeId: string) => Promise<{ message: string; entityId?: string; after?: Record<string, unknown> }>): Promise<ActionState> {
  const g = await adminOrError('settings.edit'); if ('error' in g) return g
  if (!rateLimit(`domains:${g.admin.id}`, 20, 60_000).ok) return { error: 'Too many changes at once. Please wait a minute.' }
  try {
    const d = await work(g.admin.storeId)
    await audit({ storeId: g.admin.storeId, userId: g.admin.id, action: `domain.${action}`, entity: 'StoreDomain', entityId: d.entityId, after: d.after })
    revalidatePath('/admin/domains')
    return { ok: d.message }
  } catch (e) {
    if (e instanceof CsmiError) return { error: e.message }
    console.error(`[domains ${action}]`, e)
    return { error: 'Something went wrong. Nothing was changed; please try again.' }
  }
}

export async function addDomainAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run('add', async (storeId) => {
    const d = await addDomain(storeId, str(fd, 'host'))
    return { message: `${d.host} added. Now create the DNS records shown below where you bought the domain.`, entityId: d.id, after: { host: d.host } }
  })
}

/** "Check now": the page itself checks every domain when it opens, so re-opening it is the check. */
export async function checkDomainsAction(_: ActionState, __: FormData): Promise<ActionState> {
  const g = await adminOrError('settings.edit'); if ('error' in g) return g
  if (!rateLimit(`domains-check:${g.admin.id}`, 30, 60_000).ok) return { error: 'Checked many times just now. Please wait a minute.' }
  revalidatePath('/admin/domains')
  return { ok: 'Checked.' }
}

export async function primaryDomainAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run('primary', async (storeId) => { await setPrimaryDomain(storeId, str(fd, 'domainId')); return { message: 'This is now your main domain.', entityId: str(fd, 'domainId') } })
}

export async function removeDomainAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run('remove', async (storeId) => { const host = await removeDomain(storeId, str(fd, 'domainId')); return { message: `${host} removed. Your shop no longer opens on it.`, entityId: str(fd, 'domainId'), after: { host } } })
}
