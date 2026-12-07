import { useMutation } from '@tanstack/react-query'
import { LogOut, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { createCorrection } from '../attendance-corrections/api'
import { Field, PeopleError } from '../people/shared'

export type EarlyCheckoutRequest = { id: string; status: string; requestedOutUtc: string | null; reason: string }

export function EarlyCheckoutDialog({ workingDate, sessionId, existing, canRequest, onDismiss, onSubmitted }: {
  workingDate: string; sessionId: string; existing?: EarlyCheckoutRequest | null; canRequest: boolean; onDismiss: () => void; onSubmitted: (id: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const reasonField = useRef<HTMLTextAreaElement>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const waiting = existing?.status === 'Pending' || existing?.status === 'MoreInformationRequired'
  const dismiss = () => { dialog.current?.close(); onDismiss() }
  const submit = useMutation({
    retry: false,
    mutationFn: () => createCorrection({ workingDate, sessionId, type: 'EarlyCheckOut', reason: reason.trim(), requestedInUtc: null, requestedOutUtc: null }),
    onSuccess: value => { dialog.current?.close(); onSubmitted(value.id) },
  })
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    reasonField.current?.focus()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} className="early-checkout-dialog" aria-labelledby="early-checkout-title" aria-describedby="early-checkout-description" onCancel={event => { event.preventDefault(); if (!submit.isPending) dismiss() }}>
    <div className="flex items-start justify-between gap-4"><span className="feature-icon"><LogOut size={23} aria-hidden="true" /></span><button className="icon-button" type="button" aria-label="Close early checkout request" disabled={submit.isPending} onClick={dismiss}><X size={19} aria-hidden="true" /></button></div>
    <p className="eyebrow mt-5">Attendance approval</p><h2 id="early-checkout-title" className="text-2xl font-semibold tracking-tight">Request early checkout</h2>
    <p id="early-checkout-description" className="mt-3 text-sm leading-relaxed text-stone-600">Leaving before office end time requires approval. If approved, checkout will be recorded at the time you submit this request, and your attendance for the day will be complete.</p>
    {waiting ? <div className="mt-6"><p className="info-note">{existing.status === 'Pending' ? 'Your early-checkout request is awaiting approval.' : 'Your approver has requested more information. Open the request to revise your reason.'}</p><p className="mt-4 whitespace-pre-wrap break-words text-sm text-stone-600">{existing.reason}</p><div className="form-actions"><Link className="primary-button" to={'/app/attendance-corrections/' + existing.id} onClick={dismiss}>View request</Link><button className="secondary-button" type="button" onClick={dismiss}>Close</button></div></div>
      : !canRequest ? <p className="info-note mt-6">Your account cannot submit attendance requests. Contact your HR administrator.</p>
        : <form className="mt-6" noValidate onSubmit={event => { event.preventDefault(); if (!reason.trim()) { setError('Please explain why you need to leave early.'); reasonField.current?.focus(); return } setError(''); submit.mutate() }}>
          <Field label="Reason for early checkout" htmlFor="early-checkout-reason" error={error}><textarea ref={reasonField} id="early-checkout-reason" className="text-input" rows={4} maxLength={2000} aria-invalid={!!error} aria-describedby={error ? 'early-checkout-reason-error' : undefined} placeholder="Explain why you need to leave early…" value={reason} onChange={event => { setReason(event.target.value); if (event.target.value.trim()) setError('') }} /></Field>
          <p className="mt-4 text-xs leading-relaxed text-stone-500">Your assigned approver will review this request. HR can reassign it when needed. Until approval, your attendance stays open.</p>
          {submit.isError && <><PeopleError error={submit.error} /><p className="mt-2 text-xs text-stone-500">If the response was lost, check your requests before submitting again.</p></>}
          <div className="form-actions"><button className="primary-button" type="submit" disabled={submit.isPending}>{submit.isPending ? 'Submitting…' : 'Send approval request'}</button><button className="secondary-button" type="button" disabled={submit.isPending} onClick={dismiss}>Cancel</button></div>
        </form>}
  </dialog>
}
