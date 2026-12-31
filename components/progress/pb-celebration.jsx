'use client'
import { motion } from 'framer-motion'
import { Trophy } from 'lucide-react'
import { Modal } from '@/components/ui-kit'
import { Button } from '@/components/ui/button'
import { RECORD_LABEL, describeRecord, describeImprovement, formatWeight, formatDuration, formatDistance } from '@/lib/domain/progress/format'

function previousText(a, units) {
  if (['max_weight', 'e1rm', 'max_added', 'least_assist'].includes(a.kind)) return formatWeight(a.previous, units.weight)
  if (a.kind === 'max_duration') return formatDuration(a.previous)
  if (a.kind === 'max_distance') return formatDistance(a.previous, units.distance)
  return `${a.previous} reps`
}

/** Shown after a save that beat earlier saved records. */
export function PbCelebration({ open, achievements = [], units, onClose }) {
  return (
    <Modal open={open} onClose={onClose} title={achievements.length === 1 ? 'New personal best!' : `${achievements.length} new personal bests!`}
      footer={<Button className="w-full sm:w-auto" onClick={onClose} data-testid="pb-done">Done</Button>}>
      <div className="text-center pb-2">
        <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 320, damping: 18 }}
          className="mx-auto h-14 w-14 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-lg shadow-orange-500/25">
          <Trophy className="h-7 w-7" aria-hidden="true" />
        </motion.div>
        <p className="text-sm text-muted-foreground mt-3">You beat your saved records. Nice work.</p>
      </div>
      <ul className="space-y-2 mt-2" data-testid="pb-list">
        {achievements.map((a, i) => (
          <motion.li key={a.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 + i * 0.06 }} className="rounded-xl border border-border bg-card p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0"><div className="text-sm font-semibold truncate">{a.exerciseName}</div><div className="text-xs text-muted-foreground">{RECORD_LABEL[a.kind]}{a.kind === 'e1rm' ? ' (estimate, not a tested max)' : ''}</div></div>
              <span className="text-sm font-semibold text-success tabular-nums shrink-0">{describeImprovement(a.kind, a, units)}</span>
            </div>
            <div className="mt-2 text-[13px] flex items-center gap-2 flex-wrap">
              <span className="text-muted-foreground line-through decoration-muted-foreground/50">{previousText(a, units)}</span>
              <span aria-hidden="true">→</span>
              <span className="font-medium">{describeRecord(a.kind, a, units)}</span>
            </div>
          </motion.li>
        ))}
      </ul>
    </Modal>
  )
}
