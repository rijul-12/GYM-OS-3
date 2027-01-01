'use client'
// Super Admin: BGM's own Razorpay account, used when gyms pay their subscription.
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, Modal, formatDate } from '@/components/ui-kit'
import { ConnectModal, WebhookBox } from '@/components/payment-setup'
import { getBgmPaymentSetup, connectBgmRazorpay, saveBgmWebhookSecret, disconnectBgmRazorpay } from '@/actions/db/bgm-billing'

export function BgmPaymentSetup() {
  const [setup, setSetup] = useState(null)
  const [connectOpen, setConnectOpen] = useState(false)
  const [disconnectOpen, setDisconnectOpen] = useState(false)
  useEffect(() => { getBgmPaymentSetup().then(r => setSetup(r?.error ? { gateway: { connected: false }, error: r.error } : r)).catch(() => setSetup({ gateway: { connected: false } })) }, [])
  const gw = setup?.gateway || { connected: false }
  const onConnected = (g) => { setSetup(s => ({ ...s, gateway: g })); setConnectOpen(false) }

  return (
    <Card title="Subscription payments (Razorpay)" subtitle="BGM's own Razorpay account. Gyms pay their monthly subscription here, by card, UPI or net-banking.">
      {!setup ? <div className="text-sm text-muted-foreground">Loading…</div> : gw.connected ? (
        <div className="space-y-4" data-testid="bgm-gateway-connected">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 text-success px-2.5 py-1 text-xs font-medium"><Check className="h-3.5 w-3.5" />Razorpay connected</span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${gw.mode === 'live' ? 'bg-primary/10 text-primary' : 'bg-warning/10 text-warning'}`}>{gw.mode === 'live' ? 'Live mode — real money' : 'Test mode — no real money'}</span>
            <span className="font-mono text-xs text-muted-foreground break-all">{gw.keyId}</span>
          </div>
          <WebhookBox setup={setup} saveWebhook={saveBgmWebhookSecret} onSaved={(g) => setSetup(s => ({ ...s, gateway: g }))}
            hint="Subscriptions are already confirmed when the owner pays. A webhook also catches payments whose confirmation was interrupted, and refunds." />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-10" onClick={() => setConnectOpen(true)}>Change keys</Button>
            <Button variant="outline" className="h-10 text-destructive" onClick={() => setDisconnectOpen(true)} data-testid="bgm-gateway-disconnect">Disconnect</Button>
          </div>
          {gw.connectedAt && <p className="text-[11px] text-muted-foreground">Connected {formatDate(gw.connectedAt)}. The Key Secret is stored encrypted and is never shown again.</p>}
        </div>
      ) : (
        <div className="space-y-3">
          <ol className="text-sm text-foreground/70 space-y-1.5 list-decimal pl-5">
            <li>Open a Razorpay account for BGM at <a className="underline" href="https://dashboard.razorpay.com/signup" target="_blank" rel="noreferrer">razorpay.com</a>. Use Test mode first; live keys come after KYC.</li>
            <li>In Razorpay, go to <strong>Account &amp; Settings → API Keys</strong> and generate a key.</li>
            <li>Paste the Key ID and Key Secret here.</li>
          </ol>
          {setup.envConfigured && <p className="text-xs text-muted-foreground">Keys from AWS settings are in use now. Keys you connect here take their place.</p>}
          {setup.encryptionReady === false ? (
            <div className="rounded-lg border border-warning/30 bg-warning/10 text-warning text-xs p-3" data-testid="bgm-gateway-unavailable">Not available yet: PAYMENT_KEYS_SECRET is missing or shorter than 32 characters in AWS.</div>
          ) : (
            <Button className="h-11" onClick={() => setConnectOpen(true)} data-testid="bgm-gateway-connect">Connect Razorpay</Button>
          )}
        </div>
      )}
      <ConnectModal open={connectOpen} onClose={() => setConnectOpen(false)} webhookUrl={setup?.webhookUrl} onConnected={onConnected}
        connect={connectBgmRazorpay} title="Connect BGM's Razorpay" liveText="Razorpay connected. Gyms can now pay their subscription online." />
      <Modal open={disconnectOpen} onClose={() => setDisconnectOpen(false)} title="Disconnect BGM's Razorpay?"
        footer={<><Button variant="outline" onClick={() => setDisconnectOpen(false)}>Cancel</Button><Button className="bg-destructive hover:bg-destructive text-white border-0" data-testid="bgm-confirm-disconnect" onClick={async () => {
          const res = await disconnectBgmRazorpay()
          setDisconnectOpen(false)
          if (res.error) return toast.error(res.error)
          setSetup(s => ({ ...s, gateway: { connected: false } })); toast.success('Razorpay disconnected')
        }}>Disconnect</Button></>}>
        <p className="text-sm text-foreground/70">Gyms will not be able to pay their subscription online until keys are connected again. Past payments are not affected.</p>
      </Modal>
    </Card>
  )
}
