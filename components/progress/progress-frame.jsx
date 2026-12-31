'use client'
import { PortalShell } from '@/components/portal-shell'
import { Empty } from '@/components/ui-kit'
import { ProgressTabs, TAGLINE } from './progress-tabs'

/** Page frame for every BGM Progress screen; shows a friendly message when data can't load. */
export function ProgressFrame({ title = 'BGM Progress', error, children, actions }) {
  return (
    <PortalShell title={title} subtitle={TAGLINE} actions={actions}>
      <ProgressTabs />
      {error ? <Empty title="BGM Progress can't open right now" hint={error} /> : children}
    </PortalShell>
  )
}
