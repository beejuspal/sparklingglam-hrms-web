import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ApiError } from '../../services/api-client'
import { Field } from '../people/shared'
import { calendarKey, convertDate, getCalendarMetadata } from './api'

/** Holds only a server-validated Gregorian value; editing clears the previous value. */
export function BsDateField({ label, id, value, onChange, error, required = false, picker = false, action }: { label: string; id: string; value: string; onChange: (ad: string) => void; error?: string; required?: boolean; picker?: boolean; action?: ReactNode }) {
  const [clicked, setClicked] = useState(false)
  const [hovered, setHovered] = useState(false)
  const open = picker && (clicked || hovered)
  const close = () => { setClicked(false); setHovered(false) }
  const [draft, setDraft] = useState<{ bs: string; ad: string | null } | null>(null)
  const [failure, setFailure] = useState('')
  const [pending, setPending] = useState(false)
  const revision = useRef(0)
  const controller = useRef<AbortController | null>(null)
  const editing = draft !== null && (draft.ad === null ? value === '' : value === draft.ad)
  const display = useQuery({ queryKey: [...calendarKey, 'ad', value], queryFn: ({ signal }) => convertDate('ad', value, signal), enabled: !!value && !editing, staleTime: 3_600_000 })
  useEffect(() => {
    if (value && draft && value !== draft.ad) { revision.current++; controller.current?.abort() }
  }, [value, draft])
  useEffect(() => () => { revision.current++; controller.current?.abort() }, [])
  async function edit(next: string) {
    const current = ++revision.current
    controller.current?.abort()
    setDraft({ bs: next, ad: null }); setFailure(''); setPending(false); onChange('')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) return
    const request = new AbortController(); controller.current = request; setPending(true)
    try {
      const converted = await convertDate('bs', next, request.signal)
      if (revision.current === current) { setDraft({ bs: next, ad: converted.ad }); onChange(converted.ad) }
    } catch (failure) {
      if (revision.current === current && !request.signal.aborted) setFailure(failure instanceof ApiError ? failure.message : 'This Bikram Sambat date could not be verified. Try again.')
    } finally { if (revision.current === current) setPending(false) }
  }
  const message = (editing ? failure : '') || error || (display.isError ? 'The Bikram Sambat date could not be loaded.' : '')
  return <Field label={label} htmlFor={id} error={message}>
    {/* The calendar floats over the page: it opens on hover or click and closes on leaving, Escape or picking a day. */}
    {/* An action, such as a save button, sits level with the textbox rather than with the hint under it. */}
    <div className={action ? 'flex flex-wrap items-center gap-3' : undefined}>
    <div className={action ? 'relative w-56' : 'relative'} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setClicked(false) }} onKeyDown={event => { if (event.key === 'Escape') close() }}>
      <input id={id} className="text-input" type="text" inputMode="numeric" autoComplete="off" placeholder="2083-08-12" maxLength={10} required={required} value={editing ? draft.bs : display.data?.bs ?? ''} onChange={event => { void edit(event.target.value) }} onBlur={() => { if (editing && draft.bs && !/^\d{4}-\d{2}-\d{2}$/.test(draft.bs)) setFailure('Use a Bikram Sambat date in YYYY-MM-DD format.') }} onClick={() => setClicked(true)} onKeyDown={event => { if (picker && (event.key === 'ArrowDown' || event.key === 'Enter') && !open) { event.preventDefault(); setClicked(true) } }} aria-invalid={!!message} aria-describedby={id + (message ? '-error' : '-hint')} />
      {/* Keeping the mouse-down default off leaves the textbox focused while days and months are clicked. */}
      {open && <div className="absolute left-0 top-full z-20 w-full min-w-64 pt-1" onMouseDown={event => event.preventDefault()}>
        <BsMonthPicker label={label} selected={editing ? draft.bs : display.data?.bs ?? ''} onPick={bs => { close(); void edit(bs) }} />
      </div>}
    </div>
    {action}
    </div>
    <p id={id + '-hint'} className="mt-2 text-xs text-stone-500" role={(editing && pending) || display.isFetching ? 'status' : undefined}>{editing && pending ? 'Checking Bikram Sambat date…' : display.isFetching ? 'Loading Bikram Sambat date…' : value ? 'Gregorian equivalent: ' + value : 'Bikram Sambat · YYYY-MM-DD'}</p>
  </Field>
}

function BsMonthPicker({ label, selected, onPick }: { label: string; selected: string; onPick: (bs: string) => void }) {
  const metadata = useQuery({ queryKey: [...calendarKey, 'metadata'], queryFn: ({ signal }) => getCalendarMetadata(signal) })
  const [chosen, setChosen] = useState<string | null>(null)
  const month = chosen ?? (/^\d{4}-\d{2}-\d{2}$/.test(selected) ? selected : metadata.data?.todayBs ?? '').slice(0, 7)
  const first = useQuery({ queryKey: [...calendarKey, 'bs-month', month], queryFn: ({ signal }) => convertDate('bs', month + '-01', signal), enabled: !!month, staleTime: 3_600_000 })
  const [year, number] = month.split('-').map(Number)
  function shift(by: number) {
    const index = year! * 12 + number! - 1 + by
    setChosen(`${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`)
  }
  const name = metadata.data?.months.find(item => item.value === number)?.name ?? month.slice(5)
  const offset = first.data ? new Date(first.data.ad + 'T00:00:00Z').getUTCDay() : 0
  return <div role="group" aria-label={label + ' calendar'} className="rounded-xl border border-stone-200 bg-white p-3 shadow-lg">
    <div className="flex items-center justify-between gap-2"><button type="button" className="secondary-button" aria-label="Previous month" disabled={!month} onClick={() => shift(-1)}>‹</button><p className="text-sm font-semibold" aria-live="polite">{month ? name + ' ' + year + ' BS' : 'Loading calendar…'}</p><button type="button" className="secondary-button" aria-label="Next month" disabled={!month} onClick={() => shift(1)}>›</button></div>
    {(first.isError || metadata.isError) && <p className="field-error mt-2" role="alert">This month could not be loaded.</p>}
    <div className="mt-2 grid grid-cols-7 gap-1 text-center text-xs">{['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => <span className="font-semibold text-stone-500" key={day}>{day}</span>)}
      {first.data && Array.from({ length: first.data.daysInBsMonth }, (_, index) => {
        const value = month + '-' + String(index + 1).padStart(2, '0')
        return <button type="button" key={value} style={index === 0 ? { gridColumnStart: offset + 1 } : undefined} className={'min-h-9 rounded-md ' + (value === selected ? 'bg-emerald-700 font-semibold text-white' : 'hover:bg-stone-100')} aria-label={value} aria-pressed={value === selected} onClick={() => onPick(value)}>{index + 1}</button>
      })}
    </div>
  </div>
}

export function BsDate({ value }: { value: string }) {
  const date = useQuery({ queryKey: [...calendarKey, 'ad', value], queryFn: ({ signal }) => convertDate('ad', value, signal), staleTime: 3_600_000 })
  return <span>{date.data ? date.data.bs + ' BS' : date.isError ? 'Date unavailable' : 'Loading date…'}</span>
}
