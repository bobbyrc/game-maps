// Builds data/botw/places.json from downloaded copies of objmap's marker files. Never fetches.
// Usage: node scripts/import-botw.ts <directory>   (files and rules: data/botw/SOURCES.md)
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Category, Place } from '../src/types'

const SOURCE = 'https://objmap.zeldamods.org/game_files/map_summary/MainField/static.json'

interface Marker {
  Icon?: string
  MessageID?: string
  SaveFlag?: string
  Translate: { X: number; Y: number; Z: number }
}
type Names = Record<string, string>

// Their shop heights are all exactly 200, a placeholder, so the marker height is kept.
const KEEP_MARKER_HEIGHT = new Set(['Gerudo', 'Oasis'])

const round = (n: number) => Math.round(n * 100) / 100 + 0 // + 0 turns -0 into 0
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

function markers(file: unknown, group: string): Marker[] {
  const list = (file as { markers?: Record<string, unknown> } | null)?.markers?.[group]
  if (!Array.isArray(list) || list.length === 0) throw new Error(`static.json: no ${group} markers`)
  for (const m of list) {
    const t = m?.Translate
    if (![t?.X, t?.Y, t?.Z].every(Number.isFinite)) {
      throw new Error(`static.json: bad position in ${group}: ${JSON.stringify(m)}`)
    }
  }
  return list
}

export function convert(file: unknown, locationNames: Names, shrineNames: Names): Place[] {
  const places: Place[] = []
  const add = (m: Marker, category: Category, names = locationNames, height = m.Translate.Y) => {
    const name = names[m.MessageID ?? '']
    if (typeof name !== 'string' || name === '') throw new Error(`no name for ${m.MessageID}`)
    const { X, Z } = m.Translate
    const base = slug(name)
    let id = base
    for (let n = 2; places.some((p) => p.id === id); n++) id = `${base}-${n}`
    places.push({ id, name, category, x: round(X), y: round(-Z), elevation: round(height), source: SOURCE })
  }

  const inns = markers(file, 'Shop').filter((m) => m.Icon === 'ShopYadoya')
  const settlement = (m: Marker) => {
    if (KEEP_MARKER_HEIGHT.has(m.MessageID ?? '')) return add(m, 'settlement')
    // Tarrey Town's inn has its own flag, "<village flag>ShopYadoya".
    const inn = inns.find((i) => i.SaveFlag === m.SaveFlag || i.SaveFlag === `${m.SaveFlag}ShopYadoya`)
    if (!inn) throw new Error(`no inn for ${m.MessageID}`)
    add(m, 'settlement', locationNames, inn.Translate.Y)
  }

  for (const m of markers(file, 'Tower')) add(m, 'tower')
  for (const m of markers(file, 'Place')) {
    if (m.Icon === 'Village' || m.MessageID === 'Oasis') settlement(m)
    else if (m.Icon === 'Hatago') add(m, 'stable')
    else if (m.Icon === 'Castle') add(m, 'dungeon')
    else if (m.Icon === 'CheckPoint') add(m, 'landmark')
    else throw new Error(`unknown place icon ${m.Icon}`)
  }
  for (const m of markers(file, 'Dungeon')) add(m, 'shrine', shrineNames)
  for (const m of markers(file, 'Labo')) add(m, 'landmark')

  const labels = markers(file, 'Location')
    .filter((m) => m.Translate.Y !== 0 && !m.MessageID?.startsWith('HyruleCastle_'))
    .sort((a, b) => a.Translate.Y - b.Translate.Y)
  const seen = new Set<string>()
  for (const m of labels) {
    if (!m.SaveFlag) throw new Error(`no save flag for ${m.MessageID}`)
    if (seen.has(m.SaveFlag)) continue // a second label for the same place: the lowest one won
    seen.add(m.SaveFlag)
    add(m, m.MessageID === 'WeaponCureSpring' ? 'fountain' : 'landmark')
  }
  return places
}

if (import.meta.main) {
  const dir = process.argv[2]
  if (!dir) throw new Error('usage: node scripts/import-botw.ts <directory>')
  const read = (name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8'))
  const places = convert(read('static.json'), read('LocationMarker.json'), read('Dungeon.json'))
  const out = new URL('../data/botw/places.json', import.meta.url)
  writeFileSync(out, `[\n${places.map((p) => `  ${JSON.stringify(p)}`).join(',\n')}\n]\n`)
  console.log(`wrote ${places.length} places`)
}
