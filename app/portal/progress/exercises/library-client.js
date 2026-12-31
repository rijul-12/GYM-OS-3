'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Search, Plus, ChevronRight } from 'lucide-react'
import { inputClass, Empty } from '@/components/ui-kit'
import { Button } from '@/components/ui/button'
import { ProgressFrame } from '@/components/progress/progress-frame'
import { CustomExerciseForm } from '@/components/progress/custom-exercise-form'
import { TYPE_LABEL } from '@/lib/domain/progress/format'
import { catTint } from '@/components/progress/category-tint'


export default function LibraryClient({ data }) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState(null)
  const [creating, setCreating] = useState(false)
  if (data?.error) return <ProgressFrame title="Exercises & tips" error={data.error} />
  const query = q.trim().toLowerCase()
  const list = data.exercises.filter(e => (!cat || (cat === 'mine' ? e.custom : e.category === cat)) && (!query || e.name.toLowerCase().includes(query) || (e.primary || []).some(m => m.toLowerCase().includes(query))))
  const catLabel = Object.fromEntries(data.categories.map(c => [c.id, c.label]))
  const hasMine = data.exercises.some(e => e.custom)

  return (
    <ProgressFrame title="Exercises & tips" actions={<Button size="sm" className="h-9" onClick={() => setCreating(true)} data-testid="create-custom-open"><Plus className="h-4 w-4 mr-1" />Custom exercise</Button>}>
      <div className="relative mb-3 max-w-xl">
        <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input className={`${inputClass} pl-9`} placeholder="Search exercises or muscles (e.g. lats, glutes)" value={q} onChange={e => setQ(e.target.value)} aria-label="Search exercises" data-testid="library-search" />
      </div>
      <div className="-mx-4 sm:mx-0 mb-4 overflow-x-auto no-scrollbar"><div className="flex gap-1.5 px-4 sm:px-0 min-w-max" role="group" aria-label="Filter by category">
        {[{ id: null, label: 'All' }, ...data.categories, ...(hasMine ? [{ id: 'mine', label: 'My exercises' }] : [])].map(c => (
          <button key={String(c.id)} type="button" aria-pressed={cat === c.id} onClick={() => setCat(c.id)} className={`h-9 px-3.5 rounded-full text-[13px] font-medium border transition-colors ${cat === c.id ? 'bg-foreground text-background border-foreground' : 'border-border text-muted-foreground hover:text-foreground'}`}>{c.label}</button>
        ))}
      </div></div>
      {list.length === 0 ? <Empty title="No exercises match" hint="Try another word, or create your own exercise." /> : (
        <ul className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2.5 stagger" data-testid="library-list">
          {list.map(e => (
            <li key={e.id}>
              <Link href={`/portal/progress/exercises/${encodeURIComponent(e.id)}`} className="lift flex items-center gap-3 rounded-xl border border-border bg-card p-3.5 hover:border-ring/40">
                <span className={`h-10 w-10 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${catTint(e.category)}`} aria-hidden="true">{catLabel[e.category]?.slice(0, 2)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold truncate">{e.name}</span>
                  <span className="block text-xs text-muted-foreground truncate">{e.custom ? 'Your exercise · ' : ''}{(e.primary || []).join(', ') || catLabel[e.category]} · {TYPE_LABEL[e.type]}</span>
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <CustomExerciseForm open={creating} onClose={() => setCreating(false)} categories={data.categories} equipment={data.equipment}
        onCreated={(ex) => { setCreating(false); router.push(`/portal/progress/exercises/${encodeURIComponent(ex.id)}`) }} />
    </ProgressFrame>
  )
}
