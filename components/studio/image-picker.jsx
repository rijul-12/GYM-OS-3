'use client'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Upload, Loader2, Trash2, Check, ImageIcon, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui-kit'
import { compressSiteImage } from '@/lib/image-utils'
import { uploadSiteImage, deleteSiteImage } from '@/actions/db/website'

/**
 * The gym's image library. Upload (compressed in the browser, checked again on
 * the server), choose one or several, or delete unused images.
 */
export function ImagePicker({ open, onClose, media, setMedia, onPick, multiple = false, kind = 'photo', title = 'Choose an image' }) {
  const [chosen, setChosen] = useState([])
  const [busy, setBusy] = useState(0)
  const input = useRef(null)
  const isLogo = kind === 'logo' || kind === 'favicon'

  async function upload(files) {
    const list = [...files].slice(0, 20)
    setBusy(list.length)
    for (const file of list) {
      try {
        const { dataUrl, width, height } = await compressSiteImage(file, { maxSide: isLogo ? 512 : 1920, png: isLogo && file.type === 'image/png' })
        const r = await uploadSiteImage({ dataUrl, width, height, kind, alt: '' })
        if (r?.error) toast.error(`${file.name}: ${r.error}`)
        else { setMedia(m => [r.media, ...m]); setChosen(c => multiple ? [...c, r.media.id] : [r.media.id]) }
      } catch (e) { toast.error(`${file.name}: ${e.message || 'could not be uploaded'}`) }
      setBusy(n => n - 1)
    }
    if (input.current) input.current.value = ''
  }

  async function remove(m) {
    const r = await deleteSiteImage(m.id)
    if (r?.error) { toast.error(r.error); return }
    setMedia(list => list.filter(x => x.id !== m.id)); setChosen(c => c.filter(id => id !== m.id))
    toast.success('Image deleted.')
  }

  const toggle = (id) => setChosen(c => multiple ? (c.includes(id) ? c.filter(x => x !== id) : [...c, id]) : [id])
  const done = () => {
    const picked = chosen.map(id => media.find(m => m.id === id)).filter(Boolean)
    if (!picked.length) return
    onPick(multiple ? picked : picked[0]); setChosen([]); onClose()
  }

  return (
    <Modal open={open} onClose={() => { setChosen([]); onClose() }} title={title} wide
      footer={<><Button variant="outline" onClick={() => { setChosen([]); onClose() }}>Cancel</Button><Button onClick={done} disabled={!chosen.length} data-testid="picker-use">{multiple && chosen.length > 1 ? `Use ${chosen.length} images` : 'Use image'}</Button></>}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <p className="text-sm text-muted-foreground">JPG, PNG or WebP. Large photos are resized automatically.</p>
        <Button variant="outline" onClick={() => input.current?.click()} disabled={busy > 0} className="h-10" data-testid="picker-upload">
          {busy > 0 ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Uploading {busy}…</> : <><Upload className="h-4 w-4 mr-2" />Upload</>}
        </Button>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple={multiple} className="sr-only" onChange={e => e.target.files?.length && upload(e.target.files)} data-testid="picker-file" aria-label="Upload images" />
      </div>
      {media.length === 0 ? (
        <button type="button" onClick={() => input.current?.click()} className="w-full rounded-xl border-2 border-dashed border-border py-12 text-center text-sm text-muted-foreground hover:border-ring/60">
          <ImageIcon className="h-8 w-8 mx-auto mb-2 opacity-60" />No images yet. Upload photos of your gym.
        </button>
      ) : (
        <ul className="grid grid-cols-3 sm:grid-cols-4 gap-2" data-testid="picker-grid">
          {media.map(m => {
            const on = chosen.includes(m.id)
            return (
              <li key={m.id} className="relative group">
                <button type="button" onClick={() => toggle(m.id)} aria-pressed={on} aria-label={on ? 'Selected image' : 'Select image'} className={`block w-full aspect-square rounded-lg overflow-hidden border-2 ${on ? 'border-primary' : 'border-transparent'} bg-muted`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.url} alt="" className="w-full h-full object-cover" loading="lazy" />
                  {on && <span className="absolute top-1.5 left-1.5 h-6 w-6 rounded-full bg-primary text-primary-foreground grid place-items-center"><Check className="h-3.5 w-3.5" /></span>}
                </button>
                <button type="button" onClick={() => remove(m)} aria-label="Delete image" className="absolute top-1.5 right-1.5 h-7 w-7 rounded-md bg-black/60 text-white grid place-items-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"><Trash2 className="h-3.5 w-3.5" /></button>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}

/** A small "image slot" control: thumbnail + choose / remove. */
export function ImageSlot({ value, onChange, onOpen, label = 'Image', alt = true }) {
  return (
    <div className="space-y-2">
      <span className="text-[13px] font-medium text-foreground/80">{label}</span>
      <div className="flex items-center gap-3">
        <button type="button" onClick={onOpen} className="h-16 w-24 rounded-lg border border-border bg-muted overflow-hidden grid place-items-center shrink-0 hover:border-ring/60" aria-label={value ? `Change ${label.toLowerCase()}` : `Choose ${label.toLowerCase()}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {value?.url ? <img src={value.url} alt="" className="w-full h-full object-cover" /> : <ImageIcon className="h-5 w-5 text-muted-foreground" />}
        </button>
        <div className="flex gap-2 flex-wrap">
          <Button type="button" variant="outline" className="h-9 text-xs" onClick={onOpen}>{value ? 'Change' : 'Choose'}</Button>
          {value && <Button type="button" variant="outline" className="h-9 text-xs" onClick={() => onChange(null)}><X className="h-3.5 w-3.5 mr-1" />Remove</Button>}
        </div>
      </div>
      {value && alt && <input value={value.alt || ''} onChange={e => onChange({ ...value, alt: e.target.value })} placeholder="Describe the photo (for search engines and screen readers)" maxLength={200} className="w-full h-9 rounded-lg bg-background border border-input px-3 text-sm" aria-label={`${label} description`} />}
    </div>
  )
}
