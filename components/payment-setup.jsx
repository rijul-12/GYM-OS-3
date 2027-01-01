'use client'
// Owner settings: every way members can pay the gym. UPI, QR, bank and link
// are confirmed by the owner; the gym's own Razorpay is confirmed automatically.
import { useEffect, useRef, useState } from 'react'
import QRCode from 'react-qr-code'
import { toast } from 'sonner'
import { Check, Copy, ExternalLink, ImagePlus, Landmark, Link2, QrCode, ShieldCheck, Smartphone, Trash2, Zap } from 'lucide-react'
import { useBrand } from '@/components/brand-provider'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { Card, Modal, Field, inputClass, formatDate } from '@/components/ui-kit'
import { compressSiteImage } from '@/lib/image-utils'
import { upiUri, IFSC, ACCOUNT_NUMBER } from '@/lib/domain/payment-methods'
import { getPaymentSetup, connectRazorpay, disconnectRazorpay, setRazorpayEnabled, saveRazorpayWebhookSecret, uploadPaymentQr, removePaymentQr } from '@/actions/db/payment-setup'

const UPI_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/

function Method({ icon: Icon, title, desc, on, onToggle, testId, children }) {
  return (
    <div className="py-4 border-b border-border last:border-0">
      <div className="flex items-start justify-between gap-3">
        <div className="flex gap-3 min-w-0">
          <div className="h-9 w-9 shrink-0 rounded-lg bg-primary/10 text-primary grid place-items-center"><Icon className="h-4 w-4" aria-hidden /></div>
          <div className="min-w-0"><div className="text-sm font-medium">{title}</div><div className="text-xs text-muted-foreground mt-0.5">{desc}</div></div>
        </div>
        <Switch checked={!!on} onCheckedChange={onToggle} aria-label={title} data-testid={testId} />
      </div>
      {on && children && <div className="mt-4 sm:pl-12 space-y-3">{children}</div>}
    </div>
  )
}

/** A text field that saves when you leave it, and only if it is valid. */
function SaveOnBlur({ label, hint, value, onSave, validate, placeholder, testId, transform = (v) => v, ...rest }) {
  const [text, setText] = useState(value || '')
  const [error, setError] = useState('')
  useEffect(() => { setText(value || '') }, [value])
  const commit = () => {
    const v = transform(text.trim())
    const problem = v && validate ? validate(v) : ''
    if (problem) { setError(problem); return }
    setError('')
    if (v !== (value || '')) onSave(v)
  }
  const id = `f-${testId}`
  return (
    <Field label={label} hint={error ? undefined : hint}>
      <input id={id} className={inputClass} value={text} placeholder={placeholder} data-testid={testId}
        onChange={e => { setText(e.target.value); if (error) setError('') }} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
        aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} {...rest} />
      {error && <p id={`${id}-err`} className="text-xs text-destructive mt-1">{error}</p>}
    </Field>
  )
}

export function PaymentSetup() {
  const { brand, setBrand } = useBrand()
  const [setup, setSetup] = useState(null)
  const [connectOpen, setConnectOpen] = useState(false)
  const [disconnectOpen, setDisconnectOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef(null)

  useEffect(() => { getPaymentSetup().then(r => setSetup(r?.error ? { gateway: { connected: false }, error: r.error } : r)).catch(() => setSetup({ gateway: { connected: false } })) }, [])
  const gw = setup?.gateway || { connected: false }

  const pickQr = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true)
    try {
      const { dataUrl } = await compressSiteImage(file, { maxSide: 1200, png: true })
      const res = await uploadPaymentQr(dataUrl)
      if (res.error) toast.error(res.error)
      else { setBrand({ payment_qr: res.payment_qr, payment_qr_enabled: true }); toast.success('Payment QR saved') }
    } catch (err) { toast.error(err.message || 'The image could not be uploaded.') } finally { setUploading(false) }
  }
  const dropQr = async () => {
    const res = await removePaymentQr()
    if (res.error) return toast.error(res.error)
    setBrand({ payment_qr: null, payment_qr_enabled: false })
    toast.success('Payment QR removed')
  }
  const toggleGateway = async (v) => {
    const res = await setRazorpayEnabled(v)
    if (res.error) return toast.error(res.error)
    setSetup(s => ({ ...s, gateway: res.gateway }))
    toast.success(v ? 'Online payments switched on' : 'Online payments paused — members will not see “Pay online”')
  }

  const upiPreview = brand.upi_id && UPI_RE.test(brand.upi_id) ? upiUri({ upiId: brand.upi_id, name: brand.gymName, amount: 0 }) : null

  return (<>
    <Card title="Pay online — confirmed automatically" subtitle="Connect your own Razorpay account. Members pay by card, UPI or net-banking and the money goes straight to your bank. BGM never holds it.">
      {!setup ? <div className="text-sm text-muted-foreground">Loading…</div> : gw.connected ? (
        <div className="space-y-4" data-testid="gateway-connected">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 text-success px-2.5 py-1 text-xs font-medium"><Check className="h-3.5 w-3.5" />Razorpay connected</span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${gw.mode === 'live' ? 'bg-primary/10 text-primary' : 'bg-warning/10 text-warning'}`}>{gw.mode === 'live' ? 'Live mode — real money' : 'Test mode — no real money'}</span>
            <span className="font-mono text-xs text-muted-foreground break-all">{gw.keyId}</span>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
            <div className="text-sm"><div className="font-medium">Show “Pay online” to members</div><div className="text-xs text-muted-foreground">Switch off to pause without removing your keys.</div></div>
            <Switch checked={gw.enabled} onCheckedChange={toggleGateway} aria-label="Show Pay online to members" data-testid="gateway-enabled" />
          </div>
          <WebhookBox setup={setup} onSaved={(g) => setSetup(s => ({ ...s, gateway: g }))} />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-10" onClick={() => setConnectOpen(true)}>Change keys</Button>
            <Button variant="outline" className="h-10 text-destructive" onClick={() => setDisconnectOpen(true)} data-testid="gateway-disconnect">Disconnect</Button>
          </div>
          {gw.connectedAt && <p className="text-[11px] text-muted-foreground">Connected {formatDate(gw.connectedAt)}. Your Key Secret is stored encrypted and is never shown again.</p>}
        </div>
      ) : (
        <div className="space-y-3">
          <ol className="text-sm text-foreground/70 space-y-1.5 list-decimal pl-5">
            <li>Open a free account at <a className="underline" href="https://dashboard.razorpay.com/signup" target="_blank" rel="noreferrer">razorpay.com</a> and finish its KYC with your bank details.</li>
            <li>In Razorpay, go to <strong>Account &amp; Settings → API Keys</strong> and generate a key.</li>
            <li>Paste the Key ID and Key Secret here. Try it with test keys first if you like.</li>
          </ol>
          {setup.encryptionReady === false
            ? <p className="text-sm text-warning" data-testid="gateway-unavailable">Not available yet: BGM is finishing a security set-up on its side. You can still use UPI, QR, bank transfer or a payment link below.</p>
            : <Button className="h-11" onClick={() => setConnectOpen(true)} data-testid="gateway-connect"><Zap className="h-4 w-4 mr-1.5" />Connect Razorpay</Button>}
        </div>
      )}
    </Card>

    <Card className="mt-4" title="Other ways to pay you" subtitle="Members pay you directly, then tap “I have paid”. The payment stays “waiting for you to verify” until you confirm it in Payments.">
      <Method icon={Smartphone} title="UPI ID" desc="Members get a ready-to-scan QR with the exact amount, and a button to open their UPI app." on={brand.upi_enabled} onToggle={v => setBrand({ upi_enabled: v })} testId="upi-enabled">
        <SaveOnBlur label="Your UPI ID" placeholder="yourgym@okhdfcbank" value={brand.upi_id} autoCapitalize="none" autoComplete="off" testId="upi-id"
          validate={v => (UPI_RE.test(v) ? '' : 'Enter a valid UPI ID, e.g. yourgym@okhdfcbank')} onSave={v => { setBrand({ upi_id: v }); toast.success(v ? 'UPI ID saved' : 'UPI ID removed') }} />
        <label className="flex items-center justify-between gap-3 text-sm"><span>Show my UPI ID to members<span className="block text-xs text-muted-foreground">Only signed-in members of your gym can see it.</span></span><Switch checked={brand.upi_show_to_members !== false} onCheckedChange={v => setBrand({ upi_show_to_members: v })} aria-label="Show UPI ID to members" /></label>
        {upiPreview && <div className="flex items-center gap-3"><div className="bg-white p-2 rounded-lg"><QRCode value={upiPreview} size={88} /></div><p className="text-xs text-muted-foreground">Preview. Members see this with their own amount already filled in.</p></div>}
      </Method>

      <Method icon={QrCode} title="Your own payment QR" desc="Upload the QR from PhonePe, Paytm, Google Pay or your bank's business app." on={brand.payment_qr_enabled} onToggle={v => (v && !brand.payment_qr?.url ? fileRef.current?.click() : setBrand({ payment_qr_enabled: v }))} testId="qr-enabled">
        {brand.payment_qr?.url
          ? <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={brand.payment_qr.url} alt="Your payment QR" className="h-28 w-28 object-contain rounded-lg border border-border bg-white" data-testid="qr-image" />
            <div className="flex flex-col gap-2">
              <Button variant="outline" className="h-10" disabled={uploading} onClick={() => fileRef.current?.click()}><ImagePlus className="h-4 w-4 mr-1.5" />{uploading ? 'Uploading…' : 'Replace'}</Button>
              <Button variant="outline" className="h-10 text-destructive" onClick={dropQr}><Trash2 className="h-4 w-4 mr-1.5" />Remove</Button>
            </div>
          </div>
          : <Button variant="outline" className="h-10" disabled={uploading} onClick={() => fileRef.current?.click()}><ImagePlus className="h-4 w-4 mr-1.5" />{uploading ? 'Uploading…' : 'Upload QR image'}</Button>}
      </Method>
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={pickQr} data-testid="qr-file" />

      <Method icon={Landmark} title="Bank transfer" desc="Show your account number and IFSC for NEFT / IMPS transfers." on={brand.bank_enabled} onToggle={v => setBrand({ bank_enabled: v })} testId="bank-enabled">
        <div className="grid sm:grid-cols-2 gap-3">
          <SaveOnBlur label="Account holder name" value={brand.bank_account_name} testId="bank-name" maxLength={80} onSave={v => setBrand({ bank_account_name: v })} />
          <SaveOnBlur label="Bank name (optional)" value={brand.bank_name} testId="bank-bank" maxLength={80} onSave={v => setBrand({ bank_name: v })} />
          <SaveOnBlur label="Account number" value={brand.bank_account_number} inputMode="numeric" autoComplete="off" testId="bank-account" transform={v => v.replace(/\s/g, '')}
            validate={v => (ACCOUNT_NUMBER.test(v) ? '' : 'Enter 6–20 digits, no spaces.')} onSave={v => { setBrand({ bank_account_number: v }); toast.success('Account number saved') }} />
          <SaveOnBlur label="IFSC code" value={brand.bank_ifsc} autoCapitalize="characters" autoComplete="off" testId="bank-ifsc" transform={v => v.toUpperCase()} maxLength={11}
            validate={v => (IFSC.test(v) ? '' : 'Enter a valid IFSC, e.g. HDFC0001234')} onSave={v => { setBrand({ bank_ifsc: v }); toast.success('IFSC saved') }} />
        </div>
        {brand.bank_enabled && !(ACCOUNT_NUMBER.test(brand.bank_account_number || '') && IFSC.test(brand.bank_ifsc || '')) && <p className="text-xs text-warning">Members see bank details once both the account number and IFSC are filled in.</p>}
      </Method>

      <Method icon={Link2} title="Payment link" desc="A link you already use, such as a Razorpay Payment Page, Instamojo or PayU link." on={brand.paylink_enabled} onToggle={v => setBrand({ paylink_enabled: v })} testId="paylink-enabled">
        <SaveOnBlur label="Link" placeholder="https://rzp.io/l/yourgym" value={brand.paylink_url} autoCapitalize="none" inputMode="url" testId="paylink-url"
          validate={v => { try { return new URL(v).protocol === 'https:' ? '' : 'The link must start with https://' } catch { return 'Enter a full link starting with https://' } }}
          onSave={v => { setBrand({ paylink_url: v }); toast.success('Payment link saved') }} />
      </Method>

      <div className="pt-4">
        <SaveOnBlur label="Note for members (optional)" hint="For example: “Please write your phone number in the payment note.”" value={brand.payment_note} maxLength={300} testId="payment-note" onSave={v => setBrand({ payment_note: v })} />
      </div>
    </Card>

    <ConnectModal open={connectOpen} onClose={() => setConnectOpen(false)} webhookUrl={setup?.webhookUrl} onConnected={(g) => { setSetup(s => ({ ...s, gateway: g })); setConnectOpen(false) }} />
    <Modal open={disconnectOpen} onClose={() => setDisconnectOpen(false)} title="Disconnect Razorpay?"
      footer={<><Button variant="outline" onClick={() => setDisconnectOpen(false)}>Cancel</Button><Button className="bg-destructive hover:bg-destructive text-white border-0" data-testid="confirm-disconnect" onClick={async () => {
        const res = await disconnectRazorpay()
        if (res.error) return toast.error(res.error)
        setSetup(s => ({ ...s, gateway: { connected: false } })); setDisconnectOpen(false); toast.success('Razorpay disconnected')
      }}>Disconnect</Button></>}>
      <p className="text-sm text-foreground/70">Members will no longer see “Pay online”. BGM deletes your keys. Payments already made stay in your Razorpay account and in BGM's records.</p>
    </Modal>
  </>)
}

export function WebhookBox({ setup, onSaved, saveWebhook = saveRazorpayWebhookSecret, hint = 'Payments are already confirmed when members pay. A webhook also catches payments whose confirmation was interrupted, and refunds.' }) {
  const [open, setOpen] = useState(false)
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const gw = setup.gateway
  const save = async () => {
    setBusy(true)
    const res = await saveWebhook(secret)
    setBusy(false)
    if (res.error) return toast.error(res.error)
    onSaved(res.gateway); setSecret(''); setOpen(false); toast.success('Webhook secret saved')
  }
  return (
    <div className="rounded-lg border border-border p-3 text-sm">
      <div className="flex items-start gap-2"><ShieldCheck className={`h-4 w-4 mt-0.5 shrink-0 ${gw.webhookConfigured ? 'text-success' : 'text-muted-foreground'}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="font-medium">Instant updates (recommended)</div>
          <div className="text-xs text-muted-foreground">{gw.webhookConfigured ? (gw.lastWebhookAt ? `Working — last update ${formatDate(gw.lastWebhookAt)}.` : 'Secret saved. Waiting for the first update from Razorpay.') : hint}</div>
          {!open && <button className="text-xs underline mt-1" onClick={() => setOpen(true)}>{gw.webhookConfigured ? 'Change webhook secret' : 'Set up webhook'}</button>}
        </div>
      </div>
      {open && <div className="mt-3 space-y-3">
        <WebhookSteps url={setup.webhookUrl} />
        <Field label="Webhook secret (the one you typed in Razorpay)"><input className={inputClass} type="password" autoComplete="off" value={secret} onChange={e => setSecret(e.target.value)} data-testid="webhook-secret" /></Field>
        <div className="flex gap-2"><Button className="h-10" disabled={busy || secret.length < 8} onClick={save}>{busy ? 'Saving…' : 'Save'}</Button><Button variant="outline" className="h-10" onClick={() => setOpen(false)}>Cancel</Button></div>
      </div>}
    </div>
  )
}

function WebhookSteps({ url }) {
  return (
    <ol className="text-xs text-foreground/70 space-y-1.5 list-decimal pl-4">
      <li>In Razorpay open <strong>Account &amp; Settings → Webhooks → Add new webhook</strong>.</li>
      <li className="break-all">Webhook URL: <span className="font-mono">{url}</span> <button type="button" className="inline-flex align-middle ml-1" aria-label="Copy webhook URL" onClick={() => navigator.clipboard?.writeText(url).then(() => toast.success('Webhook URL copied'))}><Copy className="h-3.5 w-3.5" /></button></li>
      <li>Type any secret (a long password you make up) and tick <strong>payment.captured</strong>, <strong>payment.failed</strong> and <strong>refund.processed</strong>.</li>
      <li>Paste the same secret here.</li>
    </ol>
  )
}

export function ConnectModal({ open, onClose, onConnected, webhookUrl, connect = connectRazorpay, title = 'Connect your Razorpay', liveText = 'Razorpay connected. Members can now pay you online.' }) {
  const [keyId, setKeyId] = useState('')
  const [keySecret, setKeySecret] = useState('')
  const [hook, setHook] = useState('')
  const [err, setErr] = useState({})
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!open) { setKeyId(''); setKeySecret(''); setHook(''); setErr({}) } }, [open])
  const submit = async () => {
    setBusy(true); setErr({})
    try {
      const res = await connect({ keyId, keySecret, webhookSecret: hook })
      if (res.error) { setErr({ [res.field || 'form']: res.error }); return }
      toast.success(res.gateway.mode === 'live' ? liveText : 'Razorpay connected in test mode. No real money moves until you use live keys.')
      // Clear the typed secret before the dialog animates away.
      setKeySecret(''); setHook('')
      requestAnimationFrame(() => onConnected(res.gateway))
    } catch { setErr({ form: 'Network error. Nothing was saved — please try again.' }) } finally { setBusy(false) }
  }
  const E = ({ f }) => (err[f] ? <p className="text-xs text-destructive mt-1" role="alert">{err[f]}</p> : null)
  return (
    <Modal open={open} onClose={onClose} title={title}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy || !keyId || !keySecret} onClick={submit} data-testid="gateway-save">{busy ? 'Checking with Razorpay…' : 'Check and connect'}</Button></>}>
      <div className="space-y-3">
        <p className="text-sm text-foreground/70">Find these in Razorpay under <strong>Account &amp; Settings → API Keys</strong>. <a className="underline inline-flex items-center gap-0.5" href="https://dashboard.razorpay.com/app/website-app-settings/api-keys" target="_blank" rel="noreferrer">Open Razorpay<ExternalLink className="h-3 w-3" /></a></p>
        <Field label="Key ID"><input className={`${inputClass} font-mono`} placeholder="rzp_live_…" autoCapitalize="none" autoComplete="off" spellCheck={false} value={keyId} onChange={e => setKeyId(e.target.value.trim())} data-testid="gateway-key-id" /><E f="keyId" /></Field>
        <Field label="Key Secret" hint="Stored encrypted. BGM never shows it again."><input className={`${inputClass} font-mono`} type="password" autoComplete="off" spellCheck={false} value={keySecret} onChange={e => setKeySecret(e.target.value.trim())} data-testid="gateway-key-secret" /><E f="keySecret" /></Field>
        <details className="text-sm"><summary className="cursor-pointer text-foreground/70">Webhook secret (optional, can be added later)</summary>
          <div className="mt-3 space-y-3"><WebhookSteps url={webhookUrl} /><input className={inputClass} type="password" autoComplete="off" value={hook} onChange={e => setHook(e.target.value.trim())} aria-label="Webhook secret" /><E f="webhookSecret" /></div>
        </details>
        <E f="form" />
      </div>
    </Modal>
  )
}
