import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, apiRequest, getApiBlob } from '../../services/api-client'
import { peopleKey, type Employee } from './api'
import { PeopleError } from './shared'

function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result.slice(reader.result.indexOf(',') + 1)) : reject(new Error('Unable to read image.'))
    reader.onerror = () => reject(new Error('Unable to read image.'))
    reader.readAsDataURL(file)
  })
}
export function EmployeePhoto({ employee, canEdit }: { employee: Employee; canEdit: boolean }) {
  const client = useQueryClient()
  const [url, setUrl] = useState<string | null>(null)
  const [failure, setFailure] = useState<unknown>(null)
  const [file, setFile] = useState<File | null>(null)
  const [validation, setValidation] = useState('')
  const [loading, setLoading] = useState(true)
  const path = `/api/v1/people/employees/${encodeURIComponent(employee.id)}/photo`
  useEffect(() => {
    const controller = new AbortController()
    let objectUrl: string | undefined
    void getApiBlob(path, controller.signal).then(blob => {
      if (controller.signal.aborted) return
      objectUrl = URL.createObjectURL(blob)
      setUrl(objectUrl)
    }).catch(error => {
      if (!controller.signal.aborted && !(error instanceof ApiError && error.status === 404)) setFailure(error)
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [path])
  const mutation = useMutation({ mutationFn: async (remove: boolean) => {
    if (remove) await apiRequest(`${path}/remove`, { method: 'POST', body: { version: employee.version }, renewSession: true })
    else {
      if (!file) throw new Error('Choose an image.')
      await apiRequest(path, { method: 'POST', body: { version: employee.version, contentType: 'image/png', imageBase64: await readImage(file) }, renewSession: true })
    }
  }, onSuccess: async () => { await client.invalidateQueries({ queryKey: peopleKey }) } })
  function upload(event: FormEvent) {
    event.preventDefault()
    if (!file || file.type !== 'image/png' || file.size > 256 * 1024 || file.size === 0) { setValidation('Choose a PNG image up to 256 KB.'); return }
    setValidation('')
    mutation.mutate(false)
  }
  return <section className="auth-panel mt-6" aria-labelledby="photo-title"><h2 id="photo-title" className="text-xl font-semibold">Employee photo</h2>{loading && <p className="mt-3" role="status">Loading photo…</p>}{url && <img className="mt-4 h-32 w-32 rounded-xl object-cover" width={128} height={128} src={url} alt={`${employee.firstName} ${employee.lastName}`} />}{!loading && !url && !failure && <p className="mt-3 text-sm text-stone-600">No photo uploaded.</p>}{failure ? <PeopleError error={failure} /> : null}{canEdit && <form className="mt-5 space-y-3" onSubmit={upload}><label className="field-label" htmlFor="employee-photo">Upload PNG (up to 256 KB, maximum 2048 × 2048 pixels)</label><p className="text-sm text-stone-600">Use a static, 8-bit, non-interlaced PNG. Export as RGB or RGBA if your image is rejected.</p><input className="photo-file-input" id="employee-photo" type="file" accept="image/png" onChange={event => setFile(event.target.files?.[0] ?? null)} />{validation && <p className="field-error" role="alert">{validation}</p>}{mutation.isError && <PeopleError error={mutation.error} />}<div className="flex flex-wrap gap-3"><button className="primary-button" type="submit" disabled={mutation.isPending}>Upload photo</button>{url && <button className="secondary-button" type="button" disabled={mutation.isPending} onClick={() => mutation.mutate(true)}>Remove photo</button>}</div></form>}</section>
}
