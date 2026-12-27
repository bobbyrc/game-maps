import type { Category, Label, Place } from '../types'

// Phones type curly apostrophes, so both forms must match.
function fold(s: string): string {
  return s.normalize('NFD').replace(/[\p{M}'’]/gu, '').toLowerCase()
}

function rank<T extends { name: string }>(items: readonly T[], query: string): T[] {
  const q = fold(query.trim())
  return items
    .filter((p) => fold(p.name).includes(q))
    .sort((a, b) => {
      const prefixA = fold(a.name).startsWith(q) ? 0 : 1
      const prefixB = fold(b.name).startsWith(q) ? 0 : 1
      return prefixA - prefixB || a.name.localeCompare(b.name)
    })
}

export function searchPlaces(
  places: readonly Place[],
  hidden: readonly Category[],
  query: string,
): Place[] {
  return rank(places.filter((p) => !hidden.includes(p.category)), query)
}

// A blank query lists nothing: labels only appear once the user searches.
export function searchLabels(labels: readonly Label[], query: string): Label[] {
  return query.trim() ? rank(labels, query) : []
}
