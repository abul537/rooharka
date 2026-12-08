import { db } from '@/lib/db'
import { requirePlatform } from '@/lib/csmi/guard'
import { canPlatform } from '@/lib/csmi/rules'
import { loadPlatform } from '@/lib/csmi/data'
import { formatPrice } from '@/lib/format'
import ActionForm from '@/components/admin/ActionForm'
import { Card, Check, Field, inputCls, primaryBtn } from '@/components/admin/ui'
import { getPlatformStorage } from '@/lib/media/storage'
import { formatBytes } from '@/lib/media/constants'
import { maskSecret } from '@/lib/secrets'
import { getHosting } from '@/lib/domains/hosting'
import { saveHostingAction, saveStorageAction, setServiceFeeAction } from '../actions'

export const dynamic = 'force-dynamic'

export default async function ServicesPage() {
  const user = await requirePlatform()
  const manage = canPlatform(user.role, 'csmi.manage')
  const [p, catalog, storage, used, hosting, pendingDomains] = await Promise.all([
    loadPlatform(30), db.serviceCatalog.findMany({ orderBy: { name: 'asc' } }), getPlatformStorage(),
    db.mediaAsset.groupBy({ by: ['storeId'], where: { provider: 'platform' }, _sum: { sizeBytes: true }, orderBy: { _sum: { sizeBytes: 'desc' } }, take: 10 }),
    getHosting(), db.storeDomain.findMany({ where: { verifiedAt: null }, orderBy: { createdAt: 'asc' }, take: 20, select: { host: true, storeId: true, createdAt: true } }),
  ])
  const storeName = new Map(p.rows.map((r) => [r.id, r.name]))
  const totalUsed = used.reduce((n, u) => n + (u._sum.sizeBytes ?? 0), 0)
  const usage = new Map(p.services.map((s) => [s.key, s]))

  return (
    <div className="max-w-5xl space-y-5">
      <h1 className="text-2xl font-bold">Services</h1>
      <p className="text-sm text-slate-600">Every service stores can connect. Store owners connect their own accounts and pay those companies directly. The add-on fee is what <em>you</em> charge per store each month for having the service switched on (leave 0 for free). Tick "Needs my approval" and a store that switches the service on is held until you approve it on the Approvals page. It is added to the store's revenue and its invoices.</p>
      <div className="overflow-x-auto rounded-xl bg-white border border-slate-200">
        <table className="w-full text-sm">
          <thead className="text-left text-slate-500 border-b border-slate-200"><tr><th className="p-3">Service</th><th className="p-3">Type</th><th className="p-3 text-right">Stores using it</th><th className="p-3 text-right">Failing</th><th className="p-3">Your monthly fee and approval</th></tr></thead>
          <tbody className="divide-y divide-slate-100 align-top">
            {catalog.map((s) => {
              const u = usage.get(s.key)
              return (
                <tr key={s.key}>
                  <td className="p-3 font-medium">{s.name}</td>
                  <td className="p-3 capitalize">{s.type.toLowerCase()}</td>
                  <td className="p-3 text-right">{u?.enabledStores ?? 0}</td>
                  <td className={`p-3 text-right ${u?.failing ? 'text-red-700 font-semibold' : ''}`}>{u?.failing ?? 0}</td>
                  <td className="p-3">
                    {manage ? (
                      <ActionForm action={setServiceFeeAction} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="serviceKey" value={s.key} />
                        <input name="fee" inputMode="decimal" defaultValue={s.platformFee.toNumber()} aria-label={`Monthly fee for ${s.name}`} className="rounded border border-slate-300 px-2 py-1 w-28" />
                        <label className="text-xs flex items-center gap-1"><input type="checkbox" name="requiresApproval" defaultChecked={s.requiresApproval} /> Needs my approval</label>
                        <button className="rounded bg-slate-900 text-white px-3 py-1 text-xs">Save</button>
                      </ActionForm>
                    ) : formatPrice(s.platformFee.toNumber())}
                  </td>
                </tr>
              )
            })}
            {catalog.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-slate-500">No services yet. Run the database seed.</td></tr>}
          </tbody>
        </table>
      </div>

      <Card title="Built-in photo and video storage" hint="One Cloudinary account of yours that every store can upload into from its phone or computer, without making an account of its own. A store that connects its own Cloudinary uses that instead. Files go straight from the owner's browser to this account; each store has its own folder and a storage allowance.">
        <p className="mb-4 text-sm">
          {storage.creds
            ? <><span className="mr-2 inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">On</span>Account <strong>{storage.creds.cloudName}</strong> · API key {maskSecret(storage.creds.apiKey)} · {storage.perStoreMb.toLocaleString('en')} MB per store</>
            : <><span className="mr-2 inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">Off</span>Stores can only upload if they connect their own Cloudinary; everyone else pastes links.</>}
        </p>
        {manage && (
          <ActionForm action={saveStorageAction} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Cloud name" hint="Top of your Cloudinary dashboard"><input name="cloudName" autoComplete="off" spellCheck={false} maxLength={60} placeholder={storage.creds?.cloudName ?? ''} className={inputCls} /></Field>
              <Field label="API key"><input name="apiKey" autoComplete="off" inputMode="numeric" maxLength={24} className={inputCls} /></Field>
              <Field label="API secret" hint={storage.creds ? 'Leave all three empty to keep the saved account' : 'Stored encrypted; never shown again'}><input name="apiSecret" type="password" autoComplete="new-password" maxLength={64} className={inputCls} /></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Storage per store (MB)" hint="50 to 100000. A store that is full is asked to remove files or connect its own account."><input name="perStoreMb" inputMode="numeric" required defaultValue={storage.perStoreMb} className={inputCls} /></Field>
            </div>
            {storage.creds && <Check name="remove" label="Switch built-in storage off" hint="Stores can no longer upload into it. Files already uploaded keep showing." />}
            <button className={primaryBtn}>Save and test</button>
          </ActionForm>
        )}
        {used.length > 0 && (
          <div className="mt-6">
            <p className="text-sm font-medium">Most storage used ({formatBytes(totalUsed)} by the top {used.length})</p>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {used.map((u) => <li key={u.storeId} className="flex justify-between py-1.5"><span>{storeName.get(u.storeId) ?? u.storeId}</span><span className="text-slate-600">{formatBytes(u._sum.sizeBytes ?? 0)} of {storage.perStoreMb.toLocaleString('en')} MB</span></li>)}
            </ul>
          </div>
        )}
      </Card>

      <Card title="Store domains: hosting connection" hint="Lets store owners connect their own domain (yourshop.pk) by themselves: each domain they add is put on your Vercel project automatically, checked, and switched live when its DNS is right, with https. Without it, you add each domain in Vercel by hand and switch it live on the store's page here.">
        <p className="mb-4 text-sm">
          {hosting
            ? <><span className="mr-2 inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">Connected</span>Project {hosting.projectId}{hosting.teamId ? ` · team ${hosting.teamId}` : ''} · token {maskSecret(hosting.token)}</>
            : <><span className="mr-2 inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">Not connected</span>Store owners can still add domains; you finish each one by hand.</>}
        </p>
        {manage && (
          <ActionForm action={saveHostingAction} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Vercel access token" hint={hosting ? 'Leave empty to keep the saved token' : 'Vercel, Account Settings, Tokens: create one for your team'}><input name="token" type="password" autoComplete="new-password" maxLength={200} className={inputCls} /></Field>
              <Field label="Project ID" hint="Vercel, your project, Settings, General"><input name="projectId" defaultValue={hosting?.projectId ?? process.env.VERCEL_PROJECT_ID ?? ''} maxLength={70} spellCheck={false} placeholder="prj_…" className={inputCls} /></Field>
              <Field label="Team ID" hint="Team Settings, General. Empty for a personal account."><input name="teamId" defaultValue={hosting?.teamId ?? ''} maxLength={70} spellCheck={false} placeholder="team_…" className={inputCls} /></Field>
            </div>
            {hosting && <Check name="remove" label="Disconnect" hint="Domains already live keep working. New domains then need adding in Vercel by hand." />}
            <button className={primaryBtn}>Save and test</button>
          </ActionForm>
        )}
        {pendingDomains.length > 0 && (
          <div className="mt-6">
            <p className="text-sm font-medium">Domains not live yet</p>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {pendingDomains.map((d) => <li key={d.host} className="flex justify-between py-1.5"><span>{d.host} <span className="text-slate-500">· {storeName.get(d.storeId) ?? d.storeId}</span></span><a className="underline" href={`/csmi/stores/${d.storeId}`}>Open store</a></li>)}
            </ul>
          </div>
        )}
      </Card>
    </div>
  )
}
