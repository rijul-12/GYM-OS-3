'use client'
import { Check } from 'lucide-react'
import { TEMPLATES } from '@/lib/domain/website/schema'

// Miniature drawings of each template's layout, so owners see the difference before choosing.
function Thumb({ t }) {
  const dark = t.theme === 'dark'
  const bg = dark ? '#0d0d10' : t.id === 'wellness' ? '#faf7f2' : '#ffffff'
  const fg = dark ? 'rgba(255,255,255,.85)' : 'rgba(0,0,0,.8)'
  const soft = dark ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.08)'
  const P = t.primary, A = t.accent
  const shapes = {
    premium: <><rect x="0" y="0" width="160" height="62" fill="#2a2a30" /><rect x="0" y="0" width="160" height="62" fill={`url(#g-${t.id})`} /><rect x="10" y="30" width="70" height="7" rx="1" fill="#fff" /><rect x="10" y="40" width="50" height="4" rx="1" fill="rgba(255,255,255,.6)" /><rect x="10" y="49" width="26" height="7" rx="3.5" fill={P} />{[0, 1, 2].map(i => <rect key={i} x={10 + i * 48} y="72" width="44" height="26" rx="4" fill={soft} />)}</>,
    club: <><rect x="10" y="12" width="20" height="5" rx="2.5" fill={P} opacity=".25" /><rect x="10" y="22" width="66" height="7" rx="1" fill={fg} /><rect x="10" y="32" width="54" height="4" rx="1" fill={soft} /><rect x="10" y="42" width="26" height="8" rx="3" fill={P} /><rect x="88" y="10" width="62" height="54" rx="10" fill={P} opacity=".35" />{[0, 1, 2].map(i => <rect key={i} x={10 + i * 48} y="72" width="44" height="28" rx="5" fill={soft} stroke={i === 1 ? P : 'none'} />)}</>,
    strength: <><polygon points="0,0 160,0 160,56 0,66" fill="#262626" /><rect x="10" y="26" width="96" height="12" fill="#fff" /><rect x="10" y="42" width="58" height="5" fill={P} />{[0, 1, 2].map(i => <g key={i}><rect x={10 + i * 48} y="74" width="10" height="10" fill={P} /><rect x={24 + i * 48} y="76" width="30" height="4" fill={soft} /></g>)}<rect x="10" y="92" width="140" height="1" fill={soft} /></>,
    wellness: <><rect x="50" y="10" width="60" height="6" rx="1" fill={fg} /><rect x="60" y="20" width="40" height="3" rx="1" fill={soft} /><path d="M30 100 V58 a50 30 0 0 1 100 0 V100 Z" fill={P} opacity=".28" /><rect x="66" y="28" width="28" height="7" rx="3.5" fill={P} /></>,
    studio: <><rect x="8" y="8" width="86" height="58" rx="8" fill={P} /><rect x="16" y="26" width="56" height="7" rx="1" fill="#fff" /><rect x="16" y="38" width="40" height="4" rx="1" fill="rgba(255,255,255,.7)" /><rect x="100" y="8" width="52" height="32" rx="8" fill={soft} /><rect x="100" y="44" width="52" height="22" rx="8" fill={A} />{[0, 1, 2].map(i => <rect key={i} x={8 + i * 49} y="72" width="45" height="26" rx="8" fill={i === 0 ? A : soft} opacity={i === 0 ? .5 : 1} />)}</>,
  }
  return (
    <svg viewBox="0 0 160 104" className="w-full h-auto block" aria-hidden="true">
      <defs><linearGradient id={`g-${t.id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity=".1" /><stop offset="1" stopColor="#000" stopOpacity=".7" /></linearGradient></defs>
      <rect width="160" height="104" fill={bg} />{shapes[t.id]}
    </svg>
  )
}

export function TemplatePicker({ value, onChange, compact = false }) {
  return (
    <div role="radiogroup" aria-label="Website template" className={`grid gap-3 ${compact ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'}`}>
      {TEMPLATES.map(t => {
        const on = value === t.id
        return (
          <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(t.id)} data-testid={`template-${t.id}`}
            className={`text-left rounded-xl border overflow-hidden transition-all ${on ? 'border-primary ring-2 ring-primary/30' : 'border-border hover:border-ring/60'}`}>
            <div className="relative border-b border-border"><Thumb t={t} />{on && <span className="absolute top-2 right-2 h-6 w-6 rounded-full bg-primary text-primary-foreground grid place-items-center"><Check className="h-3.5 w-3.5" /></span>}</div>
            <div className="p-3"><div className="font-medium text-sm">{t.name}</div>{!compact && <div className="text-xs text-muted-foreground mt-0.5">{t.blurb}</div>}</div>
          </button>
        )
      })}
    </div>
  )
}
