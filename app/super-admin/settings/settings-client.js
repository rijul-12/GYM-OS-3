'use client'
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { LogOut } from 'lucide-react'
import { SuperAdminShell } from '@/components/superadmin-shell'
import { PhotoUploader } from '@/components/photo-uploader'
import { AppearanceSettings } from '@/components/appearance-settings'
import { BgmPaymentSetup } from '@/components/bgm-payment-setup'
import { Button } from '@/components/ui/button'
import { Card, Field, inputClass } from '@/components/ui-kit'
import { useAuth } from '@/lib/auth'
import { savePricingSettings, saveBusinessSettings } from '@/actions/db/superadmin'

export default function SettingsClient({ pricing, business }) {
  const { user, signOut } = useAuth()
  const [pending, start] = useTransition()
  const [f, setF] = useState({ BASE_PLATFORM_FEE: pricing?.BASE_PLATFORM_FEE ?? 1999, ACTIVE_MEMBER_RATE: pricing?.ACTIVE_MEMBER_RATE ?? 20, REGISTRATION_FEE: pricing?.REGISTRATION_FEE ?? 2999 })
  const [signingOut, setSigningOut] = useState(false)
  const save = () => start(async () => {
    const res = await savePricingSettings(f)
    if (res?.error) toast.error(res.error); else toast.success('Pricing saved. It applies to the next payment each gym makes.')
  })
  const logout = async () => { setSigningOut(true); try { await signOut() } finally { window.location.assign('/login') } }

  return (
    <SuperAdminShell title="Settings" subtitle="Your profile, platform pricing and subscription payments">
      <div className="space-y-4 max-w-2xl">
        <Card title="Your profile">
          <PhotoUploader name={user?.name} />
          <div className="mt-4 text-sm"><div className="font-medium">{user?.name}</div><div className="text-muted-foreground break-all">{user?.email}</div></div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/forgot-password"><Button variant="outline" className="h-10">Change password</Button></Link>
            <Button variant="outline" className="h-10" disabled={signingOut} onClick={logout}><LogOut className="h-4 w-4 mr-2" />{signingOut ? 'Signing out…' : 'Sign out'}</Button>
          </div>
        </Card>
        <Card title="Platform pricing (INR)" subtitle="What gyms pay BGM. Changes are recorded in the audit log.">
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Monthly platform fee"><input className={inputClass} type="number" min="0" inputMode="numeric" value={f.BASE_PLATFORM_FEE} onChange={e => setF({ ...f, BASE_PLATFORM_FEE: e.target.value })} /></Field>
            <Field label="Per active member"><input className={inputClass} type="number" min="0" inputMode="numeric" value={f.ACTIVE_MEMBER_RATE} onChange={e => setF({ ...f, ACTIVE_MEMBER_RATE: e.target.value })} /></Field>
            <Field label="One-time registration fee"><input className={inputClass} type="number" min="0" inputMode="numeric" value={f.REGISTRATION_FEE} onChange={e => setF({ ...f, REGISTRATION_FEE: e.target.value })} /></Field>
          </div>
          <Button className="mt-4 h-11" disabled={pending} onClick={save}>{pending ? 'Saving…' : 'Save pricing'}</Button>
        </Card>
        <BusinessDetails initial={business} />
        <BgmPaymentSetup />
        <Card><AppearanceSettings /></Card>
      </div>
    </SuperAdminShell>
  )
}

function BusinessDetails({ initial }) {
  const [f, setF] = useState({ legalName: initial?.legalName || '', address: initial?.address || '', phone: initial?.phone || '', email: initial?.email || '', gstin: initial?.gstin || '', hours: initial?.hours || '' })
  const [err, setErr] = useState({})
  const [pending, start] = useTransition()
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const save = () => start(async () => {
    setErr({})
    const res = await saveBusinessSettings(f)
    if (res?.error) { setErr({ [res.field || 'form']: res.error }); toast.error(res.error) } else toast.success('Saved. The Contact page and policies now show these details.')
  })
  const E = ({ k }) => (err[k] ? <p className="text-xs text-destructive mt-1" role="alert">{err[k]}</p> : null)
  return (
    <Card title="Business details" subtitle="Shown on the Contact page and at the bottom of every policy page. Razorpay checks these before it allows live payments, so use the details from your Razorpay KYC.">
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Business name (as registered)"><input className={inputClass} value={f.legalName} onChange={set('legalName')} autoComplete="organization" data-testid="biz-name" /><E k="legalName" /></Field>
        <Field label="Support e-mail"><input className={inputClass} type="email" inputMode="email" value={f.email} onChange={set('email')} autoComplete="email" data-testid="biz-email" /><E k="email" /></Field>
        <Field label="Phone"><input className={inputClass} type="tel" inputMode="tel" value={f.phone} onChange={set('phone')} placeholder="+91 98765 43210" autoComplete="tel" data-testid="biz-phone" /><E k="phone" /></Field>
        <Field label="GSTIN (optional)"><input className={`${inputClass} uppercase`} value={f.gstin} onChange={set('gstin')} maxLength={15} autoCapitalize="characters" /><E k="gstin" /></Field>
        <div className="sm:col-span-2"><Field label="Registered address"><textarea className={`${inputClass} min-h-[88px] py-2`} value={f.address} onChange={set('address')} placeholder="Street, area, city, state, PIN code" autoComplete="street-address" data-testid="biz-address" /><E k="address" /></Field></div>
        <div className="sm:col-span-2"><Field label="Support hours (optional)"><input className={inputClass} value={f.hours} onChange={set('hours')} placeholder="Mon–Sat, 10 am – 7 pm IST" /></Field></div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button className="h-11" disabled={pending} onClick={save} data-testid="biz-save">{pending ? 'Saving…' : 'Save business details'}</Button>
        <a className="text-sm underline text-muted-foreground" href="/contact" target="_blank" rel="noreferrer">View Contact page</a>
      </div>
    </Card>
  )
}
