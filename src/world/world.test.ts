import { describe, expect, test } from 'vitest'
import places from '../../data/botw/places.json'
import labels from '../../data/botw/labels.json'
import type { Label, Place } from '../types'
import { HALF_SPAN, HEIGHT_EXAGGERATION, MAX_RELIEF, createField, isHidden, niceStep } from './field'
import { layoutNames, type Candidate, type Rect } from './names'
import { pickPin, type ScreenPin } from './pick'
import { PIN_CLEARANCE, placeScenery } from './scenery'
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

  test('passes close to each elevation, stays within the relief and ends in open sea', () => {
    const field = createField(sample)
    const [low, high] = [field.locate(sample[0]!).y, field.locate(sample[1]!).y]
    expect(low).toBeLessThan(MAX_RELIEF * 0.1)
    expect(high).toBeGreaterThan(MAX_RELIEF * 0.85)
    expect(field.heights.every((h) => h <= MAX_RELIEF)).toBe(true)
    expect(field.shore[0]).toBeLessThan(0)
    expect(field.heights[0]).toBe(0)
  })

  test('is land under every place, including the corners of the data', () => {
    const corners = [place('a', 0, 0, 5), place('b', 900, 900, 50), place('c', 0, 900, 9)]
    const field = createField(corners)
    for (const p of corners) {
      const { x, z } = field.locate(p)
      expect(field.sample(field.shore, x, z)).toBeGreaterThan(0)
    }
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
    // The allowance covers our own roughening of the ground; the odd markers are hundreds out.
    // An even slope up to the east, with every 23rd marker far above or below it.
    const slope = Array.from({ length: 299 }, (_, i) => {
      const x = ((i * 0.618034) % 1) * 10_000
      const odd = i % 2 ? 997 : -110
      return place(`p${i}`, x, (i / 299) * 8000, i % 23 === 5 ? odd : x / 25)
    })
    const field = createField(slope)
    const unit = ((HALF_SPAN * 2) / 10_000) * HEIGHT_EXAGGERATION
    let inland = 0
    for (const p of slope) {
      const pin = field.locate(p)
      const drawnElevation = (pin.y - field.zeroLevel) / unit
      // Near the sea all ground slopes down to the beach.
      if (field.sample(field.shore, pin.x, pin.z) > 8) {
        expect(Math.abs(drawnElevation - p.x / 25)).toBeLessThan(60)
        inland++
      }
      expect(pin.y).toBe(field.heightAt(pin.x, pin.z))
    }
    expect(inland).toBeGreaterThan(200)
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

describe('the real map', () => {
  const field = createField(places as Place[], labels as Label[])
  const feet = (places as Place[]).map(field.locate)

  test('every place stands on land and out of the lakes', () => {
    feet.forEach(({ x, z, y }, i) => {
      expect(field.sample(field.shore, x, z), places[i]!.name).toBeGreaterThan(1)
      expect(field.sample(field.lake, x, z), places[i]!.name).toBeLessThan(0)
      expect(y).toBeGreaterThan(0)
    })
  })

  test('is surrounded by sea, with land in the middle and some lakes', () => {
    const { cols, rows, shore } = field
    const edge = [...shore].filter((_, i) => i < cols || i >= cols * (rows - 1) || i % cols === 0 || i % cols === cols - 1)
    expect(Math.max(...edge)).toBeLessThan(0)
    const share = shore.filter((d) => d > 0).length / shore.length
    expect(share).toBeGreaterThan(0.2)
    expect(share).toBeLessThan(0.6)
    expect(field.lake.some((d) => d > 1)).toBe(true)
  })

  test('scenery stands on dry land, clear of every pin', () => {
    const { peaks, conifers, broadleaves } = placeScenery(field, feet, labels as Label[])
    expect(peaks.length).toBeGreaterThan(30)
    expect(conifers.length + broadleaves.length).toBeGreaterThan(1000)
    for (const { foot } of [...peaks, ...conifers, ...broadleaves]) {
      expect(field.sample(field.shore, foot.x, foot.z)).toBeGreaterThan(0)
      expect(field.sample(field.lake, foot.x, foot.z)).toBeLessThan(0)
      const nearest = feet.reduce((least, p) => Math.min(least, Math.hypot(p.x - foot.x, p.z - foot.z)), Infinity)
      expect(nearest).toBeGreaterThan(PIN_CLEARANCE.tree)
    }
  })
})

describe('layoutNames', () => {
  const view = { width: 800, height: 600 }
  const never = () => false
  const name = (key: number, over: Partial<Candidate> = {}): Candidate => ({
    key, text: `n${key}`, x: 400, y: 300, gap: 8, width: 80, height: 16, rank: 5, essential: false, sits: 'beside', ...over,
  })
  const apart = (a: Rect, b: Rect) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top

  test('a crowd of names never overlaps, leaves the view, or covers a pin', () => {
    const at = (i: number, by: number) => (i * by) % 1
    const crowd = Array.from({ length: 790 }, (_, i) =>
      name(i, {
        x: at(i, 0.618) * 800,
        y: at(i, 0.414) * 600,
        width: 40 + at(i, 0.7321) * 120,
        rank: i % 7,
        sits: (['beside', 'on', 'near'] as const)[i % 3],
      }),
    )
    const heads = Array.from({ length: 60 }, (_, i) => ({ x: at(i, 0.271) * 800, y: at(i, 0.893) * 600, radius: 6 }))
    const taken = [{ left: 300, top: 200, right: 420, bottom: 230 }]
    const rects = [...layoutNames(crowd, heads, taken, view, never, never).values()]
    expect(rects.length).toBeGreaterThan(30)
    rects.forEach((a, i) => {
      for (const b of [...taken, ...rects.slice(i + 1)]) expect(apart(a, b)).toBe(true)
      expect(a.left >= 0 && a.top >= 0 && a.right <= 800 && a.bottom <= 600).toBe(true)
      for (const { x, y } of heads) expect(x > a.left && x < a.right && y > a.top && y < a.bottom).toBe(false)
    })
  })

  test('more important names win, then names already showing', () => {
    const on = { sits: 'on', gap: 0, height: 200 } as const
    const crowded = { width: 100, height: 210 }
    const show = (list: Candidate[], was = never as (key: number) => boolean) =>
      [...layoutNames(list.map((c) => ({ ...c, x: 50, y: 105 })), [], [], crowded, was, never).keys()]
    expect(show([name(1, on), name(2, { ...on, rank: 1 })])).toEqual([2])
    expect(show([name(1, on), name(2, on)])).toEqual([1])
    expect(show([name(1, on), name(2, on)], (key) => key === 2)).toEqual([2])
  })

  test('moves aside for a pin, repeats no name and skips hidden ones', () => {
    const right = { x: 440, y: 300, radius: 6 }
    expect(layoutNames([name(1)], [right], [], view, never, never).get(1)!.right).toBeLessThan(400)
    expect(layoutNames([name(1), name(2, { text: 'n1', y: 100 })], [], [], view, never, never).size).toBe(1)
    expect(layoutNames([name(1)], [], [], view, never, () => true).size).toBe(0)
  })

  test('only an essential name may cover pins, and then as few as it can', () => {
    const heads = [[450, 300], [350, 300], [340, 300], [400, 284], [390, 284], [400, 316], [390, 316]].map(
      ([x, y]) => ({ x: x!, y: y!, radius: 3 }),
    )
    expect(layoutNames([name(1)], heads, [], view, never, never).size).toBe(0)
    expect(layoutNames([name(1, { essential: true })], heads, [], view, never, never).get(1)!.left).toBe(408)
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
