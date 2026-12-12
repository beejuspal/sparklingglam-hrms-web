import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useCurrentUser } from '../auth/api'
import { PeopleError } from '../people/shared'
import { calendarKey, convertDate, getCalendar, getCalendarMetadata, schedulingKey } from './api'

const addDays = (date: string, days: number) => new Date(Date.parse(date + 'T00:00:00Z') + days * 86_400_000).toISOString().slice(0, 10)

/**
 * The current Bikram Sambat month with weekly offs and holidays in red. An employee's own work calendar decides them;
 * without one (no employee profile or no shift) Saturday, Nepal's usual weekly off, is marked.
 */
export function DashboardCalendar() {
  const { data: user } = useCurrentUser()
  const metadata = useQuery({ queryKey: [...calendarKey, 'metadata'], queryFn: ({ signal }) => getCalendarMetadata(signal) })
  const month = metadata.data?.todayBs.slice(0, 7) ?? ''
  const first = useQuery({ queryKey: [...calendarKey, 'bs-month', month], queryFn: ({ signal }) => convertDate('bs', month + '-01', signal), enabled: !!month, staleTime: 3_600_000 })
  const from = first.data?.ad ?? ''
  const to = first.data ? addDays(first.data.ad, first.data.daysInBsMonth - 1) : ''
  const work = useQuery({ queryKey: [...schedulingKey, 'calendar', 'own', { from, to }], queryFn: ({ signal }) => getCalendar(null, from, to, signal), enabled: !!from && !!user?.employeeId && user.permissions.includes('attendance.read.own') })
  const name = metadata.data?.months.find(item => item.value === Number(month.slice(5)))?.name ?? month.slice(5)
  const days = first.data ? Array.from({ length: first.data.daysInBsMonth }, (_, index) => {
    const date = addDays(from, index)
    return { number: index + 1, date, work: work.data?.days.find(day => day.date === date) }
  }) : []
  const holidays = days.filter(day => day.work?.kind === 'Holiday')
  const offset = from ? new Date(from + 'T00:00:00Z').getUTCDay() : 0
  return <section className="auth-panel" aria-labelledby="dashboard-calendar-title">
    <p className="eyebrow">Nepali calendar</p>
    <h2 id="dashboard-calendar-title" className="text-xl font-semibold">{month ? `${name} ${month.slice(0, 4)} BS` : 'Loading calendar…'}</h2>
    {from && <p className="mt-1 text-xs text-stone-500">{from} to {to} AD</p>}
    {(metadata.isError || first.isError) && <PeopleError error={metadata.error ?? first.error} />}
    <div className="mt-4 grid grid-cols-7 gap-1 text-center text-sm">
      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => <span className="text-xs font-semibold text-stone-500" key={day}>{day}</span>)}
      {days.map((day, index) => {
        const today = day.date === metadata.data?.todayAd
        const known = day.work && day.work.kind !== 'Unconfigured'
        const weeklyOff = known ? day.work?.kind === 'WeeklyOff' : (offset + index) % 7 === 6
        const off = weeklyOff || day.work?.kind === 'Holiday'
        const label = [`${month}-${String(day.number).padStart(2, '0')}`, today ? 'today' : '', weeklyOff ? 'weekly day off' : '', ...(day.work?.holidayNames ?? [])].filter(Boolean).join(', ')
        return <span key={day.date} role="img" aria-label={label} title={label} aria-current={today ? 'date' : undefined} style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}
          className={'rounded-md py-2 ' + (off ? 'bg-red-100 font-semibold text-red-700' + (today ? ' ring-2 ring-emerald-700' : '') : today ? 'bg-emerald-700 font-semibold text-white' : '')}>{day.number}</span>
      })}
    </div>
    {holidays.length > 0 && <ul className="mt-3 space-y-1 text-xs text-red-700">{holidays.map(day => <li key={day.date}>{day.number} {name}: {day.work?.holidayNames.join(', ') || 'Holiday'}</li>)}</ul>}
    {user?.permissions.includes('attendance.read.own') && <Link className="mt-4 inline-block text-sm font-medium underline" to="/app/calendar">Open work calendar</Link>}
  </section>
}
