import type { Category } from './types'

// Shared by the 3D view and the UI so a category looks the same in both.
export const BACKGROUND = '#0f1720'

export const CATEGORY_STYLE: Record<Category, { label: string; color: string }> = {
  settlement: { label: 'Settlements', color: '#f2b134' },
  stable: { label: 'Stables', color: '#c98a5b' },
  shrine: { label: 'Shrines', color: '#4cc9f0' },
  tower: { label: 'Towers', color: '#ff6b6b' },
  korok: { label: 'Korok seeds', color: '#7bd389' },
  fountain: { label: 'Fountains', color: '#f49ac2' },
  dungeon: { label: 'Dungeons', color: '#a78bfa' },
  landmark: { label: 'Landmarks', color: '#e8e6df' },
}
