import AttendanceLogsClient from './attendance-logs-client'
import { DashShell } from '@/components/dash-shell'
import { PrivacyHidden } from '@/components/privacy-hidden'
import { getPrivacy, hides } from '@/lib/server/privacy'
import { getAttendanceLogs } from '@/actions/db/attendance'
import { requireRole } from '@/lib/server/session'

export const metadata = { title: 'Attendance' }

export default async function AttendanceLogsPage() {
  const session = await requireRole('owner')
  if (hides(await getPrivacy(session), 'operations')) return <DashShell title="Attendance"><PrivacyHidden /></DashShell>
  const logs = await getAttendanceLogs(500)
  return <AttendanceLogsClient initialLogs={logs} />
}
