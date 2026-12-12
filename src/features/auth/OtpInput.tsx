import { forwardRef, useImperativeHandle, useRef, type ClipboardEvent, type KeyboardEvent } from 'react'

export const otpLength = 6
export type OtpInputHandle = { focus: () => void }

/** Digits only; whitespace, dashes and other separators from a pasted or autofilled code are dropped. */
const digitsOf = (text: string) => text.replace(/\D/g, '')
/** A key typed into a filled box whose digit was not selected arrives as two characters; keep only the new one. */
function typedInto(text: string, previous: string | undefined) {
  if (text.length === 2 && previous !== undefined) return text[0] === previous ? text.slice(1) : text.slice(0, 1)
  return text
}

type Props = { value: string; onChange: (value: string) => void; onComplete: (value: string) => void; disabled?: boolean; invalid?: boolean; shake?: boolean; describedBy?: string }

/**
 * Six boxes for a one-time code. The value is always a contiguous run of digits, so a box only fills after the ones before it.
 * Typing advances, Backspace clears and moves back, arrows move, and a pasted or autofilled code fills every box.
 */
export const OtpInput = forwardRef<OtpInputHandle, Props>(function OtpInput({ value, onChange, onComplete, disabled, invalid, shake, describedBy }, ref) {
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const focusBox = (index: number) => { const box = boxes.current[Math.max(0, Math.min(otpLength - 1, index))]; box?.focus(); box?.select() }
  useImperativeHandle(ref, () => ({ focus: () => focusBox(Math.min(value.length, otpLength - 1)) }), [value.length])

  function update(next: string, focusAt: number) {
    const code = next.slice(0, otpLength)
    onChange(code)
    focusBox(Math.min(focusAt, code.length, otpLength - 1))
    if (code.length === otpLength) onComplete(code)
  }
  function insert(index: number, text: string) {
    const digits = digitsOf(text)
    if (!digits) return
    const start = Math.min(index, value.length)
    // One digit replaces the box it is typed into; several (paste or autofill) fill from there on.
    if (digits.length === 1) update(value.slice(0, start) + digits + value.slice(start + 1), start + 1)
    else update(value.slice(0, start) + digits, otpLength)
  }
  function keyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace') {
      event.preventDefault()
      if (index < value.length) { onChange(value.slice(0, index) + value.slice(index + 1)); focusBox(index) }
      else if (value.length > 0) { onChange(value.slice(0, -1)); focusBox(value.length - 1) }
    } else if (event.key === 'Delete') { event.preventDefault(); if (index < value.length) onChange(value.slice(0, index) + value.slice(index + 1)) }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); focusBox(index - 1) }
    else if (event.key === 'ArrowRight') { event.preventDefault(); focusBox(Math.min(index + 1, value.length)) }
    else if (event.key === 'Home') { event.preventDefault(); focusBox(0) }
    else if (event.key === 'End') { event.preventDefault(); focusBox(value.length) }
  }
  function paste(index: number, event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault()
    insert(index, event.clipboardData.getData('text'))
  }
  return <div className="otp-group" role="group" aria-label="Six-digit code" aria-describedby={describedBy} data-invalid={invalid} data-shake={shake}>
    {Array.from({ length: otpLength }, (_, index) => <input key={index} ref={element => { boxes.current[index] = element }} className="otp-box" data-filled={index < value.length}
      type="text" inputMode="numeric" pattern="[0-9]*" autoComplete={index === 0 ? 'one-time-code' : 'off'} autoFocus={index === 0}
      aria-label={`Digit ${index + 1} of ${otpLength}`} aria-invalid={invalid || undefined} disabled={disabled}
      value={value[index] ?? ''} onFocus={event => event.currentTarget.select()}
      onChange={event => insert(index, typedInto(event.currentTarget.value, value[index]))}
      onKeyDown={event => keyDown(index, event)} onPaste={event => paste(index, event)} />)}
  </div>
})
