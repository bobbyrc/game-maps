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
    expect(p.source).toMatch(/^(sample$|https:\/\/)/)
  }
})
