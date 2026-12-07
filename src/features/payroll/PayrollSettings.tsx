import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Field, PeopleError } from '../people/shared'
import { fiscalYearLabel, getSettings, payrollKey, saveSettings, type PayrollSettings, type Slab } from './api'

/** SSF rates and income tax slabs per BS fiscal year. Slabs are left empty until HR enters them; then TDS is 0. */
export function PayrollSettingsSection({ initialFiscalYear }: { initialFiscalYear: number }) {
  const [fiscalYear, setFiscalYear] = useState(initialFiscalYear)
  const settings = useQuery({ queryKey: [...payrollKey, 'settings', fiscalYear], queryFn: ({ signal }) => getSettings(fiscalYear, signal) })
  return <section className="auth-panel mt-8" aria-labelledby="payroll-settings-title">
    <h2 id="payroll-settings-title" className="text-xl font-semibold">Payroll settings</h2>
    <div className="mt-4 flex flex-wrap items-center gap-3"><button className="secondary-button" type="button" onClick={() => setFiscalYear(value => value - 1)}>Previous year</button><strong>FY {fiscalYearLabel(fiscalYear)}</strong><button className="secondary-button" type="button" onClick={() => setFiscalYear(value => value + 1)}>Next year</button></div>
    {settings.isLoading && <p role="status">Loading settings…</p>}{settings.isError && <PeopleError error={settings.error} />}
    {settings.data && <SettingsForm key={JSON.stringify(settings.data)} value={settings.data} />}
  </section>
}

type SlabText = { upperLimit: string; ratePercent: string }
const toText = (slabs: Slab[]): SlabText[] => slabs.map(slab => ({ upperLimit: slab.upperLimit === null ? '' : String(slab.upperLimit), ratePercent: String(Math.round(slab.rate * 10000) / 100) }))
const percent = (value: string) => { const number = Number(value); return value.trim() !== '' && Number.isFinite(number) && number >= 0 && number <= 100 ? number / 100 : null }

function SettingsForm({ value }: { value: PayrollSettings }) {
  const client = useQueryClient()
  const [employee, setEmployee] = useState(String(value.ssfEmployeeRate * 100))
  const [employer, setEmployer] = useState(String(value.ssfEmployerRate * 100))
  const [exempt, setExempt] = useState(value.ssfExemptsFirstSlab)
  const [cap, setCap] = useState(value.retirementDeductionCap === null ? '' : String(value.retirementDeductionCap))
  const [single, setSingle] = useState(toText(value.singleSlabs))
  const [married, setMarried] = useState(toText(value.marriedSlabs))
  const [error, setError] = useState('')
  const save = useMutation({ retry: false, mutationFn: (body: Parameters<typeof saveSettings>[1]) => saveSettings(value.fiscalYear, body), onSuccess: () => client.invalidateQueries({ queryKey: payrollKey }) })
  function parseSlabs(rows: SlabText[]): Slab[] | null {
    const slabs = rows.map((row, index) => ({ upperLimit: row.upperLimit.trim() === '' && index === rows.length - 1 ? null : Number(row.upperLimit), rate: percent(row.ratePercent) }))
    if (slabs.some(slab => slab.rate === null || (slab.upperLimit !== null && !(slab.upperLimit > 0)))) return null
    return slabs.map(slab => ({ upperLimit: slab.upperLimit, rate: slab.rate ?? 0 }))
  }
  function submit() {
    const ssfEmployee = percent(employee); const ssfEmployer = percent(employer)
    const singleSlabs = parseSlabs(single); const marriedSlabs = parseSlabs(married)
    const capValue = cap.trim() === '' ? null : Number(cap)
    if (ssfEmployee === null || ssfEmployer === null || !singleSlabs || !marriedSlabs || (capValue !== null && !(capValue >= 0))) { setError('Use rates from 0 to 100%, positive slab limits (only the last band may be empty) and a non-negative cap.'); return }
    setError('')
    save.mutate({ ssfEmployeeRate: ssfEmployee, ssfEmployerRate: ssfEmployer, ssfExemptsFirstSlab: exempt, retirementDeductionCap: capValue, singleSlabs, marriedSlabs })
  }
  return <form className="mt-5 space-y-5" onSubmit={event => { event.preventDefault(); submit() }}>
    {value.settingsFromFiscalYear === null ? <p className="info-note">No SSF rates are saved for this or an earlier year. Payroll cannot run until you save them.</p>
      : value.settingsFromFiscalYear !== value.fiscalYear && <p className="info-note">Using rates saved for FY {fiscalYearLabel(value.settingsFromFiscalYear)}. Saving here records them for FY {value.fiscalYearLabel}.</p>}
    <div className="grid gap-5 sm:grid-cols-3">
      <Field label="SSF employee contribution (% of basic)" htmlFor="ssf-employee"><input id="ssf-employee" className="text-input" inputMode="decimal" value={employee} onChange={event => setEmployee(event.target.value)} /></Field>
      <Field label="SSF employer contribution (% of basic)" htmlFor="ssf-employer"><input id="ssf-employer" className="text-input" inputMode="decimal" value={employer} onChange={event => setEmployer(event.target.value)} /></Field>
      <Field label="Yearly retirement deduction cap (NPR, optional)" htmlFor="retirement-cap"><input id="retirement-cap" className="text-input" inputMode="decimal" value={cap} onChange={event => setCap(event.target.value)} /></Field>
    </div>
    <label className="flex items-center gap-2"><input type="checkbox" checked={exempt} onChange={event => setExempt(event.target.checked)} />SSF members pay no tax on the first slab</label>
    <SlabTable title="Tax slabs · single" rows={single} onChange={setSingle} />
    <SlabTable title="Tax slabs · married" rows={married} onChange={setMarried} />
    {error && <p className="field-error" role="alert">{error}</p>}{save.isError && <PeopleError error={save.error} />}{save.isSuccess && <p role="status" className="text-sm text-teal-800">Settings saved.</p>}
    <button className="primary-button" type="submit" disabled={save.isPending}>{save.isPending ? 'Saving settings…' : 'Save settings for FY ' + value.fiscalYearLabel}</button>
  </form>
}

function SlabTable({ title, rows, onChange }: { title: string; rows: SlabText[]; onChange: (rows: SlabText[]) => void }) {
  const id = title.replace(/\W+/g, '-').toLowerCase()
  const update = (index: number, next: Partial<SlabText>) => onChange(rows.map((row, at) => at === index ? { ...row, ...next } : row))
  return <section aria-label={title}><h3 className="font-semibold">{title}</h3>
    {rows.length === 0 && <p className="mt-1 text-sm text-stone-600">No slabs. TDS is 0 until slabs are added.</p>}
    {rows.map((row, index) => <div className="mt-3 flex flex-wrap items-end gap-3" key={index}>
      <Field label={`Band ${index + 1}: yearly income up to (NPR, empty = no limit)`} htmlFor={`${id}-${index}-limit`}><input id={`${id}-${index}-limit`} className="text-input w-48" inputMode="decimal" value={row.upperLimit} onChange={event => update(index, { upperLimit: event.target.value })} /></Field>
      <Field label={`Band ${index + 1}: rate (%)`} htmlFor={`${id}-${index}-rate`}><input id={`${id}-${index}-rate`} className="text-input w-28" inputMode="decimal" value={row.ratePercent} onChange={event => update(index, { ratePercent: event.target.value })} /></Field>
      <button className="secondary-button" type="button" onClick={() => onChange(rows.filter((_, at) => at !== index))}>Remove</button>
    </div>)}
    <button className="secondary-button mt-3" type="button" disabled={rows.length >= 20} onClick={() => onChange([...rows, { upperLimit: '', ratePercent: '' }])}>Add band</button>
  </section>
}
