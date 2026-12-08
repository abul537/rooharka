import { headers } from 'next/headers'
import { requireAdmin } from '@/lib/auth/guard'
import { loadPlanAccess } from '@/lib/plans/access'
import { listDomains } from '@/lib/domains/service'
import { shopOriginFor } from '@/lib/shop-address'
import { MAX_DOMAINS_PER_STORE } from '@/lib/domains'
import ActionForm from '@/components/admin/ActionForm'
import CopyText from '@/components/admin/CopyText'
import { ProLock } from '@/components/admin/ProLock'
import { Card, inputCls, primaryBtn } from '@/components/admin/ui'
import { addDomainAction, checkDomainsAction, primaryDomainAction, removeDomainAction } from './actions'

export const dynamic = 'force-dynamic'

const BADGE: Record<string, string> = {
  LIVE: 'bg-emerald-100 text-emerald-800', READY: 'bg-emerald-100 text-emerald-800', WAITING_PLATFORM: 'bg-sky-100 text-sky-800',
  NEEDS_DNS: 'bg-amber-100 text-amber-800', NEEDS_OWNERSHIP: 'bg-amber-100 text-amber-800', TAKEN: 'bg-red-100 text-red-800', UNKNOWN: 'bg-slate-100 text-slate-700',
}

/**
 * YOUR DOMAIN: the store owner connects the domain they bought (yourshop.pk) to their shop. Opening this page checks
 * every domain; one whose DNS records are right goes live by itself, with https.
 */
export default async function DomainsPage() {
  const admin = await requireAdmin('settings.edit')
  if (!(await loadPlanAccess(admin.storeId)).has('custom-domain')) return <ProLock feature="custom-domain" title="Your own domain" />
  const host = (await headers()).get('host')
  const [domains, shop] = await Promise.all([listDomains(admin.storeId), shopOriginFor(admin.storeId, host)])
  const own = domains.find((d) => d.isPrimary && d.live)

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Your domain</h1>
        <p className="mt-1 text-sm text-slate-600">Put your shop on your own name, like <strong>yourshop.pk</strong>. Buy the domain from any domain company, add it here, then copy the records we show into that company’s DNS settings. We check them for you and switch your shop on, with the secure padlock (https) included.</p>
      </div>

      <Card title="Where your shop opens now">
        <p className="text-sm">{own ? <>Your main domain: <a className="font-medium underline" href={`https://${own.host}`} target="_blank" rel="noopener">{own.host}</a></> : shop ? <>Your shop’s included address: <a className="font-medium underline" href={shop} target="_blank" rel="noopener">{new URL(shop).host}</a></> : 'Your shop does not have a web address yet. Connect your domain below.'}</p>
      </Card>

      <Card title="Your domains" hint={`Up to ${MAX_DOMAINS_PER_STORE}. The main domain is the one customers see and links use.`}>
        {domains.length === 0 && <p className="text-sm text-slate-500">No domain connected yet.</p>}
        <ul className="space-y-4">
          {domains.map((d) => {
            const s = d.status
            return (
              <li key={d.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{d.host}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${BADGE[s.state]}`}>{s.label}</span>
                    {d.isPrimary && <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-white">Main</span>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {d.live && !d.isPrimary && <ActionForm action={primaryDomainAction}><input type="hidden" name="domainId" value={d.id} /><button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">Make main</button></ActionForm>}
                    <ActionForm action={removeDomainAction} confirm={`Remove ${d.host}? Your shop will stop opening on it.`}><input type="hidden" name="domainId" value={d.id} /><button className="rounded-lg border border-red-200 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50">Remove</button></ActionForm>
                  </div>
                </div>
                <p className="mt-2 text-sm text-slate-600">{s.detail}</p>
                {s.state === 'LIVE' && s.warn && <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{s.warn}</p>}
                {(s.state === 'NEEDS_DNS' || s.state === 'NEEDS_OWNERSHIP') && (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[520px] text-sm">
                      <thead className="text-left text-slate-500"><tr><th className="py-1.5 pr-3 font-medium">Type</th><th className="py-1.5 pr-3 font-medium">Name / Host</th><th className="py-1.5 pr-3 font-medium">Value / Points to</th></tr></thead>
                      <tbody className="divide-y divide-slate-100 align-top">
                        {s.records.map((r) => (
                          <tr key={`${r.type}-${r.name}`}><td className="py-2 pr-3 font-mono">{r.type}</td><td className="py-2 pr-3"><CopyText value={r.name} /></td><td className="py-2 pr-3"><CopyText value={r.value} /><span className="mt-1 block text-xs text-slate-500">{r.why}</span></td></tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="mt-2 text-xs text-slate-500">{s.state === 'NEEDS_DNS' && 'Remove any other A or CNAME records with the same name (for example a parking page). '}If your company shows a “TTL” field, leave its default.</p>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {domains.some((d) => !d.live) && <ActionForm action={checkDomainsAction} className="mt-4"><button className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium">Check now</button></ActionForm>}
      </Card>

      {domains.length < MAX_DOMAINS_PER_STORE && (
        <Card title="Connect a domain" hint="Type the domain you bought. Type it without www: www. is connected with it automatically.">
          <ActionForm action={addDomainAction} className="flex flex-col gap-2 sm:flex-row">
            <input name="host" required maxLength={253} placeholder="yourshop.pk" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label="Domain" className={inputCls} />
            <button className={`${primaryBtn} shrink-0`}>Connect domain</button>
          </ActionForm>
        </Card>
      )}

      <Card title="How it works">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
          <li>Buy a domain: <strong>.pk</strong> domains from a PKNIC registrar, <strong>.com</strong> and others from any domain company (Namecheap, GoDaddy and so on).</li>
          <li>Add it above. We show the records to create.</li>
          <li>In your domain company’s account, open <strong>DNS settings</strong> (sometimes called “Manage DNS” or “Zone editor”) and add the records exactly as shown.</li>
          <li>Come back and press <strong>Check now</strong>. Most domains are live within an hour; a few take up to 48 hours. The secure padlock (https) is added automatically.</li>
        </ol>
      </Card>
    </div>
  )
}
