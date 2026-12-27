import type { Category, LabelKind } from './types'

// Shared by the 3D view and the UI so a category looks the same in both.

/** Open sea: the map dissolves into it, and the page behind the map has the same colour. */
export const BACKGROUND = '#6fa9bd'

// Each colour is at least 3:1 on the paper panels. Pins also differ in shape, never in colour alone.
export const CATEGORY_STYLE: Record<Category, { label: string; color: string }> = {
  settlement: { label: 'Settlements', color: '#c22f2a' },
  stable: { label: 'Stables', color: '#7b4a1e' },
  shrine: { label: 'Shrines', color: '#1c5fc4' },
  tower: { label: 'Towers', color: '#c65d00' },
  korok: { label: 'Korok seeds', color: '#2e7d32' },
  fountain: { label: 'Fountains', color: '#c92f8a' },
  dungeon: { label: 'Dungeons', color: '#55249b' },
  landmark: { label: 'Landmarks', color: '#47525e' },
}

export const KIND_LABEL: Record<LabelKind, string> = {
  peak: 'Mountain',
  water: 'Water',
  forest: 'Woodland',
  plain: 'Open land',
  ruins: 'Settlement or ruins',
  crossing: 'Crossing or pass',
  other: 'Area',
}
