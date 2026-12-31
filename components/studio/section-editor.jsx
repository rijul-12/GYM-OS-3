'use client'
import { Plus, Trash2, ArrowUp, ArrowDown, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field, inputClass } from '@/components/ui-kit'
import { CTA_ACTIONS, FACILITY_ICONS } from '@/lib/domain/website/schema'
import { ImageSlot } from './image-picker'

const area = 'w-full rounded-lg bg-background border border-input px-3 py-2.5 text-base sm:text-sm outline-none focus:border-ring focus:ring-[3px] focus:ring-ring/20'
const uid = (p) => `${p}${Math.random().toString(36).slice(2, 9)}`

function T({ label, value, onChange, max = 120, hint, testId }) {
  return <Field label={label} hint={hint}><input className={inputClass} value={value || ''} maxLength={max} onChange={e => onChange(e.target.value)} data-testid={testId} /></Field>
}
function A({ label, value, onChange, max = 2000, rows = 4, hint, testId }) {
  return <Field label={label} hint={hint}><textarea className={area} rows={rows} value={value || ''} maxLength={max} onChange={e => onChange(e.target.value)} data-testid={testId} /></Field>
}
function Toggle({ label, checked, onChange }) {
  return <label className="flex items-center gap-3 text-sm cursor-pointer"><input type="checkbox" className="h-5 w-5 accent-[hsl(var(--primary))]" checked={!!checked} onChange={e => onChange(e.target.checked)} />{label}</label>
}

function CtaEdit({ label, value, onChange, pages }) {
  const v = value || {}
  return (
    <fieldset className="rounded-lg border border-border p-3 space-y-3">
      <legend className="text-[13px] font-medium px-1">{label}</legend>
      <div className="grid sm:grid-cols-2 gap-3">
        <T label="Button text" value={v.label} max={40} onChange={x => onChange({ ...v, label: x })} />
        <Field label="When tapped"><select className={inputClass} value={v.action || 'join'} onChange={e => onChange({ ...v, action: e.target.value })}>{Object.entries(CTA_ACTIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      </div>
      {v.action === 'page' && <Field label="Page"><select className={inputClass} value={v.page || ''} onChange={e => onChange({ ...v, page: e.target.value })}>{pages.map(p => <option key={p.id} value={p.slug}>{p.title}</option>)}</select></Field>}
    </fieldset>
  )
}

/** Generic editable list: add, remove, reorder small items. */
function ItemList({ items, onChange, render, blank, addLabel, max = 16 }) {
  const move = (i, d) => { const n = [...items]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n) }
  return (
    <div className="space-y-3">
      {items.map((it, i) => (
        <div key={it.id || i} className="rounded-lg border border-border p-3 space-y-3 bg-background/50">
          <div className="flex justify-end gap-1 -mt-1 -mr-1">
            <button type="button" className="h-8 w-8 grid place-items-center rounded-md hover:bg-accent disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp className="h-4 w-4" /></button>
            <button type="button" className="h-8 w-8 grid place-items-center rounded-md hover:bg-accent disabled:opacity-30" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown className="h-4 w-4" /></button>
            <button type="button" className="h-8 w-8 grid place-items-center rounded-md hover:bg-accent text-destructive" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
          </div>
          {render(it, (patch) => onChange(items.map((x, j) => j === i ? { ...x, ...patch } : x)))}
        </div>
      ))}
      {items.length < max && <Button type="button" variant="outline" className="h-9 text-sm" onClick={() => onChange([...items, { id: uid('i'), ...blank }])}><Plus className="h-4 w-4 mr-1.5" />{addLabel}</Button>}
    </div>
  )
}

function PickList({ label, all, selected, onChange, empty, renderLabel }) {
  if (!all.length) return <p className="text-sm text-muted-foreground">{empty}</p>
  return (
    <fieldset className="space-y-2">
      <legend className="text-[13px] font-medium text-foreground/80 mb-1">{label}</legend>
      {all.map(x => (
        <label key={x.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm cursor-pointer hover:bg-accent/40">
          <input type="checkbox" className="h-5 w-5" checked={selected.includes(x.id)} onChange={e => onChange(e.target.checked ? [...selected, x.id] : selected.filter(id => id !== x.id))} />
          <span className="min-w-0 flex-1 truncate">{renderLabel(x)}</span>
        </label>
      ))}
    </fieldset>
  )
}

/**
 * Editing form for one section. `p` is its props; `set(patch)` merges changes.
 * `ui.pickImage(opts, cb)` opens the image library.
 */
export function SectionEditor({ section, set, ctx }) {
  const p = section.props
  const { catalog, pages, ui } = ctx
  switch (section.type) {
    case 'hero': return (
      <div className="space-y-4">
        <T label="Small line above the headline" value={p.eyebrow} max={60} onChange={v => set({ eyebrow: v })} />
        <A label="Headline" value={p.headline} max={120} rows={2} onChange={v => set({ headline: v })} testId="edit-headline" />
        <A label="Subtitle" value={p.subtitle} max={200} rows={2} onChange={v => set({ subtitle: v })} />
        <ImageSlot label="Background / main photo" value={p.image} onChange={v => set({ image: v })} onOpen={() => ui.pickImage({}, (m) => set({ image: { url: m.url, alt: m.alt || '', mediaId: m.id } }))} />
        <CtaEdit label="Main button" value={p.primaryCta} pages={pages} onChange={v => set({ primaryCta: v })} />
        <Toggle label="Show a second button" checked={p.showSecondary} onChange={v => set({ showSecondary: v })} />
        {p.showSecondary && <CtaEdit label="Second button" value={p.secondaryCta} pages={pages} onChange={v => set({ secondaryCta: v })} />}
      </div>
    )
    case 'about': return (
      <div className="space-y-4">
        <T label="Heading" value={p.heading} onChange={v => set({ heading: v })} />
        <A label="Your story" hint="Leave an empty line between paragraphs." value={p.body} rows={6} onChange={v => set({ body: v })} testId="edit-about" />
        <A label="Mission (optional)" value={p.mission} max={300} rows={2} onChange={v => set({ mission: v })} />
        <Field label="Years running (optional)"><input type="number" min={0} max={200} inputMode="numeric" className={inputClass} value={p.years || ''} onChange={e => set({ years: Math.max(0, Math.min(200, Number(e.target.value) || 0)) })} /></Field>
        <div><span className="text-[13px] font-medium text-foreground/80">Achievements (optional)</span>
          <div className="space-y-2 mt-1.5">
            {p.achievements.map((a, i) => <div key={i} className="flex gap-2"><input className={inputClass} value={a} maxLength={120} onChange={e => set({ achievements: p.achievements.map((x, j) => j === i ? e.target.value : x) })} /><button type="button" className="h-11 w-11 shrink-0 grid place-items-center rounded-lg border border-border" aria-label="Remove" onClick={() => set({ achievements: p.achievements.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></button></div>)}
            {p.achievements.length < 8 && <Button type="button" variant="outline" className="h-9 text-sm" onClick={() => set({ achievements: [...p.achievements, ''] })}><Plus className="h-4 w-4 mr-1.5" />Add achievement</Button>}
          </div>
        </div>
        <ImageSlot label="Photo (optional)" value={p.image} onChange={v => set({ image: v })} onOpen={() => ui.pickImage({}, (m) => set({ image: { url: m.url, alt: m.alt || '', mediaId: m.id } }))} />
      </div>
    )
    case 'facilities': return (
      <div className="space-y-4">
        <T label="Heading" value={p.heading} onChange={v => set({ heading: v })} />
        <T label="Intro (optional)" value={p.intro} max={200} onChange={v => set({ intro: v })} />
        <ItemList items={p.items} onChange={items => set({ items })} addLabel="Add facility" blank={{ title: '', text: '', icon: 'dumbbell' }} render={(it, up) => (
          <>
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <T label="Name" value={it.title} max={60} onChange={v => up({ title: v })} />
              <Field label="Icon"><select className={inputClass} value={it.icon} onChange={e => up({ icon: e.target.value })}>{FACILITY_ICONS.map(i => <option key={i} value={i}>{i}</option>)}</select></Field>
            </div>
            <T label="Short description" value={it.text} max={200} onChange={v => up({ text: v })} />
          </>
        )} />
      </div>
    )
    case 'plans': return (
      <div className="space-y-4">
        <T label="Heading" value={p.heading} onChange={v => set({ heading: v })} />
        <T label="Intro (optional)" value={p.intro} max={200} onChange={v => set({ intro: v })} />
        <PickList label="Plans to show (none ticked = all plans)" all={catalog.plans} selected={p.planIds} onChange={planIds => set({ planIds })} empty="You have no membership plans yet. Add them on the Membership Plans page — prices on your website always match them." renderLabel={x => `${x.name} · ₹${Number(x.price).toLocaleString('en-IN')} / ${x.cycle}`} />
        <T label="Offer line (optional)" hint="e.g. “No joining fee this month”. Only promise what you really offer." value={p.offer} max={120} onChange={v => set({ offer: v })} />
        <T label="Joining fee note (optional)" value={p.joiningFee} max={60} onChange={v => set({ joiningFee: v })} />
        <T label="Button text" value={p.ctaLabel} max={30} onChange={v => set({ ctaLabel: v })} />
      </div>
    )
    case 'trainers': return (
      <div className="space-y-4">
        <T label="Heading" value={p.heading} onChange={v => set({ heading: v })} />
        <T label="Intro (optional)" value={p.intro} max={200} onChange={v => set({ intro: v })} />
        <PickList label="Trainers to show" all={catalog.trainers} selected={p.trainerIds} onChange={trainerIds => set({ trainerIds })} empty="No active trainers yet. Trainers appear here once they have joined." renderLabel={x => `${x.name}${x.specialization ? ` · ${x.specialization}` : ''}`} />
        {p.trainerIds.length > 0 && <div className="space-y-3"><span className="text-[13px] font-medium text-foreground/80">Qualifications (optional)</span>{p.trainerIds.map(id => { const tr = catalog.trainers.find(x => x.id === id); return tr && <T key={id} label={tr.name} value={p.qualifications[id]} max={120} onChange={v => set({ qualifications: { ...p.qualifications, [id]: v } })} /> })}</div>}
        <p className="text-xs text-muted-foreground">Photos, specialisation and bio come from each trainer’s BGM profile.</p>
      </div>
    )
    case 'gallery': return (
      <div className="space-y-4">
        <T label="Heading" value={p.heading} onChange={v => set({ heading: v })} />
        <T label="Intro (optional)" value={p.intro} max={200} onChange={v => set({ intro: v })} />
        <ItemList items={p.images} max={60} onChange={images => set({ images })} addLabel="Add photo" blank={{}} render={(it, up) => (
          <div className="flex gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {it.url ? <img src={it.url} alt="" className="h-16 w-16 rounded-md object-cover shrink-0" /> : <button type="button" className="h-16 w-16 rounded-md border border-dashed border-border text-xs shrink-0" onClick={() => ui.pickImage({}, m => up({ url: m.url, mediaId: m.id }))}>Choose</button>}
            <div className="flex-1 space-y-2 min-w-0">
              <input className={inputClass} placeholder="Caption (optional)" value={it.caption || ''} maxLength={120} onChange={e => up({ caption: e.target.value })} aria-label="Caption" />
              <input className={inputClass} placeholder="Describe the photo" value={it.alt || ''} maxLength={200} onChange={e => up({ alt: e.target.value })} aria-label="Photo description" />
            </div>
          </div>
        )} />
        <Button type="button" variant="outline" className="h-9 text-sm" onClick={() => ui.pickImage({ multiple: true, title: 'Add photos to your gallery' }, (list) => set({ images: [...p.images, ...list.map(m => ({ id: uid('g'), url: m.url, alt: m.alt || '', caption: '', mediaId: m.id }))].slice(0, 60) }))} data-testid="gallery-add-many"><Plus className="h-4 w-4 mr-1.5" />Add several photos</Button>
      </div>
    )
    case 'hours': return (
      <div className="space-y-4">
        <T label="Heading" value={p.heading} onChange={v => set({ heading: v })} />
        <T label="Note (optional)" value={p.note} max={200} onChange={v => set({ note: v })} />
        <p className="text-xs text-muted-foreground">The times themselves are edited under <strong>Gym info</strong>, so they stay the same everywhere on your site.</p>
      </div>
    )
    case 'contact': return (
      <div className="space-y-4">
        <T label="Heading" value={p.heading} onChange={v => set({ heading: v })} />
        <T label="Intro (optional)" value={p.intro} max={200} onChange={v => set({ intro: v })} />
        <Toggle label="Show a map" checked={p.showMap} onChange={v => set({ showMap: v })} />
        <Toggle label="Show the contact form" checked={p.showForm} onChange={v => set({ showForm: v })} />
        <p className="text-xs text-muted-foreground">Phone, e-mail, address and map location are edited under <strong>Gym info</strong>.</p>
      </div>
    )
    case 'cta': return (
      <div className="space-y-4">
        <T label="Heading" value={p.heading} onChange={v => set({ heading: v })} />
        <T label="Text (optional)" value={p.text} max={200} onChange={v => set({ text: v })} />
        <CtaEdit label="Button" value={p.button} pages={pages} onChange={v => set({ button: v })} />
      </div>
    )
    case 'faq': return (
      <div className="space-y-4">
        <T label="Heading" value={p.heading} onChange={v => set({ heading: v })} />
        <ItemList items={p.items} onChange={items => set({ items })} addLabel="Add question" blank={{ q: '', a: '' }} render={(it, up) => (
          <><T label="Question" value={it.q} max={160} onChange={v => up({ q: v })} /><A label="Answer" value={it.a} max={800} rows={3} onChange={v => up({ a: v })} /></>
        )} />
      </div>
    )
    case 'text': return (
      <div className="space-y-4">
        <T label="Heading (optional)" value={p.heading} onChange={v => set({ heading: v })} />
        <A label="Text" hint="Leave an empty line between paragraphs." value={p.body} rows={8} onChange={v => set({ body: v })} />
      </div>
    )
    case 'join': return (
      <div className="space-y-4">
        <T label="Heading" value={p.heading} onChange={v => set({ heading: v })} />
        <T label="Text (optional)" value={p.text} max={200} onChange={v => set({ text: v })} />
        <Field label="Form opens on"><select className={inputClass} value={p.defaultType} onChange={e => set({ defaultType: e.target.value })}><option value="join">Join (membership application)</option><option value="visit">Book a visit</option><option value="contact">Message</option></select></Field>
        <p className="text-xs text-muted-foreground">Applications arrive in Website Studio → Enquiries, and you get a notification.</p>
      </div>
    )
    default: return null
  }
}
