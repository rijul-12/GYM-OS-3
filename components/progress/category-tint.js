// Colour tile per exercise category (theme-aware).
const CAT_TINT = {
  chest: 'bg-rose-500/10 text-rose-600 dark:text-rose-400', back: 'bg-sky-500/10 text-sky-600 dark:text-sky-400', shoulders: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
  biceps: 'bg-orange-500/10 text-orange-600 dark:text-orange-400', triceps: 'bg-amber-500/15 text-amber-700 dark:text-amber-400', legs: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  core: 'bg-teal-500/10 text-teal-600 dark:text-teal-400', forearms: 'bg-stone-500/15 text-stone-700 dark:text-stone-300', cardio: 'bg-pink-500/10 text-pink-600 dark:text-pink-400',
}
export const catTint = (c) => CAT_TINT[c] || 'bg-muted text-muted-foreground'
