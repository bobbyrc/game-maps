import { expect, test } from 'vitest'
import { CATEGORIES, LABEL_KINDS } from '../src/types'
import labels from './botw/labels.json'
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

test('labels are well formed and do not clash with places', () => {
  expect(labels.length).toBe(491)
  const ids = [...places, ...labels].map((p) => p.id)
  expect(new Set(ids).size).toBe(ids.length)
  for (const l of labels) {
    expect(Object.keys(l)).toEqual(['id', 'name', 'x', 'y', 'kind'])
    expect(l.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    expect(l.name).not.toBe('')
    expect(l.name).toBe(l.name.trim())
    expect(LABEL_KINDS).toContain(l.kind)
    expect(Math.abs(l.x)).toBeLessThanOrEqual(6000)
    expect(Math.abs(l.y)).toBeLessThanOrEqual(5000)
  }
})

test('labels have the expected counts by kind', () => {
  const counts = Object.fromEntries(
    LABEL_KINDS.map((k) => [k, labels.filter((l) => l.kind === k).length]),
  )
  expect(counts).toEqual({
    peak: 52,
    water: 162,
    forest: 23,
    plain: 62,
    ruins: 8,
    crossing: 10,
    other: 174,
  })
})
