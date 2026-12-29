import { Building2, Dumbbell, ShieldCheck, UserRound } from 'lucide-react'

const ICONS = { owner: Building2, trainer: Dumbbell, member: UserRound, super_admin: ShieldCheck }

/** Line icon for a role, used on the sign-in and sign-up role pickers. */
export function RoleIcon({ role, className = 'h-5 w-5' }) {
    const Icon = ICONS[role] || UserRound
    return <Icon className={className} aria-hidden="true" />
}
