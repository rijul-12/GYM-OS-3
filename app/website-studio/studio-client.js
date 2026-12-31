'use client'
import { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Globe, ExternalLink, Copy, Check, PenLine, Rocket, EyeOff, Eye, History, Inbox, RotateCcw, Loader2, Link2, ShieldCheck } from 'lucide-react'
import { DashShell } from '@/components/dash-shell'
import { Button } from '@/components/ui/button'
import { Card, Stat, Modal, Field, inputClass, formatDate } from '@/components/ui-kit'
import { StudioTabs } from '@/components/studio/studio-tabs'
import { TemplatePicker } from '@/components/studio/template-picker'
import { TEMPLATES } from '@/lib/domain/website/schema'
import { validateSlug } from '@/lib/domain/website/slug'
import { STATUS_LABEL, ENQUIRY_TYPES } from '@/lib/domain/website/enquiry'
import { checkSlug, createSite, updateSlug, publishSite, unpublishSite, republishSite, restoreVersion } from '@/actions/db/website'

const STATUS = {
  draft: { label: 'Draft — not published yet', cls: 'bg-muted text-muted-foreground ring-border' },
  live: { label: 'Live', cls: 'bg-success/12 text-success ring-success/30' },
  unpublished: { label: 'Unpublished', cls: 'bg-warning/12 text-warning ring-warning/30' },
}

function SlugField({ value, onChange, base, onStatus }) {
  const [state, setState] = useState({ checking: false, ok: null, error: null })
  useEffect(() => {
    const v = validateSlug(value)
    if (v.error) { setState({ checking: false, ok: false, error: v.error }); onStatus?.(false); return }
    setState(s => ({ ...s, checking: true }))
    const id = setTimeout(async () => {
      const r = await checkSlug(value).catch(() => ({ ok: false, error: 'Could not check. Try again.' }))
      setState({ checking: false, ok: !!r.ok, error: r.ok ? null : r.error })
      onStatus?.(!!r.ok)
    }, 400)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <Field label="Website address" error={state.error} hint={state.ok ? 'This address is available.' : 'Lowercase letters, numbers and hyphens.'}>
      <div className="flex items-stretch rounded-lg border border-input bg-background focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/20 overflow-hidden">
        <span className="hidden sm:flex items-center px-3 text-sm text-muted-foreground bg-muted/50 border-r border-border whitespace-nowrap">{base.replace(/^https?:\/\//, '')}/s/</span>
        <input value={value} onChange={e => onChange(e.target.value.toLowerCase().replace(/\s+/g, '-'))} className="flex-1 min-w-0 h-11 px-3 bg-transparent outline-none text-base sm:text-sm" aria-label="Website address" data-testid="slug-input" autoComplete="off" spellCheck={false} />
        <span className="flex items-center px-3" aria-hidden="true">{state.checking ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : state.ok ? <Check className="h-4 w-4 text-success" /> : null}</span>
      </div>
    </Field>
  )
}

function Setup({ data }) {
  const router = useRouter()
  const [tpl, setTpl] = useState('premium')
  const [slug, setSlug] = useState(data.suggestedSlug)
  const [ok, setOk] = useState(false)
  const [pending, start] = useTransition()
  const create = () => start(async () => {
    const r = await createSite({ slug, templateId: tpl })
    if (r?.error) { toast.error(r.error); return }
    toast.success('Your website draft is ready. Let’s make it yours.')
    router.push('/website-studio/editor')
  })
  return (
    <div className="space-y-5 max-w-5xl">
      <Card>
        <div className="flex items-start gap-4">
          <span className="h-12 w-12 rounded-xl bg-primary/12 text-primary grid place-items-center shrink-0"><Globe className="h-6 w-6" /></span>
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Create your gym’s website</h2>
            <p className="text-sm text-muted-foreground mt-1 max-w-2xl">Pick a design and an address. BGM fills in your gym name, contact details, plans and trainers. Nothing goes public until you press Publish.</p>
          </div>
        </div>
      </Card>
      <Card title="1. Choose a design" subtitle="You can switch designs any time — your content stays.">
        <TemplatePicker value={tpl} onChange={setTpl} />
      </Card>
      <Card title="2. Choose your website address">
        <SlugField value={slug} onChange={setSlug} base={data.appUrl} onStatus={setOk} />
      </Card>
      <div className="flex justify-end">
        <Button onClick={create} disabled={!ok || pending} className="h-11 px-6" data-testid="create-site">{pending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <PenLine className="h-4 w-4 mr-2" />}Create my website</Button>
      </div>
    </div>
  )
}

function CopyUrl({ url }) {
  const [done, setDone] = useState(false)
  return (
    <button type="button" className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-border hover:bg-accent" aria-label="Copy website address"
      onClick={async () => { try { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 1500) } catch { toast.error('Could not copy.') } }}>
      {done ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
    </button>
  )
}

function Overview({ data }) {
  const router = useRouter()
  const { site, enquiries, visits, versions } = data
  const [pending, start] = useTransition()
  const [dialog, setDialog] = useState(null)
  const [slug, setSlug] = useState(site.slug)
  const [slugOk, setSlugOk] = useState(true)
  const tpl = TEMPLATES.find(t => t.id === site.templateId)
  const st = STATUS[site.status] || STATUS.draft
  const hasUnpublished = site.status !== 'draft' && site.publishedAt && site.draftUpdatedAt && site.draftUpdatedAt > site.publishedAt
  const run = (fn, ok, after) => start(async () => {
    try {
      const r = await fn()
      if (!r || r.error) { toast.error(r?.error || 'That did not work. Please try again.'); return }
      toast.success(typeof ok === 'function' ? ok(r) : ok); setDialog(null); after?.(r); router.refresh()
    } catch { toast.error('Network error. Please try again.') }
  })

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-4 justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-md ring-1 ring-inset ${st.cls}`} data-testid="site-status"><span className="h-1.5 w-1.5 rounded-full bg-current" />{st.label}</span>
              {hasUnpublished && <span className="text-xs text-warning">You have changes that are not published yet</span>}
            </div>
            <div className="mt-2 flex items-center gap-2 min-w-0">
              <a href={data.url} target="_blank" rel="noopener noreferrer" className="font-medium truncate hover:underline" data-testid="site-url">{data.url.replace(/^https?:\/\//, '')}</a>
              <CopyUrl url={data.url} />
            </div>
            <p className="text-xs text-muted-foreground mt-1">{site.publishedAt ? `Last published ${formatDate(site.publishedAt)} · version ${site.liveNumber}` : 'Never published'} · Design: {tpl?.name}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild className="h-10"><Link href="/website-studio/editor"><PenLine className="h-4 w-4 mr-2" />Edit website</Link></Button>
            <Button variant="outline" asChild className="h-10"><a href="/website-studio/preview" target="_blank" rel="noopener noreferrer"><Eye className="h-4 w-4 mr-2" />Preview</a></Button>
            {site.status === 'live' && <Button variant="outline" asChild className="h-10"><a href={data.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4 mr-2" />View live site</a></Button>}
            <Button className="h-10" onClick={() => setDialog('publish')} disabled={pending} data-testid="overview-publish"><Rocket className="h-4 w-4 mr-2" />{site.status === 'live' ? 'Publish changes' : 'Publish'}</Button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Enquiries" value={enquiries.total} hint="all time" icon={Inbox} />
        <Stat label="Waiting for you" value={enquiries.pending} hint="new applications" tone={enquiries.pending ? '#f59e0b' : undefined} icon={Inbox} />
        <Stat label="Visits (30 days)" value={visits.last30} hint={visits.since ? `counted since ${formatDate(visits.since)}` : 'counted from first publish'} icon={Eye} />
        <Stat label="Published versions" value={site.liveNumber} hint={site.publishedAt ? `latest ${formatDate(site.publishedAt)}` : 'none yet'} icon={History} />
      </div>

      <div className="grid lg:grid-cols-2 gap-5 [&>*]:min-w-0">
        <Card title="Recent applications" action={<Link href="/website-studio/enquiries" className="text-sm text-primary hover:underline">See all</Link>}>
          {enquiries.recent.length === 0 ? <p className="text-sm text-muted-foreground">No applications yet. They appear here when visitors use Join, Book a visit or Contact on your website.</p> : (
            <ul className="divide-y divide-border -my-2">
              {enquiries.recent.map(e => (
                <li key={e.id}><Link href={`/website-studio/enquiries?open=${e.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:opacity-80">
                  <div className="min-w-0"><div className="text-sm font-medium truncate">{e.name}</div><div className="text-xs text-muted-foreground truncate">{ENQUIRY_TYPES[e.type]}{e.planName ? ` · ${e.planName}` : ''} · {formatDate(e.createdAt)}</div></div>
                  <span className="text-xs text-muted-foreground shrink-0">{STATUS_LABEL[e.status]}</span>
                </Link></li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Publishing history" subtitle="Roll back makes an older version live again. Your draft is not changed.">
          {versions.length === 0 ? <p className="text-sm text-muted-foreground">Nothing published yet.</p> : (
            <ul className="divide-y divide-border -my-2" data-testid="versions">
              {versions.slice(0, 8).map(v => (
                <li key={v.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0"><div className="text-sm font-medium">Version {v.number}{v.number === site.liveNumber && site.status === 'live' && <span className="ml-2 text-xs text-success">live</span>}</div><div className="text-xs text-muted-foreground">{formatDate(v.publishedAt)}{v.restoredFrom ? ` · restored from version ${v.restoredFrom}` : ''}</div></div>
                  {v.number !== site.liveNumber && <Button variant="outline" className="h-8 text-xs" disabled={pending} onClick={() => setDialog({ restore: v })} data-testid="restore-version"><RotateCcw className="h-3.5 w-3.5 mr-1.5" />Roll back</Button>}
                </li>
              ))}
            </ul>
          )}
          {site.status === 'live' && <div className="mt-4 pt-4 border-t border-border"><Button variant="outline" className="h-9 text-sm" onClick={() => setDialog('unpublish')} data-testid="unpublish"><EyeOff className="h-4 w-4 mr-2" />Take website offline</Button></div>}
          {site.status === 'unpublished' && site.liveNumber > 0 && <div className="mt-4 pt-4 border-t border-border"><Button variant="outline" className="h-9 text-sm" disabled={pending} onClick={() => run(republishSite, 'Your website is live again.')} data-testid="republish"><Eye className="h-4 w-4 mr-2" />Put version {site.liveNumber} back online</Button></div>}
        </Card>

        <Card title="Website address">
          <SlugField value={slug} onChange={setSlug} base={data.appUrl} onStatus={setSlugOk} />
          <p className="text-xs text-muted-foreground mt-2">If you change it, the old address keeps working and forwards visitors to the new one.</p>
          <div className="mt-3 flex justify-end"><Button variant="outline" className="h-9" disabled={pending || !slugOk || slug === site.slug} onClick={() => run(() => updateSlug(slug), 'Website address updated.')} data-testid="save-slug">Save address</Button></div>
        </Card>

        <Card title="Your own domain" subtitle="For example www.yourgym.in">
          <div className="flex gap-3 text-sm">
            <Link2 className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
            <div className="space-y-2 text-foreground/80">
              <p>Connecting your own domain is coming soon. When it’s ready, you’ll enter your domain here and BGM will show the exact settings to add at your domain provider (GoDaddy, Hostinger and so on).</p>
              <p className="flex gap-2 text-muted-foreground"><ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />Your website already works and is secure (https) at the BGM address above.</p>
            </div>
          </div>
        </Card>
      </div>

      <Modal open={dialog === 'publish'} onClose={() => setDialog(null)} title="Publish your website?" footer={<><Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button disabled={pending} onClick={() => run(() => publishSite(site.draftVersion), (r) => `Published! Version ${r.number} is live.`)} data-testid="confirm-publish">{pending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Publish now</Button></>}>
        <p className="text-sm text-foreground/80">Everyone who visits <strong>{data.url.replace(/^https?:\/\//, '')}</strong> will see your latest saved draft. The current live version is kept, so you can roll back.</p>
      </Modal>
      <Modal open={dialog === 'unpublish'} onClose={() => setDialog(null)} title="Take your website offline?" footer={<><Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button variant="destructive" disabled={pending} onClick={() => run(unpublishSite, 'Your website is offline.')} data-testid="confirm-unpublish">Take offline</Button></>}>
        <p className="text-sm text-foreground/80">Visitors will see “This website is not available”. Nothing is deleted — you can put it back online any time.</p>
      </Modal>
      <Modal open={!!dialog?.restore} onClose={() => setDialog(null)} title={`Make version ${dialog?.restore?.number} live again?`} footer={<><Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button disabled={pending} onClick={() => run(() => restoreVersion(dialog.restore.id), (r) => `Version ${r.restoredFrom} is live again (saved as version ${r.number}).`)} data-testid="confirm-restore">Roll back</Button></>}>
        <p className="text-sm text-foreground/80">Visitors will see the website as it was in version {dialog?.restore?.number}. Your draft in the editor stays as it is.</p>
      </Modal>
    </div>
  )
}

export default function StudioClient({ data }) {
  const pending = data?.enquiries?.pending || 0
  const body = useMemo(() => {
    if (data?.error) return <Card><p className="text-sm text-muted-foreground" data-testid="studio-error">{data.error}</p></Card>
    return data.exists ? <Overview data={data} /> : <Setup data={data} />
  }, [data])
  return (
    <DashShell title="Website Studio" subtitle="Build and publish your gym’s website">
      {data?.exists && <StudioTabs pending={pending} />}
      {body}
    </DashShell>
  )
}

