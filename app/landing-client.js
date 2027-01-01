'use client'
import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { motion } from 'framer-motion'
import { EASE_OUT } from '@/lib/motion'
import { QrCode, Users, Activity, CreditCard, UserCog, Database, BarChart3, Bell, Palette, Sparkles, Menu, X, Check, ScanLine, ListChecks, CircleCheck, ChevronDown, ArrowRight } from 'lucide-react'

const RED = '#e5484d'

// Sections rise in once as they scroll into view (skipped with reduce-motion).
const reveal = { initial: { opacity: 0, y: 14 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.45, ease: EASE_OUT } }

const TILE_COLOURS = ['#e5484d', '#f97316', '#22c55e', '#0ea5e9', '#8b5cf6', '#eab308', '#ec4899', '#14b8a6', '#6366f1', '#f43f5e']

const STEPS = [
  { icon: ScanLine, title: 'Scan the gym QR', text: 'Members point their normal phone camera at the code at your entrance.' },
  { icon: ListChecks, title: 'Confirm today’s workout', text: 'Their planned muscle groups appear; they confirm or change them.' },
  { icon: CircleCheck, title: 'Checked in', text: 'Your dashboard and Live Traffic update the moment they arrive.' },
]

const FEATURES = [
  { icon: QrCode, title: 'QR attendance', text: 'One QR code at your entrance. Members scan it with their phone camera, confirm today’s workout and are checked in.' },
  { icon: Activity, title: 'Live traffic & workout demand', text: 'See how many members are inside right now and which muscle groups they are training — per facility you define.' },
  { icon: Users, title: 'Members & memberships', text: 'Plans, start and expiry dates, renewals, dues and status in one place. Expired memberships cannot check in.' },
  { icon: CreditCard, title: 'Payments', text: 'Record cash at the desk, accept UPI transfers you verify yourself, or take online payments through Razorpay.' },
  { icon: UserCog, title: 'Trainers', text: 'Invite trainers, assign members and let them manage workout schedules and progress for their own members.' },
  { icon: Database, title: 'Bring your data', text: 'Import your existing members from CSV or Excel with column matching, validation and a full error report.' },
  { icon: BarChart3, title: 'Analytics', text: 'Attendance, revenue, membership trends and trainer activity, calculated from your own records.' },
  { icon: Bell, title: 'Notifications', text: 'In-app and e-mail alerts for approvals, payments to verify and memberships about to expire.' },
  { icon: Palette, title: 'White-label', text: 'Your gym’s name and colours across the member and trainer portals.' },
  { icon: Sparkles, title: 'GymAI', text: 'Personal insights for members, grounded in their real attendance — never invented.' },
]

const ROLES = [
  { title: 'Gym owners', text: 'Run members, trainers, attendance and payments from one dashboard.' },
  { title: 'Trainers', text: 'See only your assigned members, their schedules and their progress.' },
  { title: 'Members', text: 'Check in by QR, follow your workout schedule and track your membership and dues.' },
]

export default function LandingClient({ stats, publicGyms = [], pricing }) {
  const [open, setOpen] = useState(false)
  const [faq, setFaq] = useState(0)
  const [photoOk, setPhotoOk] = useState(false)
  const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`
  const FAQS = [
    { q: 'How does the free trial work?', a: 'Every new gym gets two months with all features. No card is needed to sign up. When the trial ends the account becomes read-only until you subscribe.' },
    { q: 'How is BGM priced?', a: `${inr(pricing.base)} per month plus ${inr(pricing.perMember)} per active paid member, and a one-time ${inr(pricing.registration)} registration fee with your first payment.` },
    { q: 'How does QR check-in work?', a: 'Your gym has one QR code that you print and display. It stays the same until you choose to regenerate it; the old code then stops working immediately.' },
    { q: 'How do members pay their gym?', a: 'You choose: record payments at the desk, enable direct UPI (you confirm each transfer after checking your account), or enable online payments through Razorpay, which are verified automatically.' },
    { q: 'Can I move from other gym software?', a: 'Yes. Export your members to CSV or Excel and use Bring Your Data. Nothing is saved until you review the preview and confirm.' },
    { q: 'Who can see my gym’s data?', a: 'Only you. Trainers see just the members assigned to them, and members see only their own profile, attendance and payments.' },
  ]
  const showStats = stats && stats.gyms >= 5

  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <header className="sticky top-0 z-40 bg-background/80 backdrop-blur-md border-b border-border pt-[env(safe-area-inset-top)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="h-9 w-9 rounded-lg flex items-center justify-center text-xs font-bold text-white ring-1 ring-inset ring-white/15" style={{ background: RED }}>BGM</span>
            <span className="font-display font-bold tracking-tight">BGM <span className="hidden sm:inline font-normal text-muted-foreground">· Best Gym Manager</span></span>
          </Link>
          <nav className="hidden md:flex items-center gap-1 text-sm text-muted-foreground">
            {[['#how', 'How it works'], ['#features', 'Features'], ['#pricing', 'Pricing'], ['#faq', 'FAQ']].map(([h, l]) => <a key={h} href={h} className="px-3 py-2 rounded-lg hover:text-foreground hover:bg-accent/60 transition-colors">{l}</a>)}
          </nav>
          <div className="hidden md:flex items-center gap-2">
            <Link href="/login" className="h-10 px-4 inline-flex items-center rounded-lg text-sm border border-border hover:bg-accent transition-colors">Sign in</Link>
            <Link href="/register" className="h-10 px-4 inline-flex items-center rounded-lg text-sm text-white font-medium hover:brightness-110 active:scale-[0.98] transition" style={{ background: RED }}>Start free trial</Link>
          </div>
          <button className="md:hidden p-2.5 -mr-2 rounded-lg" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        </div>
        {open && (
          <div className="md:hidden border-t border-border px-4 py-3 space-y-1 text-sm">
            {[['#how', 'How it works'], ['#features', 'Features'], ['#pricing', 'Pricing'], ['#faq', 'FAQ']].map(([h, l]) => <a key={h} href={h} onClick={() => setOpen(false)} className="block py-2.5">{l}</a>)}
            <div className="grid grid-cols-2 gap-2 pt-2"><Link href="/login" className="h-11 inline-flex items-center justify-center rounded-lg border border-border">Sign in</Link><Link href="/register" className="h-11 inline-flex items-center justify-center rounded-lg text-white font-medium" style={{ background: RED }}>Start free trial</Link></div>
          </div>
        )}
      </header>

      <main>
        <section className="relative overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-0">
            <div className="absolute left-1/2 top-[-12rem] h-[34rem] w-[60rem] -translate-x-1/2 rounded-full opacity-[0.16] blur-3xl" style={{ background: `radial-gradient(closest-side, ${RED}, transparent)` }} />
            <div className="absolute inset-0 [background-image:linear-gradient(to_right,hsl(var(--border))_1px,transparent_1px),linear-gradient(to_bottom,hsl(var(--border))_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)] opacity-60" />
          </div>
          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-12 sm:pt-20 pb-16 grid lg:grid-cols-[1.05fr_1fr] gap-12 lg:gap-14 items-center">
          <div className="text-center lg:text-left">
          <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE_OUT }} className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium text-primary"><span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />2 months free · no card needed</motion.p>
          <h1 className="font-display font-bold tracking-tight text-[2.6rem] sm:text-6xl xl:text-7xl mt-6 leading-[1.02]">Your gym runs.<br /><span className="text-brand-gradient">BGM handles the rest.</span></h1>
          <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE_OUT, delay: 0.1 }} className="mt-6 text-base sm:text-lg text-muted-foreground max-w-xl mx-auto lg:mx-0 leading-relaxed">Memberships, QR attendance, live gym traffic, trainers and payments — one system for owners, trainers and members.</motion.p>
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE_OUT, delay: 0.15 }} className="mt-9 flex flex-col sm:flex-row gap-3 justify-center lg:justify-start">
            <Link href="/register" className="group h-12 px-6 inline-flex items-center justify-center gap-2 rounded-xl text-white font-medium bg-brand-gradient glow-brand hover:brightness-110 active:scale-[0.98] transition">Start your 2-month free trial<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></Link>
            <a href="#how" className="h-12 px-6 inline-flex items-center justify-center rounded-xl border border-border bg-card/60 hover:bg-accent transition-colors">See how it works</a>
          </motion.div>
          <p className="mt-3 text-xs text-muted-foreground">Already a member? <Link href="/login" className="underline underline-offset-2 hover:text-foreground">Sign in</Link></p>
          </div>

          <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, ease: EASE_OUT, delay: 0.1 }} className="relative mx-auto w-full max-w-md lg:max-w-none" aria-label="Example of what BGM shows a gym owner">
            <div className="relative aspect-[4/5] sm:aspect-[5/5] rounded-[28px] overflow-hidden bg-gradient-to-br from-zinc-700 to-zinc-900 shadow-2xl shadow-black/25 ring-1 ring-black/5">
              <Image src="https://images.pexels.com/photos/1954524/pexels-photo-1954524.jpeg?auto=compress&cs=tinysrgb&w=1200" alt="" fill priority unoptimized sizes="(min-width: 1024px) 520px, 90vw" className={`object-cover transition-opacity duration-500 ${photoOk ? 'opacity-100' : 'opacity-0'}`} onLoad={() => setPhotoOk(true)} onError={() => setPhotoOk(false)} />
              <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
              <span className="absolute top-3 right-3 rounded-full bg-black/45 backdrop-blur px-2 py-0.5 text-[10px] uppercase tracking-wider text-white/90">Example</span>
            </div>
            <div className="float-a absolute -left-3 sm:-left-8 top-8 rounded-2xl bg-card text-card-foreground border border-border shadow-xl shadow-black/15 px-4 py-3">
              <div className="text-xs text-muted-foreground">In the gym now</div>
              <div className="flex items-baseline gap-2"><span className="font-display text-3xl font-bold tabular-nums">17</span><span className="inline-flex items-center gap-1 text-xs font-medium text-success"><span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" />live</span></div>
            </div>
            <div className="float-b absolute -right-2 sm:-right-6 bottom-20 rounded-2xl bg-card text-card-foreground border border-border shadow-xl shadow-black/15 px-4 py-3 w-64">
              <div className="text-xs text-muted-foreground">Training right now</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[['Chest 4', '#ef4444'], ['Legs 5', '#22c55e'], ['Shoulders 3', '#eab308']].map(([t, c]) => <span key={t} className="rounded-md px-2 py-0.5 text-xs font-semibold text-white" style={{ background: c }}>{t}</span>)}
              </div>
            </div>
            <div className="float-a absolute left-6 -bottom-5 rounded-2xl bg-card text-card-foreground border border-border shadow-xl shadow-black/15 px-4 py-3 flex items-center gap-3 [animation-delay:1.5s]">
              <span className="h-9 w-9 rounded-xl bg-success/15 text-success flex items-center justify-center"><CircleCheck className="h-5 w-5" /></span>
              <div><div className="text-sm font-semibold">Rahul checked in</div><div className="text-xs text-muted-foreground">Chest + Shoulders · just now</div></div>
            </div>
          </motion.div>
          </div>
          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 text-center pb-6">
          {showStats && (
            <dl className="mt-12 grid grid-cols-3 gap-4 max-w-xl mx-auto">
              {[['Gyms', stats.gyms], ['Members', stats.members], ['Check-ins', stats.checkins]].map(([l, v]) => <div key={l}><dd className="font-display text-2xl sm:text-3xl font-bold tabular-nums">{Number(v).toLocaleString('en-IN')}</dd><dt className="text-xs text-muted-foreground">{l}</dt></div>)}
            </dl>
          )}
          {publicGyms.length > 0 && <p className="mt-8 text-xs text-muted-foreground">Used by {publicGyms.slice(0, 6).join(' · ')}</p>}
          </div>
        </section>

        <motion.section {...reveal} className="max-w-6xl mx-auto px-4 sm:px-6 pb-16 grid sm:grid-cols-3 gap-4">
          {ROLES.map(r => <div key={r.title} className="rounded-xl border border-border bg-card p-5"><h3 className="font-display font-semibold">{r.title}</h3><p className="text-sm text-muted-foreground mt-1 leading-relaxed">{r.text}</p></div>)}
        </motion.section>

        <section id="how" className="max-w-6xl mx-auto px-4 sm:px-6 py-16 scroll-mt-20">
          <motion.div {...reveal} className="text-center">
            <p className="text-sm font-medium" style={{ color: RED }}>QR attendance</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight mt-2">Check-in in three taps</h2>
          </motion.div>
          <ol className="mt-10 grid md:grid-cols-3 gap-4">
            {STEPS.map((st, i) => (
              <motion.li key={st.title} {...reveal} transition={{ ...reveal.transition, delay: i * 0.06 }} className="relative rounded-xl border border-border bg-card p-5">
                <div className="flex items-center gap-3">
                  <span className="h-10 w-10 rounded-lg flex items-center justify-center ring-1 ring-inset" style={{ background: `${RED}14`, color: RED, '--tw-ring-color': `${RED}33` }}><st.icon className="h-5 w-5" aria-hidden="true" /></span>
                  <span className="text-xs font-medium text-muted-foreground tabular-nums">Step {i + 1}</span>
                </div>
                <h3 className="font-display font-semibold mt-4">{st.title}</h3>
                <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{st.text}</p>
              </motion.li>
            ))}
          </ol>
        </section>

        <section id="features" className="max-w-6xl mx-auto px-4 sm:px-6 py-16 scroll-mt-20">
          <motion.h2 {...reveal} className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-center">Everything your gym does, in one place</motion.h2>
          <motion.div {...reveal} className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {FEATURES.map((f, i) => {
              const c = TILE_COLOURS[i % TILE_COLOURS.length]
              return (
              <div key={f.title} className="group rounded-xl border border-border bg-card p-5 transition-[border-color,box-shadow,transform] duration-200 hover:border-ring/50 hover:shadow-lg hover:shadow-black/5 hover:-translate-y-1">
                <span className="h-10 w-10 rounded-xl flex items-center justify-center text-white shadow-md transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6" style={{ backgroundImage: `linear-gradient(140deg, ${c}, ${c}bb)`, boxShadow: `0 8px 18px -10px ${c}` }}><f.icon className="h-5 w-5" aria-hidden="true" /></span>
                <h3 className="font-display font-semibold mt-4">{f.title}</h3>
                <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{f.text}</p>
              </div>
              )
            })}
          </motion.div>
        </section>

        <section id="pricing" className="max-w-3xl mx-auto px-4 sm:px-6 py-16 scroll-mt-20">
          <motion.h2 {...reveal} className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-center">Simple pricing that grows with you</motion.h2>
          <motion.div {...reveal} className="mt-8 relative rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-xl shadow-black/5">
            <div aria-hidden="true" className="absolute inset-x-8 -top-px h-px" style={{ background: `linear-gradient(90deg, transparent, ${RED}, transparent)` }} />
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><span className="font-display text-4xl font-bold">{inr(pricing.base)}</span><span className="text-muted-foreground">per month</span><span className="text-muted-foreground">+ {inr(pricing.perMember)} per active paid member</span></div>
            <ul className="mt-6 space-y-2.5 text-sm text-foreground/80">
              {['2 months free — every feature included', 'No member limit: you pay for active paid members only', `One-time registration fee of ${inr(pricing.registration)} with your first payment`, 'Owner, trainer and member portals included', 'Cancel any time'].map(t => <li key={t} className="flex gap-2"><Check className="h-4 w-4 mt-0.5 shrink-0" style={{ color: RED }} />{t}</li>)}
            </ul>
            <Link href="/register" className="mt-7 h-12 w-full inline-flex items-center justify-center rounded-xl text-white font-medium hover:brightness-110 active:scale-[0.99] transition" style={{ background: RED }}>Start free trial</Link>
          </motion.div>
        </section>

        <section id="faq" className="max-w-3xl mx-auto px-4 sm:px-6 py-16 scroll-mt-20">
          <motion.h2 {...reveal} className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-center">Questions</motion.h2>
          <motion.div {...reveal} className="mt-8 divide-y divide-border rounded-xl border border-border bg-card">
            {FAQS.map((f, i) => {
              const isOpen = faq === i
              return (
                <div key={f.q}>
                  <button className="w-full text-left px-5 py-4 flex justify-between items-center gap-4 font-medium hover:bg-accent/40 transition-colors" aria-expanded={isOpen} aria-controls={`faq-${i}`} onClick={() => setFaq(isOpen ? -1 : i)}><span>{f.q}</span><ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" /></button>
                  <div id={`faq-${i}`} className={`grid transition-[grid-template-rows] duration-200 ease-out ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`} inert={isOpen ? undefined : ''}>
                    <p className="overflow-hidden px-5 text-sm text-muted-foreground leading-relaxed"><span className="block pb-4">{f.a}</span></p>
                  </div>
                </div>
              )
            })}
          </motion.div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 flex flex-col md:flex-row gap-6 justify-between text-sm pb-[max(2.5rem,env(safe-area-inset-bottom))]">
          <div><div className="font-display font-bold">BGM — Best Gym Manager</div><p className="text-muted-foreground mt-1">Your gym runs. BGM handles the rest.</p><p className="text-muted-foreground mt-3 text-xs">© {new Date().getFullYear()} BGM. All rights reserved.</p></div>
          <nav className="grid grid-cols-2 gap-x-10 gap-y-2 text-muted-foreground">
            <Link href="/login" className="hover:text-foreground">Sign in</Link><Link href="/register" className="hover:text-foreground">Register</Link>
            <Link href="/privacy" className="hover:text-foreground">Privacy</Link><Link href="/terms" className="hover:text-foreground">Terms</Link>
            <Link href="/refund" className="hover:text-foreground">Cancellation &amp; Refunds</Link><Link href="/shipping" className="hover:text-foreground">Shipping &amp; Delivery</Link>
            <Link href="/security" className="hover:text-foreground">Security</Link><Link href="/contact" className="hover:text-foreground">Contact us</Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
