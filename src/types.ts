// Frozen interfaces shared by the data, world and explorer streams.

export const CATEGORIES = [
  'settlement',
  'stable',
  'shrine',
  'tower',
  'korok',
  'fountain',
  'dungeon',
  'landmark',
] as const

export type Category = (typeof CATEGORIES)[number]

export interface Place {
  /** Stable kebab-case slug: it appears in shared URLs and saved progress. */
  id: string
  name: string
  category: Category
  /** Game units east of the map origin. */
  x: number
  /** Game units north of the map origin. */
  y: number
  /** Raw game height in game units; 0 is not sea level. */
  elevation: number
  /** URL the facts came from, or "sample" for made-up placeholder data. */
  source: string
}

/** The 3D view. The UI owns all state and pushes it in; the view only reports clicks. */
export interface World {
  setVisible(ids: ReadonlySet<string>): void
  setDone(ids: ReadonlySet<string>): void
  /** Highlights a place and flies to it; null clears the highlight. */
  select(id: string | null): void
  dispose(): void
}

export type CreateWorld = (
  container: HTMLElement,
  places: readonly Place[],
  onSelect: (id: string | null) => void,
) => World
