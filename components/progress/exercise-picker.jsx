'use client'
import { useMemo, useState } from 'react'
import { Search, Plus, Check } from 'lucide-react'
import { Modal, inputClass } from '@/components/ui-kit'
import { categoriesForGroup } from '@/lib/domain/progress/library'
import { TYPE_LABEL } from '@/lib/domain/progress/format'

/** Searchable exercise list. Today's planned muscle groups and recent exercises come first. */
export function ExercisePicker({ open, onClose, exercises, categories, recent = [], planned = [], chosen = [], onPick, onCreate }) {
  const [q, setQ] = useState('')
  const plannedCats = useMemo(() => new Set(planned.flatMap(categoriesForGroup)), [planned])
  const [cat, setCat] = useState(null)
  const byId = useMemo(() => new Map(exercises.map(e => [e.id, e])), [exercises])
  const query = q.trim().toLowerCase()
  const list = exercises.filter(e => (!cat || e.category === cat) && (!query || e.name.toLowerCase().includes(query) || (e.primary || []).some(m => m.toLowerCase().includes(query))))
  const recentList = !query && !cat ? recent.map(id => byId.get(id)).filter(Boolean).slice(0, 6) : []
  const plannedList = !query && !cat && plannedCats.size ? exercises.filter(e => plannedCats.has(e.category) && !recent.includes(e.id)) : []
  const rest = !query && !cat ? list.filter(e => !recent.includes(e.id) && !plannedCats.has(e.category)) : list

  const Row = ({ e }) => {
    const on = chosen.includes(e.id)
    return (
      <li><button type="button" onClick={() => onPick(e)} className="w-full flex items-center gap-3 px-2 py-2.5 rounded-lg text-left hover:bg-accent transition-colors" data-testid="pick-exercise">
        <span className="min-w-0 flex-1"><span className="block text-sm font-medium truncate">{e.name}{e.custom && <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">(yours)</span>}</span>
          <span className="block text-xs text-muted-foreground truncate">{categories.find(c => c.id === e.category)?.label} · {TYPE_LABEL[e.type]}</span></span>
        {on ? <Check className="h-4 w-4 text-success shrink-0" aria-label="Already added" /> : <Plus className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />}
      </button></li>
    )
  }
  const Group = ({ title, items }) => items.length ? (<div className="mb-3"><div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</div><ul>{items.map(e => <Row key={e.id} e={e} />)}</ul></div>) : null

  return (
    <Modal open={open} onClose={onClose} title="Add exercise">
      <div className="relative mb-3">
        <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input autoFocus className={`${inputClass} pl-9`} placeholder="Search exercises or muscles" value={q} onChange={e => setQ(e.target.value)} aria-label="Search exercises" data-testid="exercise-search" />
      </div>
      <div className="-mx-1 mb-3 overflow-x-auto no-scrollbar"><div className="flex gap-1.5 px-1 min-w-max">
        <button type="button" onClick={() => setCat(null)} className={`h-8 px-3 rounded-full text-xs font-medium border ${!cat ? 'bg-foreground text-background border-foreground' : 'border-border text-muted-foreground'}`}>All</button>
        {categories.map(c => <button key={c.id} type="button" onClick={() => setCat(cat === c.id ? null : c.id)} className={`h-8 px-3 rounded-full text-xs font-medium border ${cat === c.id ? 'bg-foreground text-background border-foreground' : 'border-border text-muted-foreground'}`}>{c.label}</button>)}
      </div></div>
      <Group title="Recent" items={recentList} />
      <Group title={`Today's plan: ${planned.join(' + ')}`} items={plannedList} />
      <Group title={query || cat ? `${rest.length} match${rest.length === 1 ? '' : 'es'}` : 'All exercises'} items={rest} />
      {rest.length === 0 && !recentList.length && !plannedList.length && <p className="text-sm text-muted-foreground px-2 py-4">No exercise matches “{q}”.</p>}
      {onCreate && <button type="button" onClick={onCreate} className="mt-2 w-full h-11 rounded-lg border border-dashed border-border text-sm font-medium text-muted-foreground hover:text-foreground hover:border-ring/50" data-testid="create-custom-open"><Plus className="h-4 w-4 inline mr-1" />Create your own exercise</button>}
    </Modal>
  )
}
