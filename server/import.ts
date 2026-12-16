import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { tick, type Entry, type Snapshot } from '../src/model.ts'
import { parseCalendar } from './ical.ts'
import { Problem } from './store.ts'

if (!isMainThread && parentPort) {
  const { text, account, context } = workerData
  tick(context.zone)
  try {
    parentPort.postMessage({ entries: parseCalendar(text, account, context) })
  } catch (e) {
    parentPort.postMessage({
      error: e instanceof Problem ? e.message : 'Could not import this calendar.',
    })
  }
}

// A malformed recurrence should never block the booking listener.
export function readImport(text: string, account: string, s: Snapshot) {
  return new Promise<Entry[]>((resolve, reject) => {
    const worker = new Worker(new URL('./import.ts', import.meta.url), {
      workerData: { text, account, context: { accounts: s.accounts, zone: s.zone } },
      resourceLimits: { maxOldGenerationSizeMb: 128 },
    })
    const timer = setTimeout(() => {
      reject(new Problem('Import took too long. Try a smaller file.'))
      void worker.terminate()
    }, 10000)
    worker.once('message', ({ error, entries }) =>
      error ? reject(new Problem(error)) : resolve(entries),
    )
    worker.once('error', () => reject(new Problem('Could not read this file.')))
    worker.once('exit', () => {
      clearTimeout(timer)
      reject(new Problem('Could not complete the import.'))
    })
  })
}
