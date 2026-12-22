import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BsDateField } from '../scheduling/BsDateField'
import { PeopleError } from '../people/shared'
import { getGoLive, payrollKey, saveGoLive } from './api'
import { useState } from 'react'

/** The day the organization started using the system. Earlier days are ignored in attendance summaries and payroll. */
export function GoLiveSection() {
  const client = useQueryClient()
  const current = useQuery({ queryKey: [...payrollKey, 'go-live'], queryFn: ({ signal }) => getGoLive(signal) })
  const [draft, setDraft] = useState<string | null>(null)
  const save = useMutation({ retry: false, mutationFn: (date: string | null) => saveGoLive(date), onSuccess: async data => { client.setQueryData([...payrollKey, 'go-live'], data); setDraft(null) } })
  const value = draft ?? current.data?.date ?? ''
  return <section className="auth-panel mt-8" aria-labelledby="go-live-title">
    <h2 id="go-live-title" className="text-xl font-semibold">Go-live date</h2>
    <p className="mt-1 text-sm text-stone-600">Days before this date are not counted as absent or unpaid. Set it once, before the first payroll run. For the earlier days of that month, use Adjust paid days on a draft run.</p>
    {current.isLoading && <p role="status">Loading…</p>}{current.isError && <PeopleError error={current.error} />}
    {current.data && <form className="mt-4" onSubmit={event => { event.preventDefault(); save.mutate(value || null) }}>
      <BsDateField label="Started using the system on" id="go-live-date" value={value} onChange={setDraft} picker
        action={<button className="primary-button" type="submit" disabled={save.isPending || draft === null}>{save.isPending ? 'Saving…' : 'Save go-live date'}</button>} />
    </form>}
    {save.isError && <PeopleError error={save.error} />}
  </section>
}
