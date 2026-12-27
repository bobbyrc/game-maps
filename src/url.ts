import { CATEGORIES, type Category } from './types'

export interface ViewState {
  place: string | null
  hidden: Category[]
  query: string
}

/** Format: ?place=<id>&hide=<category>,<category>&q=<text>. Unknown categories are dropped. */
export function parseView(search: string): ViewState {
  const params = new URLSearchParams(search)
  const hide = params.get('hide')?.split(',') ?? []
  return {
    place: params.get('place') || null,
    hidden: CATEGORIES.filter((c) => hide.includes(c)),
    query: params.get('q') ?? '',
  }
}

export function formatView({ place, hidden, query }: ViewState): string {
  const params = new URLSearchParams()
  if (place) params.set('place', place)
  if (hidden.length) params.set('hide', hidden.join(','))
  if (query) params.set('q', query)
  return params.size ? `?${params}` : ''
}
