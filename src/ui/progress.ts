export const STORAGE_KEY = 'game-maps:botw:done'

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/
const BLOCKED =
  'This browser is blocking storage, so progress will be lost when you close the page. Export it to keep it.'
const UNREADABLE = 'Saved progress could not be read, so it starts empty.'
const UNSAVED = 'Progress could not be saved in this browser. Export it to keep it.'
const NOT_PROGRESS = 'That file is not a Breath of the Wild progress export.'
const BAD_IDS = 'That file contains entries that are not place ids.'

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export function loadProgress(): { done: Set<string>; problem: string | null } {
  let raw: string | null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {
    return { done: new Set(), problem: BLOCKED }
  }
  if (raw === null) return { done: new Set(), problem: null }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { done: new Set(), problem: UNREADABLE }
  }
  if (!Array.isArray(parsed)) return { done: new Set(), problem: UNREADABLE }
  const ids = parsed.filter((id): id is string => typeof id === 'string' && ID.test(id))
  return { done: new Set(ids), problem: null }
}

export function saveProgress(done: ReadonlySet<string>): string | null {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...done]))
    return null
  } catch {
    return UNSAVED
  }
}

export function exportProgress(done: ReadonlySet<string>): string {
  return JSON.stringify({ game: 'botw', done: [...done].sort() }, null, 2)
}

export function importProgress(text: string): string[] {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('That file is not valid JSON.')
  }
  const done = isRecord(data) && data.game === 'botw' ? data.done : undefined
  if (!Array.isArray(done)) throw new Error(NOT_PROGRESS)
  const entries: unknown[] = done
  if (!entries.every((id): id is string => typeof id === 'string' && ID.test(id))) {
    throw new Error(BAD_IDS)
  }
  return entries
}
