import { getApiBlob } from './api-client'

function save(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Text that a spreadsheet would run as a formula gets a leading quote. */
function cell(value: string | number | null | undefined) {
  const text = value === null || value === undefined ? '' : String(value)
  const safe = /^[=+\-@\t\r]/.test(text) && typeof value !== 'number' ? "'" + text : text
  return /[",\n\r]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe
}

/** Builds a CSV in the browser from rows the person can already see. The byte-order mark makes Excel read UTF-8 correctly. */
export function downloadCsv(fileName: string, rows: (string | number | null | undefined)[][]) {
  save(new Blob(['\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }), fileName)
}

/** Downloads a file the API builds, such as the payroll CSV. */
export async function downloadApiFile(path: string, fileName: string) {
  save(await getApiBlob(path), fileName)
}
