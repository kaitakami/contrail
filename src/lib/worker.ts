import { readTable, parseFlightCsv } from './parseCsv.ts'
import { parseEml, parseLetter } from './parseEmail.ts'
import { parseText } from './parseText.ts'
import { readFiles } from './readFiles.ts'

export type Job =
  | { id: number; kind: 'files'; files: File[] }
  | { id: number; kind: 'mail'; source: Uint8Array }
  | { id: number; kind: 'letter'; source: Uint8Array }
  | { id: number; kind: 'text'; text: string; year?: number }

function readPasted(text: string, year?: number) {
  const table = readTable(text)
  return table ? parseFlightCsv(table, 'Pasted text') : parseText(text, { origin: 'Pasted text', year })
}

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  const { id } = data
  try {
    const result =
      data.kind === 'files' ? await readFiles(data.files, (progress) => self.postMessage({ id, progress }))
      : data.kind === 'mail' ? await parseEml(data.source)
      : data.kind === 'letter' ? await parseLetter(data.source)
      : readPasted(data.text, data.year)
    self.postMessage({ id, result })
  } catch (e) {
    self.postMessage({ id, error: e instanceof Error ? e.message : 'Something went wrong reading that.' })
  }
}
