'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { audit } from '@/lib/audit'
import { runJob } from '@/lib/jobs'
import { platformOrError } from '@/lib/csmi/guard'
import { parseOverrides } from '@/lib/plans/catalog'
import { CsmiError, installRecommendedPlans, addDomain, createStore, removeDomain, setDomainLive, deleteCost, markInvoicePaid, runBilling, saveCost, savePlan, saveSubscription, setServiceFee, setStoreEntitlements, setStoreStatus, voidInvoice } from '@/lib/csmi/manage'
import { parseCost, parseMarkPaid, parseNewStore, parsePlan, parseServiceFee, parseStoreStatus, parseSubscription } from '@/lib/csmi/forms'
import { parseDomainInput } from '@/lib/domains'
import { lookupDomain } from '@/lib/dns-check'
import { normalizeHost } from '@/lib/domains'
import { platformOrigin } from '@/lib/platform-host'
import { parseSettingsForm } from '@/lib/signup/settings'
import { savePlatformSettings } from '@/lib/signup/store'
import { approveSignup, rejectSignup } from '@/lib/signup/service'
import { decideService, decideShop } from '@/lib/approvals/service'
import { parsePosMode, parseStoreStaffLimit } from '@/lib/entitlements/rules'
import { parseOffer } from '@/lib/offers/rules'
import { parseBanner } from '@/lib/banners/rules'
import { getPlatformStorage, savePlatformStorage, signSiteUpload, verifySiteUpload } from '@/lib/media/storage'
import { parseStorageForm } from '@/lib/media/storage-rules'
import { testConnection } from '@/lib/services/connection-test'
import { getHosting, saveHosting, testHosting } from '@/lib/domains/hosting'
import { parseHostingForm } from '@/lib/domains/connect-rules'
import type { SignedUpload, UploadReport } from '@/lib/media/cloudinary'
import { parseSiteForm } from '@/lib/site/rules'
import { resetSiteContent, saveSiteContent } from '@/lib/site/store'
import { parseClient } from '@/lib/showcase/rules'
import { deleteClient, saveClient } from '@/lib/showcase/service'
import { deleteBanner, saveBanner } from '@/lib/banners/service'
import { saveOffer } from '@/lib/offers/service'
import type { Parsed } from '@/lib/admin/settings-rules'
import type { ActionState } from '@/components/admin/ActionForm'

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '')
const must = <T,>(p: Parsed<T>): T => { if (!p.ok) throw new CsmiError(p.error); return p.value }

interface Done { message: string; storeId?: string | null; entity: string; entityId?: string; after?: unknown }

/** Same pipeline for every CSMI action: owner permission -> work -> audit -> refresh. Money and stores need `csmi.manage`. */
async function manage(action: string, work: () => Promise<Done>, paths: string[] = ['/csmi']): Promise<ActionState> {
  const g = await platformOrError('csmi.manage')
  if ('error' in g) return g
  try {
    const d = await work()
    await audit({ storeId: d.storeId ?? null, userId: g.user.id, action: `csmi.${action}`, entity: d.entity, entityId: d.entityId, after: d.after })
    for (const p of ['/csmi', ...paths]) revalidatePath(p)
    return { ok: d.message }
  } catch (e) {
    if (e instanceof CsmiError) return { error: e.message }
    console.error(`[csmi ${action}]`, e)
    return { error: 'Something went wrong. Nothing was changed; please try again.' }
  }
}

export async function createStoreAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const g = await platformOrError('csmi.manage'); if ('error' in g) return g
  let id: string
  try {
    const input = must(parseNewStore(fd))
    const store = await createStore(input)
    id = store.id
    await audit({ storeId: store.id, userId: g.user.id, action: 'csmi.store.create', entity: 'Store', entityId: store.id, after: { slug: store.slug } })
  } catch (e) {
    if (e instanceof CsmiError) return { error: e.message }
    console.error('[csmi store create]', e)
    return { error: 'Something went wrong. Nothing was changed; please try again.' }
  }
  revalidatePath('/csmi'); revalidatePath('/csmi/stores')
  redirect(`/csmi/stores/${id}`)
}

export async function setStatusAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const storeId = str(fd, 'storeId')
  return manage('store.status', async () => {
    const r = await setStoreStatus(storeId, must(parseStoreStatus(fd)))
    return { message: `${r.name} is now ${r.after.replace('_', ' ').toLowerCase()}.${r.after === 'SUSPENDED' ? ' Its shop closes to customers within 30 seconds.' : ''}`, storeId, entity: 'Store', entityId: storeId, after: { from: r.before, to: r.after, reason: str(fd, 'reason').slice(0, 200) } }
  }, ['/csmi/stores', `/csmi/stores/${storeId}`])
}

export async function saveSubscriptionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const storeId = str(fd, 'storeId')
  return manage('subscription.save', async () => {
    const input = must(parseSubscription(fd))
    const r = await saveSubscription(storeId, input)
    return { message: `Subscription saved: ${r.planName}.`, storeId, entity: 'Subscription', entityId: storeId, after: input }
  }, ['/csmi/stores', `/csmi/stores/${storeId}`])
}

export async function savePlanAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'planId') || null
  return manage('plan.save', async () => {
    const input = must(parsePlan(fd))
    const saved = await savePlan(id, input)
    return { message: id ? 'Plan saved.' : 'Plan added.', entity: 'Plan', entityId: saved, after: input }
  }, ['/csmi/plans', '/pricing', '/platform', '/signup'])
}

/** Creates the recommended Basic and Pro plans; with "refresh", brings existing ones up to the recommended features and limits (prices kept). */
export async function installPlansAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const refresh = fd.get('refresh') === 'on'
  return manage('plan.install', async () => {
    const r = await installRecommendedPlans(refresh)
    const parts = [r.created.length ? `Created: ${r.created.join(', ')}.` : '', r.refreshed.length ? `Updated features and limits (prices kept): ${r.refreshed.join(', ')}.` : '', r.kept.length ? `Already there, left as they are: ${r.kept.join(', ')}.` : '']
    return { message: parts.filter(Boolean).join(' '), entity: 'Plan', after: r }
  }, ['/csmi/plans', '/pricing', '/platform', '/signup'])
}

export async function saveCostAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'costId') || null
  return manage('cost.save', async () => {
    const input = must(parseCost(fd))
    const saved = await saveCost(id, input)
    return { message: id ? 'Cost saved.' : 'Cost added.', storeId: input.storeId, entity: 'PlatformCost', entityId: saved, after: input }
  }, ['/csmi/costs'])
}

export async function deleteCostAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'costId')
  return manage('cost.delete', async () => { await deleteCost(id); return { message: 'Cost deleted.', entity: 'PlatformCost', entityId: id } }, ['/csmi/costs'])
}

export async function setServiceFeeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return manage('service.fee', async () => {
    const { key, fee, requiresApproval } = must(parseServiceFee(fd))
    await setServiceFee(key, fee, requiresApproval)
    return { message: `Saved. ${requiresApproval ? 'Stores must ask you before using this service.' : 'Stores can switch this service on themselves.'} The fee is counted in revenue for stores that use it.`, entity: 'ServiceCatalog', entityId: key, after: { fee, requiresApproval } }
  }, ['/csmi/services'])
}

export async function runBillingAction(_: ActionState): Promise<ActionState> {
  return manage('billing.run', async () => {
    const o = await runJob('billing', 'manual', () => runBilling())
    if (o.status === 'busy') throw new CsmiError('Billing is already running (started a moment ago). Please wait a minute and refresh.')
    if (o.status === 'failed') throw new CsmiError(`Billing stopped with a problem: ${o.error}`)
    const r = o.result
    return {
      message: `Billing done: ${r.invoicesCreated} invoice(s) created, ${r.trialsConverted} trial(s) ended and moved to paid, ${r.periodsRolled} period(s) moved on, ${r.markedOverdue} marked overdue${r.skippedFree ? `, ${r.skippedFree} free skipped` : ''}${r.failed ? `. ${r.failed} store(s) could not be billed: check the server log and run billing again` : ''}.`,
      entity: 'Invoice', after: r,
    }
  }, ['/csmi/billing', '/csmi/stores'])
}

export async function markPaidAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'invoiceId')
  return manage('invoice.paid', async () => {
    const p = must(parseMarkPaid(fd))
    const r = await markInvoicePaid(id, p.method, p.reference)
    return { message: `Invoice ${r.number} marked as paid.`, storeId: r.storeId, entity: 'Invoice', entityId: id, after: { method: p.method, total: r.total } }
  }, ['/csmi/billing', '/csmi/stores'])
}

export async function voidInvoiceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'invoiceId')
  return manage('invoice.void', async () => {
    const r = await voidInvoice(id)
    return { message: `Invoice ${r.number} cancelled.`, storeId: r.storeId, entity: 'Invoice', entityId: id }
  }, ['/csmi/billing', '/csmi/stores'])
}

// ------------------------------------------------------------ web addresses
export async function addDomainAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const storeId = str(fd, 'storeId')
  return manage('domain.add', async () => {
    const p = parseDomainInput(str(fd, 'host'))
    if (!p.ok) throw new CsmiError(p.error)
    const d = await addDomain(storeId, p.host)
    return { message: `${d.host} added${(await getHosting()) ? ' and connected to our hosting' : ''}. It goes live by itself once its DNS points here (the store owner sees the records on their Domains page); you can also switch it live by hand.`, storeId, entity: 'StoreDomain', entityId: d.id, after: { host: d.host } }
  }, [`/csmi/stores/${storeId}`])
}

export async function setDomainLiveAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const storeId = str(fd, 'storeId'), id = str(fd, 'domainId'), live = str(fd, 'live') === '1'
  return manage('domain.live', async () => {
    await setDomainLive(storeId, id, live)
    return { message: live ? 'Live. Customers can now reach the shop on this address (within 30 seconds).' : 'Switched off. The address no longer opens the shop (within 30 seconds).', storeId, entity: 'StoreDomain', entityId: id, after: { live } }
  }, [`/csmi/stores/${storeId}`])
}

export async function removeDomainAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const storeId = str(fd, 'storeId'), id = str(fd, 'domainId')
  return manage('domain.remove', async () => {
    const host = await removeDomain(storeId, id)
    return { message: `${host} removed.`, storeId, entity: 'StoreDomain', entityId: id, after: { host } }
  }, [`/csmi/stores/${storeId}`])
}

/** Read-only: shows where the address points. View permission is enough. */
export async function checkDomainAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const g = await platformOrError('csmi.view'); if ('error' in g) return g
  const p = parseDomainInput(str(fd, 'host'))
  if (!p.ok) return { error: p.error }
  const r = await lookupDomain(p.host)
  if (!r.cname.length && !r.a.length) return { error: `${p.host} does not point anywhere yet (or DNS has not updated). DNS changes can take from a few minutes to a day.` }
  return { ok: `${p.host} points to: ${[...r.cname.map((c) => `CNAME ${c}`), ...r.a.map((a) => `A ${a}`)].join(', ')}. Compare this with what your hosting company asks for.` }
}

// ---------------------------------------------------------------- sign-ups
export async function saveSignupSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return manage('signup.settings', async () => {
    const v = must(parseSettingsForm(fd))
    await savePlatformSettings(v)
    return { message: v.signupsOpen ? 'Saved. Sign-ups are OPEN: the public site accepts new stores.' : 'Saved. Sign-ups are CLOSED: the public site shows a "closed" notice.', entity: 'PlatformSetting', entityId: 'platform', after: { signupsOpen: v.signupsOpen, requireApproval: v.requireApproval, trialDays: v.trialDays, dailyCap: v.dailyCap } }
  }, ['/csmi/signup', '/csmi/approvals'])
}

export async function approveSignupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'requestId')
  const origin = platformOrigin(normalizeHost((await headers()).get('host')))
  return manage('signup.approve', async () => {
    const r = await approveSignup(id, origin)
    return { message: `${r.name}'s store was created and is on its free trial. ${r.notified ? 'We emailed them.' : 'Email was not sent: tell them yourself that they can sign in at /admin/login with the email and password they chose.'}`, storeId: r.storeId, entity: 'SignupRequest', entityId: id, after: { slug: r.slug } }
  }, ['/csmi/signup', '/csmi/approvals', '/csmi/stores'])
}

export async function rejectSignupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'requestId')
  return manage('signup.reject', async () => {
    const r = await rejectSignup(id, str(fd, 'reason'))
    return { message: `Request from ${r.ownerName} rejected. ${r.notified ? 'We emailed them.' : 'Email was not sent: tell them yourself if you want them to know.'}`, entity: 'SignupRequest', entityId: id, after: { reason: str(fd, 'reason').slice(0, 200) } }
  }, ['/csmi/signup', '/csmi/approvals'])
}

// ---------------------------------------------------------------- approvals (shop go-live, services)
const notified = (n: { emailed: boolean; whatsapp: string | null }) =>
  n.emailed ? ' We emailed the store owner.' : n.whatsapp ? ' Email is not set up: open "Recently decided" below to send them the message on WhatsApp.' : ' Email is not set up and there is no phone number: tell them yourself.'

export async function decideShopAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const storeId = str(fd, 'storeId'); const approve = str(fd, 'decision') === 'approve'
  return manage('shop.decide', async () => {
    const r = await decideShop(storeId, approve, str(fd, 'reason'))
    return { message: `${r.name}'s shop is now ${approve ? 'OPEN to customers' : 'CLOSED to customers'} (within 30 seconds).${notified(r.notice)}`, storeId, entity: 'Store', entityId: storeId, after: { shop: r.after, reason: r.reason } }
  }, ['/csmi/approvals', '/csmi/stores', `/csmi/stores/${storeId}`])
}

export async function decideServiceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const storeId = str(fd, 'storeId'); const key = str(fd, 'serviceKey'); const approve = str(fd, 'decision') === 'approve'
  return manage('service.decide', async () => {
    const r = await decideService(storeId, key, approve, str(fd, 'reason'))
    return { message: `${r.serviceName} is now ${approve ? 'APPROVED' : 'BLOCKED'} for this store.${notified(r.notice)}`, storeId, entity: 'StoreService', entityId: key, after: { service: key, approval: r.after, reason: r.reason } }
  }, ['/csmi/approvals', `/csmi/stores/${storeId}`])
}

// ---------------------------------------------------------------- offers
export async function saveOfferAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'offerId') || null
  return manage('offer.save', async () => {
    const input = must(parseOffer(fd))
    const saved = await saveOffer(id, input)
    return { message: id ? `Offer ${input.code} saved.` : `Offer ${input.code} created. Share the link /signup?offer=${input.code}`, entity: 'Offer', entityId: saved, after: input }
  }, ['/csmi/offers'])
}

// ---------------------------------------------------------------- banners
export async function saveBannerAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'bannerId') || null
  return manage('banner.save', async () => {
    const input = must(parseBanner(fd))
    const saved = await saveBanner(id, input)
    return { message: id ? 'Banner saved.' : 'Banner added.', entity: 'Banner', entityId: saved, after: input }
  }, ['/csmi/banners'])
}

export async function deleteBannerAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'bannerId')
  return manage('banner.delete', async () => {
    await deleteBanner(id)
    return { message: 'Banner deleted.', entity: 'Banner', entityId: id }
  }, ['/csmi/banners'])
}

// ---------------------------------------------------------------- public site content and clients
export async function saveSiteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return manage('site.save', async () => {
    const input = must(parseSiteForm(fd))
    await saveSiteContent(input)
    return { message: 'Saved. The public home page shows it within about 15 seconds.', entity: 'PlatformSetting', entityId: 'site' }
  }, ['/csmi/site', '/platform'])
}

export async function resetSiteAction(_: ActionState): Promise<ActionState> {
  return manage('site.reset', async () => {
    await resetSiteContent()
    return { message: 'Back to the original wording.', entity: 'PlatformSetting', entityId: 'site' }
  }, ['/csmi/site', '/platform'])
}

export async function saveClientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'clientId') || null
  return manage('client.save', async () => {
    const input = must(parseClient(fd))
    const saved = await saveClient(id, input)
    return { message: id ? 'Client saved.' : 'Client added.', entity: 'ShowcaseClient', entityId: saved, after: { name: input.name, visible: input.isVisible } }
  }, ['/csmi/clients', '/platform'])
}

export async function deleteClientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'clientId')
  return manage('client.delete', async () => {
    await deleteClient(id)
    return { message: 'Client removed.', entity: 'ShowcaseClient', entityId: id }
  }, ['/csmi/clients', '/platform'])
}

/** What this store may use: its staff limit and POS lite. Empty limit / "Follow the plan" hands the decision back to the plan. */
export async function saveEntitlementsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const storeId = str(fd, 'storeId')
  return manage('store.entitlements', async () => {
    const limit = parseStoreStaffLimit(str(fd, 'staffLimit'))
    if (!limit.ok) throw new CsmiError(limit.error)
    const posMode = parsePosMode(str(fd, 'posMode'))
    if (!posMode) throw new CsmiError('Choose how POS lite is decided for this store.')
    const own = parseOverrides((k) => fd.get(k))
    if (!own.ok) throw new CsmiError(own.error)
    const r = await setStoreEntitlements(storeId, { staffLimit: limit.value, posMode, featureOverrides: own.value })
    return { message: `Saved for ${r.name}. It takes effect on the next page the store opens.`, storeId, entity: 'Store', entityId: storeId, after: { staffLimit: limit.value, posMode, featureOverrides: own.value, was: r.before } }
  }, ['/csmi/stores', `/csmi/stores/${storeId}`])
}

// ------------------------------------------------------------------ built-in photo and video storage
export async function saveStorageAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return manage('storage.settings', async () => {
    const saved = (await getPlatformStorage()).creds
    const v = must(parseStorageForm(fd, !!saved))
    if (v.creds) {
      // Only an account Cloudinary accepts is saved: a typo here would break every store's uploads.
      const t = await testConnection('cloudinary', v.creds, {})
      if (!t.ok) throw new CsmiError(t.error)
    }
    await savePlatformStorage(v)
    const msg = v.creds === null ? 'Built-in storage is switched off. Stores can still paste links or use their own Cloudinary; files already uploaded keep working.'
      : `Saved. Stores without their own Cloudinary can now upload photos and videos (${v.perStoreMb} MB each).`
    return { message: msg, entity: 'PlatformSetting', entityId: 'media-storage', after: { configured: v.creds === undefined ? !!saved : !!v.creds, perStoreMb: v.perStoreMb } }
  }, ['/csmi/services'])
}

/** Uploading a picture of the public site itself (sign-up photo, client logos): step 1, a signature. */
export async function siteMediaSignAction(): Promise<{ upload: SignedUpload } | { error: string }> {
  const g = await platformOrError('csmi.manage'); if ('error' in g) return g
  try { return await signSiteUpload() } catch (e) { console.error('[csmi media sign]', e); return { error: 'Could not prepare the upload. Please try again.' } }
}
/** Step 2: the upload is verified and its address returned for the field. */
export async function siteMediaSaveAction(report: Partial<UploadReport>): Promise<{ url: string } | { error: string }> {
  const g = await platformOrError('csmi.manage'); if ('error' in g) return g
  try { return await verifySiteUpload(report ?? {}) } catch (e) { console.error('[csmi media save]', e); return { error: 'Could not check the upload. Please try again.' } }
}

// ------------------------------------------------------------------ hosting connection (store domains)
export async function saveHostingAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return manage('hosting.settings', async () => {
    const saved = await getHosting()
    const v = must(parseHostingForm(fd, saved))
    let name = ''
    if (v) {
      // Only a connection Vercel accepts is saved: a wrong token would stop every store's domain from connecting.
      const t = await testHosting(v)
      if (!t.ok) throw new CsmiError(t.error)
      name = t.name
    }
    await saveHosting(v)
    return { message: v ? `Connected to the Vercel project “${name}”. Domains that store owners add are now connected automatically.` : 'Hosting connection removed. New domains must be added in Vercel by hand.', entity: 'PlatformSetting', entityId: 'hosting', after: { connected: !!v, projectId: v?.projectId ?? null } }
  }, ['/csmi/services'])
}
