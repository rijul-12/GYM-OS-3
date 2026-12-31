'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowUp, ArrowDown, Eye, EyeOff, Trash2, Plus, ChevronDown, Monitor, Tablet, Smartphone, Rocket, Save, Loader2, Check, AlertTriangle, ExternalLink, LayoutList, Palette, Store, FileCog, PenLine } from 'lucide-react'
import { DashShell } from '@/components/dash-shell'
import { Button } from '@/components/ui/button'
import { Modal, Field, inputClass } from '@/components/ui-kit'
import { StudioTabs } from '@/components/studio/studio-tabs'
import { TemplatePicker } from '@/components/studio/template-picker'
import { SectionEditor } from '@/components/studio/section-editor'
import { ImagePicker, ImageSlot } from '@/components/studio/image-picker'
import { SECTION_TYPES, PAGE_TYPES, FONTS, BUTTON_STYLES, TEMPLATES, newSection, normalizePageSlug } from '@/lib/domain/website/schema'
import { saveSiteDraft, publishSite } from '@/actions/db/website'

const DEVICES = { desktop: { w: '100%', icon: Monitor, label: 'Desktop' }, tablet: { w: '820px', icon: Tablet, label: 'Tablet' }, phone: { w: '390px', icon: Smartphone, label: 'Phone' } }
const PANELS = [{ id: 'sections', label: 'Sections', icon: LayoutList }, { id: 'design', label: 'Design', icon: Palette }, { id: 'info', label: 'Gym info', icon: Store }, { id: 'page', label: 'Page', icon: FileCog }]
const area = 'w-full rounded-lg bg-background border border-input px-3 py-2.5 text-base sm:text-sm outline-none focus:border-ring focus:ring-[3px] focus:ring-ring/20'
const backupKey = (slug) => `bgm-site-draft:${slug}`

function SaveState({ state, at }) {
  const map = {
    saved: [<Check key="i" className="h-3.5 w-3.5 text-success" />, at ? 'All changes saved' : 'Saved'],
    dirty: [<span key="i" className="h-2 w-2 rounded-full bg-warning" />, 'Unsaved changes'],
    saving: [<Loader2 key="i" className="h-3.5 w-3.5 animate-spin" />, 'Saving…'],
    error: [<AlertTriangle key="i" className="h-3.5 w-3.5 text-destructive" />, 'Not saved — will retry'],
    conflict: [<AlertTriangle key="i" className="h-3.5 w-3.5 text-destructive" />, 'Changed elsewhere'],
  }
  const [icon, text] = map[state] || map.saved
  return <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground whitespace-nowrap" role="status" aria-live="polite" data-testid="save-state" data-state={state}>{icon}{text}</span>
}

export default function EditorClient({ data }) {
  const router = useRouter()
  const [draft, setDraft] = useState(data.site.draft)
  const [version, setVersion] = useState(data.site.draftVersion)
  const [saveState, setSaveState] = useState('saved')
  const [savedAt, setSavedAt] = useState(data.site.draftUpdatedAt)
  const [media, setMedia] = useState(data.media)
  const [pageId, setPageId] = useState(data.site.draft.pages[0]?.id)
  const [panel, setPanel] = useState('sections')
  const [openSection, setOpenSection] = useState(null)
  const [device, setDevice] = useState('desktop')
  const [mobileView, setMobileView] = useState('edit')
  const [picker, setPicker] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [restore, setRestore] = useState(null)
  const frame = useRef(null)
  const timer = useRef(null)
  const latest = useRef({ draft, version })

  const page = draft.pages.find(p => p.id === pageId) || draft.pages[0]
  const catalog = data.catalog

  // ---- offer to restore a newer local copy (e.g. after the connection dropped)
  useEffect(() => {
    try {
      const b = JSON.parse(localStorage.getItem(backupKey(data.site.slug)) || 'null')
      if (b && b.baseVersion === data.site.draftVersion && JSON.stringify(b.draft) !== JSON.stringify(data.site.draft)) setRestore(b)
      else localStorage.removeItem(backupKey(data.site.slug))
    } catch { /* storage unavailable */ }
  }, [data.site.slug, data.site.draftVersion, data.site.draft])

  // ---- live preview
  const postPreview = useCallback(() => {
    frame.current?.contentWindow?.postMessage({ type: 'bgm-site-draft', draft: latest.current.draft, page: page?.slug ?? '' }, window.location.origin)
  }, [page?.slug])
  useEffect(() => { postPreview() }, [draft, postPreview])
  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== window.location.origin) return
      if (e.data?.type === 'bgm-preview-ready') postPreview()
      if (e.data?.type === 'bgm-preview-nav') { const p = latest.current.draft.pages.find(x => x.slug === e.data.page); if (p) setPageId(p.id) }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [postPreview])

  // ---- saving
  // `seq` counts edits; a save records which edit it covered. Edits made while a
  // save is running are saved by a follow-up save, never dropped.
  const seq = useRef(0)
  const savedSeq = useRef(0)
  const inflight = useRef(null)
  const saveRef = useRef(null)
  const save = useCallback(async () => {
    clearTimeout(timer.current)
    if (inflight.current) await inflight.current
    if (savedSeq.current === seq.current) { setSaveState(s => (s === 'conflict' ? s : 'saved')); return true }
    const run = (async () => {
      setSaveState('saving')
      const at = seq.current
      try {
        const r = await saveSiteDraft(latest.current.draft, latest.current.version)
        if (r?.conflict) { setSaveState('conflict'); setDialog('conflict'); return false }
        if (!r?.success) { setSaveState('error'); toast.error(r?.error || 'Could not save.'); return false }
        latest.current.version = r.draftVersion
        setVersion(r.draftVersion); setSavedAt(r.savedAt)
        savedSeq.current = at
        if (at === seq.current) { setSaveState('saved'); try { localStorage.removeItem(backupKey(data.site.slug)) } catch { } }
        else { setSaveState('dirty'); timer.current = setTimeout(() => saveRef.current?.(), 1200) }
        return true
      } catch {
        setSaveState('error'); return false
      }
    })()
    inflight.current = run
    try { return await run } finally { inflight.current = null }
  }, [data.site.slug])
  saveRef.current = save

  const update = useCallback((fn) => {
    seq.current += 1
    setDraft(d => {
      const next = fn(d)
      latest.current.draft = next
      try { localStorage.setItem(backupKey(data.site.slug), JSON.stringify({ baseVersion: latest.current.version, draft: next, at: Date.now() })) } catch { }
      return next
    })
    setSaveState('dirty')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => saveRef.current?.(), 1500)
  }, [data.site.slug])

  // retry after a failed save
  useEffect(() => {
    if (saveState !== 'error') return
    const t = setTimeout(() => saveRef.current?.(), 5000)
    return () => clearTimeout(t)
  }, [saveState])
  useEffect(() => {
    const warn = (e) => { if (['dirty', 'saving', 'error'].includes(saveState)) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [saveState])
  useEffect(() => () => clearTimeout(timer.current), [])

  // ---- helpers to change the draft
  const setPage = (patch) => update(d => ({ ...d, pages: d.pages.map(p => p.id === page.id ? { ...p, ...(typeof patch === 'function' ? patch(p) : patch) } : p) }))
  const setSections = (fn) => setPage(p => ({ sections: fn(p.sections) }))
  const setSectionProps = (id, patch) => setSections(list => list.map(s => s.id === id ? { ...s, props: { ...s.props, ...patch } } : s))
  const moveSection = (i, d) => setSections(list => { const n = [...list]; const j = i + d; if (j < 0 || j >= n.length) return list; [n[i], n[j]] = [n[j], n[i]]; return n })
  const setInfo = (patch) => update(d => ({ ...d, info: { ...d.info, ...patch } }))
  const setBranding = (patch) => update(d => ({ ...d, branding: { ...d.branding, ...patch } }))
  const pickImage = (opts, cb) => setPicker({ ...opts, cb })

  const switchTemplate = (id) => {
    const t = TEMPLATES.find(x => x.id === id)
    update(d => ({ ...d, templateId: id, branding: { ...d.branding, theme: t.theme, font: t.font, buttons: t.buttons } }))
  }

  async function publish() {
    const ok = await save()
    if (!ok) return
    const r = await publishSite(latest.current.version)
    if (!r?.success) { toast.error(r?.error || 'Could not publish.'); return }
    setDialog(null)
    toast.success(`Published! Version ${r.number} is live.`, { action: { label: 'View', onClick: () => window.open(r.url, '_blank', 'noopener') } })
    router.refresh()
  }

  const previewSrc = useMemo(() => `/website-studio/preview${page?.slug ? `/${page.slug}` : ''}`, [page?.slug])
  // The iframe keeps its own src; page changes after load are sent by message.
  const [frameSrc] = useState(previewSrc)

  const ctx = { catalog, pages: draft.pages, ui: { pickImage } }
  const addable = Object.entries(SECTION_TYPES).filter(([k, v]) => !(v.max && page.sections.filter(s => s.type === k).length >= v.max))

  return (
    <DashShell title="Website Studio" subtitle="Edit your website — changes save automatically">
      <StudioTabs pending={data.enquiries.pending} />

      {restore && (
        <div className="mb-4 rounded-xl border border-warning/40 bg-warning/10 p-3 flex flex-wrap items-center gap-3 justify-between text-sm" role="alert">
          <span>We found changes on this device that were not saved. Restore them?</span>
          <div className="flex gap-2"><Button variant="outline" className="h-9" onClick={() => { try { localStorage.removeItem(backupKey(data.site.slug)) } catch { } setRestore(null) }}>Discard</Button><Button className="h-9" onClick={() => { update(() => restore.draft); setRestore(null) }}>Restore</Button></div>
        </div>
      )}

      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2 justify-between mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <label className="sr-only" htmlFor="page-select">Page</label>
          <div className="relative">
            <select id="page-select" value={page.id} onChange={e => { setPageId(e.target.value); setOpenSection(null) }} className={`${inputClass} pr-9 appearance-none font-medium min-w-40`} data-testid="page-select">
              {draft.pages.map(p => <option key={p.id} value={p.id}>{p.title}{p.type === 'home' ? ' (home)' : ''}</option>)}
            </select>
            <ChevronDown className="h-4 w-4 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground" />
          </div>
          <Button variant="outline" className="h-11" onClick={() => setDialog('add-page')} aria-label="Add page" data-testid="add-page"><Plus className="h-4 w-4" /><span className="hidden sm:inline ml-1.5">Page</span></Button>
          <SaveState state={saveState} at={savedAt} />
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden lg:flex p-1 rounded-lg bg-muted/60 border border-border" role="group" aria-label="Preview size">
            {Object.entries(DEVICES).map(([k, d]) => { const I = d.icon; return <button key={k} type="button" onClick={() => setDevice(k)} aria-pressed={device === k} aria-label={d.label} className={`h-9 w-10 grid place-items-center rounded-md ${device === k ? 'bg-background shadow-sm' : 'text-muted-foreground'}`} data-testid={`device-${k}`}><I className="h-4 w-4" /></button> })}
          </div>
          <Button variant="outline" className="h-10" onClick={save} disabled={saveState === 'saved'} data-testid="save-now"><Save className="h-4 w-4 sm:mr-2" /><span className="hidden sm:inline">Save</span></Button>
          <Button variant="outline" asChild className="h-10"><a href={previewSrc} target="_blank" rel="noopener noreferrer" aria-label="Open preview in a new tab"><ExternalLink className="h-4 w-4" /></a></Button>
          <Button className="h-10" onClick={() => setDialog('publish')} data-testid="editor-publish"><Rocket className="h-4 w-4 mr-2" />Publish</Button>
        </div>
      </div>

      {/* phone: switch between editing and preview */}
      <div className="lg:hidden grid grid-cols-2 gap-1 p-1 rounded-lg bg-muted/60 border border-border mb-3" role="tablist">
        <button role="tab" aria-selected={mobileView === 'edit'} onClick={() => setMobileView('edit')} className={`h-10 rounded-md text-sm font-medium inline-flex items-center justify-center gap-2 ${mobileView === 'edit' ? 'bg-background shadow-sm' : 'text-muted-foreground'}`}><PenLine className="h-4 w-4" />Edit</button>
        <button role="tab" aria-selected={mobileView === 'preview'} onClick={() => setMobileView('preview')} className={`h-10 rounded-md text-sm font-medium inline-flex items-center justify-center gap-2 ${mobileView === 'preview' ? 'bg-background shadow-sm' : 'text-muted-foreground'}`} data-testid="mobile-preview"><Eye className="h-4 w-4" />Preview</button>
      </div>

      <div className="grid lg:grid-cols-[minmax(340px,420px)_1fr] gap-4 [&>*]:min-w-0">
        {/* editing panel */}
        <div className={`${mobileView === 'edit' ? 'block' : 'hidden'} lg:block rounded-xl border border-border bg-card overflow-hidden lg:h-[calc(100dvh-230px)] lg:min-h-[560px] flex-col lg:flex`}>
          <div className="grid grid-cols-4 border-b border-border shrink-0" role="tablist" aria-label="Editor panels">
            {PANELS.map(pn => { const I = pn.icon; return <button key={pn.id} role="tab" aria-selected={panel === pn.id} onClick={() => setPanel(pn.id)} className={`h-12 text-xs font-medium inline-flex flex-col items-center justify-center gap-0.5 border-b-2 ${panel === pn.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`} data-testid={`panel-${pn.id}`}><I className="h-4 w-4" />{pn.label}</button> })}
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
            {panel === 'sections' && (
              <>
                {page.sections.length === 0 && <p className="text-sm text-muted-foreground">This page is empty. Add your first section below.</p>}
                <ol className="space-y-2" data-testid="section-list">
                  {page.sections.map((s, i) => {
                    const open = openSection === s.id
                    return (
                      <li key={s.id} className={`rounded-lg border ${open ? 'border-ring/60' : 'border-border'} bg-background/40`} data-testid="section-item" data-type={s.type}>
                        <div className="flex items-center gap-1 pl-3 pr-1 h-12">
                          <button type="button" className={`flex-1 min-w-0 text-left text-sm font-medium truncate ${s.enabled ? '' : 'text-muted-foreground line-through'}`} onClick={() => setOpenSection(open ? null : s.id)} aria-expanded={open} data-testid="section-toggle">{SECTION_TYPES[s.type].label}</button>
                          <button type="button" className="h-9 w-9 grid place-items-center rounded-md hover:bg-accent disabled:opacity-30" disabled={i === 0} onClick={() => moveSection(i, -1)} aria-label="Move section up" data-testid="section-up"><ArrowUp className="h-4 w-4" /></button>
                          <button type="button" className="h-9 w-9 grid place-items-center rounded-md hover:bg-accent disabled:opacity-30" disabled={i === page.sections.length - 1} onClick={() => moveSection(i, 1)} aria-label="Move section down" data-testid="section-down"><ArrowDown className="h-4 w-4" /></button>
                          <button type="button" className="h-9 w-9 grid place-items-center rounded-md hover:bg-accent" onClick={() => setSections(list => list.map(x => x.id === s.id ? { ...x, enabled: !x.enabled } : x))} aria-label={s.enabled ? 'Hide section' : 'Show section'} aria-pressed={!s.enabled} data-testid="section-hide">{s.enabled ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</button>
                          <button type="button" className="h-9 w-9 grid place-items-center rounded-md hover:bg-accent text-destructive" onClick={() => setDialog({ removeSection: s })} aria-label="Remove section" data-testid="section-remove"><Trash2 className="h-4 w-4" /></button>
                        </div>
                        {open && <div className="border-t border-border p-3"><SectionEditor section={s} ctx={ctx} set={(patch) => setSectionProps(s.id, patch)} /></div>}
                      </li>
                    )
                  })}
                </ol>
                <div>
                  <label className="text-[13px] font-medium text-foreground/80" htmlFor="add-section">Add a section</label>
                  <div className="flex gap-2 mt-1.5">
                    <select id="add-section" className={inputClass} defaultValue="" onChange={e => { const s = newSection(e.target.value); if (s) { setSections(list => [...list, s]); setOpenSection(s.id) } e.target.value = '' }} data-testid="add-section">
                      <option value="" disabled>Choose a section…</option>
                      {addable.map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </select>
                  </div>
                </div>
              </>
            )}

            {panel === 'design' && (
              <div className="space-y-5">
                <div><h3 className="text-sm font-semibold mb-2">Template</h3><TemplatePicker compact value={draft.templateId} onChange={switchTemplate} /></div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Main colour"><div className="flex gap-2"><input type="color" value={draft.branding.primary} onChange={e => setBranding({ primary: e.target.value })} className="h-11 w-12 rounded-lg border border-input bg-background p-1" aria-label="Main colour" data-testid="color-primary" /><input className={inputClass} value={draft.branding.primary} onChange={e => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && setBranding({ primary: e.target.value })} aria-label="Main colour code" /></div></Field>
                  <Field label="Second colour"><div className="flex gap-2"><input type="color" value={draft.branding.accent} onChange={e => setBranding({ accent: e.target.value })} className="h-11 w-12 rounded-lg border border-input bg-background p-1" aria-label="Second colour" /><input className={inputClass} value={draft.branding.accent} onChange={e => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && setBranding({ accent: e.target.value })} aria-label="Second colour code" /></div></Field>
                </div>
                <Field label="Background"><div className="grid grid-cols-2 gap-2">{['dark', 'light'].map(th => <button key={th} type="button" aria-pressed={draft.branding.theme === th} onClick={() => setBranding({ theme: th })} className={`h-11 rounded-lg border text-sm font-medium ${draft.branding.theme === th ? 'border-primary ring-2 ring-primary/25' : 'border-border'}`} data-testid={`theme-${th}`}>{th === 'dark' ? 'Dark' : 'Light'}</button>)}</div></Field>
                <Field label="Heading style"><select className={inputClass} value={draft.branding.font} onChange={e => setBranding({ font: e.target.value })}>{Object.entries(FONTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                <Field label="Button shape"><select className={inputClass} value={draft.branding.buttons} onChange={e => setBranding({ buttons: e.target.value })}>{Object.entries(BUTTON_STYLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                <ImageSlot label="Logo" alt={false} value={draft.branding.logo} onChange={v => setBranding({ logo: v })} onOpen={() => pickImage({ kind: 'logo', title: 'Choose your logo' }, m => setBranding({ logo: { url: m.url, alt: `${draft.info.name} logo`, mediaId: m.id } }))} />
                <ImageSlot label="Browser tab icon (favicon)" alt={false} value={draft.branding.favicon} onChange={v => setBranding({ favicon: v })} onOpen={() => pickImage({ kind: 'favicon', title: 'Choose a square icon' }, m => setBranding({ favicon: { url: m.url, alt: '', mediaId: m.id } }))} />
              </div>
            )}

            {panel === 'info' && (
              <div className="space-y-4">
                <Field label="Gym name"><input className={inputClass} value={draft.info.name} maxLength={80} onChange={e => setInfo({ name: e.target.value })} data-testid="info-name" /></Field>
                <Field label="Tagline (optional)"><input className={inputClass} value={draft.info.tagline} maxLength={120} onChange={e => setInfo({ tagline: e.target.value })} /></Field>
                <Field label="City" hint="Helps people find you on Google."><input className={inputClass} value={draft.info.city} maxLength={60} onChange={e => setInfo({ city: e.target.value })} /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Phone"><input className={inputClass} type="tel" value={draft.info.phone} maxLength={20} onChange={e => setInfo({ phone: e.target.value })} /></Field>
                  <Field label="WhatsApp"><input className={inputClass} type="tel" value={draft.info.whatsapp} maxLength={20} onChange={e => setInfo({ whatsapp: e.target.value })} /></Field>
                </div>
                <Field label="E-mail"><input className={inputClass} type="email" value={draft.info.email} maxLength={120} onChange={e => setInfo({ email: e.target.value })} /></Field>
                <Field label="Address"><textarea className={area} rows={2} value={draft.info.address} maxLength={300} onChange={e => setInfo({ address: e.target.value })} /></Field>
                <Field label="Map location" hint="What to search on Google Maps, e.g. your gym name and area."><input className={inputClass} value={draft.info.mapQuery} maxLength={200} onChange={e => setInfo({ mapQuery: e.target.value })} /></Field>
                <fieldset className="space-y-2">
                  <legend className="text-[13px] font-medium text-foreground/80 mb-1">Opening hours</legend>
                  {draft.info.hours.map((h, i) => (
                    <div key={i} className="rounded-lg border border-border p-2.5 space-y-2">
                      <div className="flex gap-2"><input className={inputClass} value={h.days} maxLength={40} placeholder="e.g. Monday – Saturday" onChange={e => setInfo({ hours: draft.info.hours.map((x, j) => j === i ? { ...x, days: e.target.value } : x) })} aria-label="Days" /><button type="button" className="h-11 w-11 shrink-0 grid place-items-center rounded-lg border border-border" aria-label="Remove row" onClick={() => setInfo({ hours: draft.info.hours.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></button></div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={h.closed} onChange={e => setInfo({ hours: draft.info.hours.map((x, j) => j === i ? { ...x, closed: e.target.checked } : x) })} />Closed</label>
                        {!h.closed && <><input type="time" className={`${inputClass} w-auto`} value={h.open} onChange={e => setInfo({ hours: draft.info.hours.map((x, j) => j === i ? { ...x, open: e.target.value } : x) })} aria-label="Opens" /><span className="text-sm text-muted-foreground">to</span><input type="time" className={`${inputClass} w-auto`} value={h.close} onChange={e => setInfo({ hours: draft.info.hours.map((x, j) => j === i ? { ...x, close: e.target.value } : x) })} aria-label="Closes" /></>}
                      </div>
                    </div>
                  ))}
                  {draft.info.hours.length < 7 && <Button type="button" variant="outline" className="h-9 text-sm" onClick={() => setInfo({ hours: [...draft.info.hours, { days: '', open: '06:00', close: '22:00', closed: false }] })}><Plus className="h-4 w-4 mr-1.5" />Add row</Button>}
                </fieldset>
                <Field label="Instagram link (optional)"><input className={inputClass} type="url" value={draft.info.instagram} maxLength={300} placeholder="https://instagram.com/yourgym" onChange={e => setInfo({ instagram: e.target.value })} /></Field>
                <Field label="Facebook link (optional)"><input className={inputClass} type="url" value={draft.info.facebook} maxLength={300} onChange={e => setInfo({ facebook: e.target.value })} /></Field>
                <Field label="YouTube link (optional)"><input className={inputClass} type="url" value={draft.info.youtube} maxLength={300} onChange={e => setInfo({ youtube: e.target.value })} /></Field>
                <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5" checked={draft.info.requireDob} onChange={e => setInfo({ requireDob: e.target.checked })} />Ask for date of birth on membership applications</label>
                <Field label="Consent text on forms (optional)" hint="Shown next to the tick box visitors must agree to."><textarea className={area} rows={2} value={draft.info.privacyNote} maxLength={400} onChange={e => setInfo({ privacyNote: e.target.value })} /></Field>
              </div>
            )}

            {panel === 'page' && (
              <div className="space-y-4">
                <Field label="Page name (in the menu)"><input className={inputClass} value={page.title} maxLength={60} onChange={e => setPage({ title: e.target.value })} data-testid="page-title" /></Field>
                {page.type !== 'home' && <Field label="Page address" hint={`${data.url.replace(/^https?:\/\//, '')}/${page.slug}`}><input className={inputClass} value={page.slug} maxLength={40} onChange={e => setPage({ slug: normalizePageSlug(e.target.value) })} /></Field>}
                <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5" checked={page.nav} onChange={e => setPage({ nav: e.target.checked })} />Show this page in the menu</label>
                <div className="pt-2 border-t border-border space-y-4">
                  <h3 className="text-sm font-semibold">Google and social sharing</h3>
                  <Field label="Search title" hint={`${(page.seo.title || '').length}/70 — leave empty to use your gym name`}><input className={inputClass} value={page.seo.title} maxLength={70} onChange={e => setPage(p => ({ seo: { ...p.seo, title: e.target.value } }))} data-testid="seo-title" /></Field>
                  <Field label="Search description" hint={`${(page.seo.description || '').length}/170`}><textarea className={area} rows={3} value={page.seo.description} maxLength={170} onChange={e => setPage(p => ({ seo: { ...p.seo, description: e.target.value } }))} /></Field>
                  <ImageSlot label="Sharing image (optional)" alt={false} value={page.seo.image} onChange={v => setPage(p => ({ seo: { ...p.seo, image: v } }))} onOpen={() => pickImage({}, m => setPage(p => ({ seo: { ...p.seo, image: { url: m.url, alt: '', mediaId: m.id } } })))} />
                </div>
                {page.type !== 'home' && <div className="pt-2 border-t border-border"><Button variant="outline" className="h-9 text-destructive" onClick={() => setDialog({ removePage: page })} data-testid="delete-page"><Trash2 className="h-4 w-4 mr-2" />Delete this page</Button></div>}
              </div>
            )}
          </div>
        </div>

        {/* preview */}
        <div className={`${mobileView === 'preview' ? 'block' : 'hidden'} lg:block rounded-xl border border-border bg-muted/40 overflow-hidden lg:h-[calc(100dvh-230px)] lg:min-h-[560px]`}>
          <div className="h-full w-full flex justify-center overflow-auto">
            <iframe ref={frame} src={frameSrc} title="Website preview" className="h-[75dvh] lg:h-full bg-white transition-[width] duration-300" style={{ width: DEVICES[device].w, maxWidth: '100%' }} onLoad={postPreview} data-testid="preview-frame" />
          </div>
        </div>
      </div>

      <ImagePicker open={!!picker} onClose={() => setPicker(null)} media={media} setMedia={setMedia} multiple={!!picker?.multiple} kind={picker?.kind || 'photo'} title={picker?.title} onPick={(x) => picker?.cb?.(x)} />

      <Modal open={dialog === 'publish'} onClose={() => setDialog(null)} title="Publish your website?" footer={<><Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button onClick={publish} data-testid="confirm-publish">Publish now</Button></>}>
        <p className="text-sm text-foreground/80">Your changes will go live at <strong>{data.url.replace(/^https?:\/\//, '')}</strong>. The version that is live now is kept, so you can roll back from the Overview.</p>
      </Modal>
      <Modal open={dialog === 'conflict'} onClose={() => setDialog(null)} title="Your website was changed somewhere else" footer={<Button onClick={() => window.location.reload()}>Reload the latest version</Button>}>
        <p className="text-sm text-foreground/80">Someone saved this website in another tab or on another device. Reload to see the latest version. Your unsaved changes on this device are kept and you will be offered to restore them.</p>
      </Modal>
      <Modal open={!!dialog?.removeSection} onClose={() => setDialog(null)} title={`Remove “${dialog?.removeSection ? SECTION_TYPES[dialog.removeSection.type].label : ''}”?`} footer={<><Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button variant="destructive" onClick={() => { const id = dialog.removeSection.id; setSections(list => list.filter(s => s.id !== id)); setDialog(null) }} data-testid="confirm-remove-section">Remove</Button></>}>
        <p className="text-sm text-foreground/80">Tip: use the eye button to hide a section without losing its content.</p>
      </Modal>
      <Modal open={!!dialog?.removePage} onClose={() => setDialog(null)} title={`Delete the “${dialog?.removePage?.title}” page?`} footer={<><Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button variant="destructive" onClick={() => { const id = dialog.removePage.id; update(d => ({ ...d, pages: d.pages.filter(p => p.id !== id) })); setPageId(draft.pages[0].id); setDialog(null) }} data-testid="confirm-delete-page">Delete page</Button></>}>
        <p className="text-sm text-foreground/80">The live website does not change until you publish.</p>
      </Modal>
      <AddPage open={dialog === 'add-page'} onClose={() => setDialog(null)} pages={draft.pages} onAdd={(p) => { update(d => ({ ...d, pages: [...d.pages, p] })); setPageId(p.id); setPanel('sections'); setDialog(null) }} />
      <div className="mt-3 text-xs text-muted-foreground">Need your plans or trainers to change? Edit them on <Link href="/plans" className="underline">Membership Plans</Link> or <Link href="/trainers" className="underline">Trainers</Link> — your website updates automatically.</div>
    </DashShell>
  )
}

const PAGE_STARTERS = {
  about: ['about', 'text'], plans: ['plans', 'faq', 'join'], trainers: ['trainers', 'cta'], gallery: ['gallery', 'cta'],
  facilities: ['facilities', 'gallery'], contact: ['contact', 'hours'], custom: ['text'],
}

function AddPage({ open, onClose, pages, onAdd }) {
  const [type, setType] = useState('about')
  const [title, setTitle] = useState('')
  const max = pages.length >= 12
  const add = () => {
    const t = title.trim() || PAGE_TYPES[type]
    let slug = normalizePageSlug(t) || type
    while (pages.some(p => p.slug === slug)) slug = `${slug}-2`
    onAdd({ id: `p${Math.random().toString(36).slice(2, 9)}`, type, slug, title: t, nav: true, seo: { title: '', description: '', image: null }, sections: (PAGE_STARTERS[type] || ['text']).map(newSection).filter(Boolean) })
    setTitle('')
  }
  return (
    <Modal open={open} onClose={onClose} title="Add a page" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={add} disabled={max} data-testid="confirm-add-page">Add page</Button></>}>
      {max ? <p className="text-sm">You can have up to 12 pages.</p> : (
        <div className="space-y-4">
          <Field label="Kind of page"><select className={inputClass} value={type} onChange={e => setType(e.target.value)} data-testid="new-page-type">{Object.entries(PAGE_TYPES).filter(([k]) => k !== 'home').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Name" hint="Shown in your menu."><input className={inputClass} value={title} maxLength={60} placeholder={PAGE_TYPES[type]} onChange={e => setTitle(e.target.value)} data-testid="new-page-title" /></Field>
        </div>
      )}
    </Modal>
  )
}
