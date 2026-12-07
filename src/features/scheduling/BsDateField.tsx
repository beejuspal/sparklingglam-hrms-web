import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../services/api-client'
import { Field } from '../people/shared'
import { calendarKey, convertDate } from './api'

/** Holds only a server-validated Gregorian value; editing clears the previous value. */
export function BsDateField({ label, id, value, onChange, error, required = false }: { label: string; id: string; value: string; onChange: (ad: string) => void; error?: string; required?: boolean }) {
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
    <input id={id} className="text-input" type="text" inputMode="numeric" autoComplete="off" placeholder="2083-08-12" maxLength={10} required={required} value={editing ? draft.bs : display.data?.bs ?? ''} onChange={event => { void edit(event.target.value) }} onBlur={() => { if (editing && draft.bs && !/^\d{4}-\d{2}-\d{2}$/.test(draft.bs)) setFailure('Use a Bikram Sambat date in YYYY-MM-DD format.') }} aria-invalid={!!message} aria-describedby={id + (message ? '-error' : '-hint')} />
    <p id={id + '-hint'} className="mt-2 text-xs text-stone-500" role={(editing && pending) || display.isFetching ? 'status' : undefined}>{editing && pending ? 'Checking Bikram Sambat date…' : display.isFetching ? 'Loading Bikram Sambat date…' : value ? 'Gregorian equivalent: ' + value : 'Bikram Sambat · YYYY-MM-DD'}</p>
  </Field>
}

export function BsDate({ value }: { value: string }) {
  const date = useQuery({ queryKey: [...calendarKey, 'ad', value], queryFn: ({ signal }) => convertDate('ad', value, signal), staleTime: 3_600_000 })
  return <span>{date.data ? date.data.bs + ' BS' : date.isError ? 'Date unavailable' : 'Loading date…'}</span>
}
