import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { PageHeader } from '../../components/shared/WorkspaceUI'
import { useCurrentUser } from '../auth/api'
import { NoAccess, PeopleError } from '../people/shared'
import { calendarKey, getCalendarMetadata } from './api'
import { AssignmentPanel, ShiftsPanel } from './ShiftForms'
import { HolidayPanel, PeriodPanel, SpecialDayPanel } from './CalendarRules'

export function SchedulingPage() {
  const { data: user } = useCurrentUser()
  const manage = !!user?.permissions.includes('scheduling.manage')
  const holidays = !!user?.permissions.includes('holiday.manage') || manage
  const [tab, setTab] = useState('shifts')
  const metadata = useQuery({ queryKey: [...calendarKey, 'metadata'], queryFn: ({ signal }) => getCalendarMetadata(signal), enabled: manage || holidays })
  if (!manage && !holidays) return <NoAccess />
  const tabs = [...(manage ? [['shifts', 'Work shifts'], ['assignments', 'Employee assignments']] : []), ...(holidays ? [['holidays', 'Holidays']] : []), ...(manage ? [['special', 'Special working days'], ['periods', 'Leave periods']] : [])]
  const current = tabs.some(([key]) => key === tab) ? tab : tabs[0]![0]
  return <>
    <PageHeader eyebrow="Organization calendar" title="Shifts & holidays" description="Configure when people work, keep holiday rules clear and preserve effective-dated history." />
    <nav className="flex flex-wrap gap-2" aria-label="Scheduling sections">{tabs.map(([key, label]) => <button className={current === key ? 'primary-button' : 'secondary-button'} type="button" key={key} aria-pressed={current === key} onClick={() => setTab(key!)}>{label}</button>)}</nav>
    {metadata.isPending && <p className="mt-6" role="status">Loading Bikram Sambat calendar…</p>}
    {metadata.isError && <div className="mt-5"><PeopleError error={metadata.error} /><button className="secondary-button mt-3" type="button" onClick={() => { void metadata.refetch() }}>Retry calendar</button></div>}
    {metadata.data && <><p className="info-note mt-6">Dates use Bikram Sambat ({metadata.data.minBs} to {metadata.data.maxBs}). Organization timezone: {metadata.data.timeZoneId}. No weekend is assumed; choose workdays explicitly.</p>
      {current === 'shifts' && <ShiftsPanel timeZoneId={metadata.data.timeZoneId} />}
      {current === 'assignments' && <AssignmentPanel />}
      {current === 'holidays' && <HolidayPanel />}
      {current === 'special' && <SpecialDayPanel />}
      {current === 'periods' && <PeriodPanel />}
    </>}
  </>
}
