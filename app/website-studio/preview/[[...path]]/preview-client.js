'use client'
import { useEffect, useMemo, useState } from 'react'
import { notFound } from 'next/navigation'
import { SiteRenderer } from '@/components/site/site-renderer'
import { normalizeSite } from '@/lib/domain/website/schema'

// Renders the saved draft, and — when shown inside the editor — the editor's
// unsaved changes, sent with postMessage from the same origin only.
export default function PreviewClient({ initial, pageSlug }) {
  const [raw, setRaw] = useState(initial.draft)
  const [slug, setSlug] = useState(pageSlug)
  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return
      const d = e.data
      if (d?.type === 'bgm-site-draft' && d.draft) { setRaw(d.draft); if (typeof d.page === 'string') setSlug(d.page) }
    }
    window.addEventListener('message', onMsg)
    // Inside the editor, menu links switch the previewed page without reloading.
    const onClick = (e) => {
      const a = e.target.closest?.('a[href^="/website-studio/preview"]')
      if (!a || window.parent === window) return
      e.preventDefault()
      const next = a.getAttribute('href').replace(/^\/website-studio\/preview\/?/, '').split(/[?#]/)[0]
      setSlug(next)
      window.parent.postMessage({ type: 'bgm-preview-nav', page: next }, window.location.origin)
    }
    document.addEventListener('click', onClick)
    if (window.parent !== window) window.parent.postMessage({ type: 'bgm-preview-ready' }, window.location.origin)
    return () => { window.removeEventListener('message', onMsg); document.removeEventListener('click', onClick) }
  }, [])
  const site = useMemo(() => normalizeSite(raw, { imageHosts: initial.imageHosts }), [raw, initial.imageHosts])
  const page = site.pages.find(p => p.slug === slug) || (slug ? null : site.pages[0])
  if (!page) notFound()
  return <SiteRenderer site={site} page={page} catalog={initial.catalog} slug={initial.slug} base="/website-studio/preview" preview />
}
