import { describe, expect, test } from 'vitest'
import type { Place } from '../types'
import { HALF_SPAN, HEIGHT_EXAGGERATION, MAX_RELIEF, createField, isHidden, niceStep } from './field'
import { pickPin, type ScreenPin } from './pick'
import { cameraPosition, closeUp, flyBetween, overview, poseOf, strayed } from './view'

const place = (id: string, x: number, y: number, elevation: number): Place => ({
  id,
  name: id,
  category: 'landmark',
  x,
  y,
  elevation,
  source: 'sample',
})
const sample = [place('a', 1200, -800, 12), place('b', -1500, 900, 420), place('c', 300, 1600, 210)]

describe('field', () => {
  test('centres the data and scales its longer side, with north away from the viewer', () => {
    const field = createField(sample)
    const [a, b] = sample.map(field.locate)
    expect(a!.x).toBeCloseTo(HALF_SPAN)
    expect(b!.x).toBeCloseTo(-HALF_SPAN)
    expect(a!.z).toBeCloseTo(field.halfZ)
    expect(field.locate(sample[2]!).z).toBeCloseTo(-field.halfZ)
  })

  test('gives the same shape wherever the data lies and however large it is', () => {
    const moved = sample.map((p) => ({ ...p, x: p.x * 10 + 5e5, y: p.y * 10 - 3e5, elevation: p.elevation * 10 }))
    const [here, there] = [createField(sample), createField(moved)]
    expect(there.heights[20_000]).toBeCloseTo(here.heights[20_000]!, 3)
  })

  test('passes close to each elevation, stays within the relief and sinks at the edge', () => {
    const field = createField(sample)
    const [low, high] = [field.locate(sample[0]!).y, field.locate(sample[1]!).y]
    expect(low).toBeLessThan(MAX_RELIEF * 0.1)
    expect(high).toBeGreaterThan(MAX_RELIEF * 0.9)
    expect(field.heights.every((h) => h <= MAX_RELIEF)).toBe(true)
    expect(field.mask[0]).toBe(0)
    expect(field.heights[0]).toBeLessThan(0)
  })

  test('is solid under every place, including the corners of the data', () => {
    const corners = [place('a', 0, 0, 5), place('b', 900, 900, 50), place('c', 0, 900, 9)]
    const field = createField(corners)
    for (const p of corners) expect(field.locate(p).y).toBeGreaterThanOrEqual(0)
  })

  test.each([
    ['no places', []],
    ['one place', [place('a', 7, 7, 300)]],
    ['coincident places', [place('a', 7, 7, 0), place('b', 7, 7, 300)]],
    ['places in a line, all level', [place('a', 0, 0, 0), place('b', 900, 0, 0)]],
  ])('copes with %s', (_, places) => {
    const field = createField(places)
    expect(field.heights.every(Number.isFinite)).toBe(true)
    expect(field.contourStep).toBeGreaterThan(0)
    expect(field.halfZ).toBeGreaterThan(0)
  })

  test('odd marker heights make no spikes or pits, and pins stay on the surface', () => {
    // An even slope up to the east, with every 23rd marker far above or below it.
    const slope = Array.from({ length: 299 }, (_, i) => {
      const x = ((i * 0.618034) % 1) * 10_000
      const odd = i % 2 ? 997 : -110
      return place(`p${i}`, x, (i / 299) * 8000, i % 23 === 5 ? odd : x / 25)
    })
    const field = createField(slope)
    const unit = ((HALF_SPAN * 2) / 10_000) * HEIGHT_EXAGGERATION
    for (const p of slope) {
      const pin = field.locate(p)
      const drawnElevation = (pin.y - field.zeroLevel) / unit
      expect(Math.abs(drawnElevation - p.x / 25)).toBeLessThan(45)
      expect(pin.y).toBe(field.heightAt(pin.x, pin.z))
    }
  })

  test('knows when a hill is in the way', () => {
    const field = createField([place('w', -500, 0, 0), place('hill', 0, 0, 300), place('e', 500, 0, 0)])
    const ends = [{ x: -90, y: 8, z: 0 }, { x: 90, y: 8, z: 0 }] as const
    expect(isHidden(field, ...ends)).toBe(true)
    expect(isHidden(field, { ...ends[0], y: 200 }, { ...ends[1], y: 200 })).toBe(false)
  })

  test('contour steps are round numbers', () => {
    expect([0.7, 1, 1.2, 23, 60].map(niceStep)).toEqual([1, 1, 2, 50, 100])
  })
})

describe('view', () => {
  const field = createField(sample)
  const from = overview(field, 16 / 9)
  const to = closeUp(field, field.locate(sample[1]!), from)

  test('a flight starts and ends exactly on its poses', () => {
    expect(flyBetween(from, to, 0)).toEqual(from)
    const end = flyBetween(from, to, 1)
    expect(end.distance).toBeCloseTo(to.distance)
    expect(end.target.x).toBeCloseTo(to.target.x)
  })

  test('a pose survives the round trip through a camera position', () => {
    const pose = poseOf(cameraPosition(from), from.target)
    expect(pose.distance).toBeCloseTo(from.distance)
    expect(pose.polar).toBeCloseTo(from.polar)
    expect(pose.azimuth).toBeCloseTo(from.azimuth)
  })

  test('a narrow screen stands further back', () => {
    expect(overview(field, 0.46).distance).toBeGreaterThan(from.distance)
  })

  test('only a point outside the data has strayed', () => {
    expect(strayed(field, { x: 10, z: -10 })).toEqual({ x: 0, z: 0 })
    expect(strayed(field, { x: field.halfX + 5, z: -field.halfZ - 3 })).toEqual({ x: 5, z: -3 })
  })
})

describe('pickPin', () => {
  const pin = (id: string, x: number, depth: number): ScreenPin => ({
    id, x, y: 50, footX: x, footY: 80, radius: 10, depth,
  })
  const never = () => false

  test('prefers the front pin where heads overlap', () => {
    expect(pickPin([pin('back', 50, 9), pin('front', 57, 5)], 50, 50, 4, never)).toBe('front')
  })

  test('accepts the stem and a near miss, but not a far one', () => {
    expect(pickPin([pin('a', 50, 9)], 51, 75, 4, never)).toBe('a')
    expect(pickPin([pin('a', 50, 9)], 63, 50, 4, never)).toBe('a')
    expect(pickPin([pin('a', 50, 9)], 70, 50, 4, never)).toBeNull()
  })

  test('skips pins behind the relief', () => {
    const pins = [pin('back', 50, 9), pin('front', 50, 5)]
    expect(pickPin(pins, 50, 50, 4, (p) => p.id === 'front')).toBe('back')
  })
})
