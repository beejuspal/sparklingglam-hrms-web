import { describe, expect, it, vi } from 'vitest'
import { downloadCsv } from './download'

describe('downloadCsv', () => {
  it('quotes commas and quotes, defuses formulas and keeps numbers', async () => {
    let blob: Blob | undefined
    vi.stubGlobal('URL', { createObjectURL: (value: Blob) => { blob = value; return 'blob:x' }, revokeObjectURL: () => undefined })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    downloadCsv('a.csv', [['Name', 'Net'], ['=SUM(A1)', -5], ['Rai, Nisha "N"', 12.5]])
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await blob!.arrayBuffer())
    expect(text).toBe('\uFEFFName,Net\r\n\'=SUM(A1),-5\r\n"Rai, Nisha ""N""",12.5\r\n')
  })
})
