import { EyeOff } from 'lucide-react'

/** Shown in place of a confidential screen or card while Privacy Mode is on. */
export function PrivacyHidden({ title = 'Hidden in Presentation Mode', text = 'This information is private to the gym owner. Exit Presentation Mode to see it.', compact = false }) {
  return (
    <div data-testid="privacy-hidden" className={`rounded-xl border border-dashed border-border bg-muted/30 text-center ${compact ? 'p-4' : 'p-10'}`}>
      <EyeOff className={`mx-auto text-muted-foreground ${compact ? 'h-5 w-5' : 'h-8 w-8'}`} aria-hidden="true" />
      <div className={`font-medium mt-2 ${compact ? 'text-sm' : ''}`}>{title}</div>
      {!compact && <p className="text-sm text-muted-foreground mt-1 max-w-sm mx-auto">{text}</p>}
    </div>
  )
}
