import { expect, test } from 'vitest'
import { CATEGORIES } from '../src/types'
import places from './botw/places.json'

test('places are well formed', () => {
  expect(new Set(places.map((p) => p.id)).size).toBe(places.length)
  for (const p of places) {
    expect(p.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    expect(p.name).not.toBe('')
    expect(CATEGORIES).toContain(p.category)
    expect([p.x, p.y, p.elevation].every(Number.isFinite)).toBe(true)
    expect(p.source).toMatch(/^https:\/\//)
    // The playable map; heights include one place below 0 (see botw/SOURCES.md).
    expect(Math.abs(p.x)).toBeLessThanOrEqual(6000)
    expect(Math.abs(p.y)).toBeLessThanOrEqual(5000)
    expect(p.elevation).toBeGreaterThanOrEqual(-150)
    expect(p.elevation).toBeLessThanOrEqual(1200)
  }
})

test('every category has its expected number of places', () => {
  const counts = Object.fromEntries(
    CATEGORIES.map((c) => [c, places.filter((p) => p.category === c).length]),
  )
  expect(counts).toEqual({
    settlement: 10,
    stable: 15,
    shrine: 136,
    tower: 15,
    korok: 0,
    fountain: 4,
    dungeon: 1,
    landmark: 118,
  })
})
