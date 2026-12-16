import type { Patch, Snapshot } from '../../shared/calendar/index.ts'
export type Save = (label: string, detail: string, change: Patch) => Promise<boolean>
export type Common = { s: Snapshot; close: () => void; save: Save }
