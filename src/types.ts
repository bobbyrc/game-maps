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

export const LABEL_KINDS = ['peak', 'water', 'forest', 'plain', 'ruins', 'crossing', 'other'] as const

export type LabelKind = (typeof LABEL_KINDS)[number]

/** A name on the map with no height, no pin and nothing to check off. */
export interface Label {
  /** Unique across places and labels: it appears in shared URLs. */
  id: string
  name: string
  /** Same axes as Place. */
  x: number
  y: number
  /** Guessed from words in the name, so it only steers how the invented land is drawn. */
  kind: LabelKind
}

/** The 3D view. The UI owns all state and pushes it in; the view only reports clicks. */
export interface World {
  /** Ids of places and labels; a selected one is shown regardless. */
  setVisible(ids: ReadonlySet<string>): void
  setDone(ids: ReadonlySet<string>): void
  /** Highlights a place or label and flies to it; null clears the highlight. */
  select(id: string | null): void
  dispose(): void
}

export type CreateWorld = (
  container: HTMLElement,
  places: readonly Place[],
  labels: readonly Label[],
  onSelect: (id: string | null) => void,
) => World
