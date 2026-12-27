import type { Category, Place } from '../types'

// Phones type curly apostrophes, so both forms must match.
function fold(s: string): string {
  return s.normalize('NFD').replace(/[\p{M}'’]/gu, '').toLowerCase()
}

export function searchPlaces(
  places: readonly Place[],
  hidden: readonly Category[],
  query: string,
): Place[] {
  const q = fold(query.trim())
  return places
    .filter((p) => !hidden.includes(p.category) && fold(p.name).includes(q))
    .sort((a, b) => {
      const prefixA = fold(a.name).startsWith(q) ? 0 : 1
      const prefixB = fold(b.name).startsWith(q) ? 0 : 1
      return prefixA - prefixB || a.name.localeCompare(b.name)
    })
}
