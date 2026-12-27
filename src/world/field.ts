import type { Label, Place } from '../types'
import { fractal, hash, noise } from './noise'

// The painted land as plain numbers. Only the positions and heights of places come from the game:
// the coast, hills, lakes and woods are invented here and are not accurate. Scene units: x east, y up, z south, centred on the data, with
// the longer side of the data always HALF_SPAN * 2 long, however many game units it covers.

export const HALF_SPAN = 100
/** Real slopes look flat from the air, so heights are stretched by this much... */
export const HEIGHT_EXAGGERATION = 2.5
/** ...but the relief never grows taller than this many scene units. */
export const MAX_RELIEF = 46

const GRID = 440
const MIN_SPAN = 100
/** A single row of places still gets a chart at least this wide relative to its length. */
const MIN_ASPECT = 0.45
/** The grid goes on over open sea to this many times the data's half-size. */
const REACH = 1.8
/** Land reaches about this far, in typical gaps between places, beyond the outermost ones... */
const COAST = 0.95
/** ...and never less than this share of that, however the coast wanders. */
const NARROWEST = 0.4
const BEACH_HEIGHT = 0.35
/** Ground climbs to its full height over this distance from the sea. */
const COAST_SLOPE = 9
const CONTOUR_LINES = 18
/** Each height is settled against this many nearest places, itself included... */
const NEIGHBOURS = 9
/** ...but on a sparser map every place is needed to give the chart any shape. */
const MIN_PLACES_TO_SETTLE = 30

export interface Point {
  x: number
  y: number
  z: number
}

export interface Field {
  /** Half-size of the data itself. */
  halfX: number
  halfZ: number
  /** Half-size of the grid, which goes on past the data over open sea. */
  reachX: number
  reachZ: number
  cols: number
  rows: number
  /** Row by row, north to south, west to east. */
  heights: Float32Array
  /** Distance from the coast: positive on land, negative at sea. */
  shore: Float32Array
  /** Above 0 inside a lake. */
  lake: Float32Array
  /** 0 on open ground to 1 in thick woods. */
  wood: Float32Array
  /** Scene height of the highest ground. */
  top: number
  /** Scene height of elevation 0, so contour lines sit on round elevations. */
  zeroLevel: number
  contourStep: number
  /** Typical gap between neighbouring places. */
  spacing: number
  /** Where a place or name stands: on the drawn surface, whatever its own elevation. */
  locate(spot: { x: number; y: number }): Point
  heightAt(x: number, z: number): number
  /** The value of one of the grids above at a point. */
  sample(grid: Float32Array, x: number, z: number): number
}

/** The nearest "round" number (1, 2 or 5 times a power of ten) at or above the value. */
export function niceStep(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value))
  return power * ([1, 2, 5].find((n) => n * power >= value * 0.999) ?? 10)
}

/** 0 to 1 with no visible crease at either end. */
export const ease = (value: number) => {
  const t = Math.min(1, Math.max(0, value))
  return t * t * t * (t * (t * 6 - 15) + 10)
}

function range(values: number[]): [min: number, max: number] {
  if (!values.length) return [0, 0]
  return values.reduce(([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)], [Infinity, -Infinity])
}

/**
 * Elevations are those of markers, some of them on top of tall structures, so neighbours can differ
 * sharply. The median of the nearest few follows the ground and ignores the odd one out.
 */
function settledElevations(places: readonly Place[]): number[] {
  if (places.length < MIN_PLACES_TO_SETTLE) return places.map((p) => p.elevation)
  return places.map((p) => {
    const nearest = places
      .map((q) => ({ away: (q.x - p.x) ** 2 + (q.y - p.y) ** 2, elevation: q.elevation }))
      .sort((a, b) => a.away - b.away)
      .slice(0, NEIGHBOURS)
    return nearest.map((q) => q.elevation).sort((a, b) => a - b)[NEIGHBOURS >> 1]!
  })
}

/** Fills in seas that touch no edge of the grid, so the land is never full of holes. */
function fillInland(land: Uint8Array, cols: number, rows: number) {
  const open = new Uint8Array(land.length)
  const queue: number[] = []
  const visit = (row: number, col: number) => {
    const i = row * cols + col
    if (row < 0 || col < 0 || row >= rows || col >= cols || land[i] || open[i]) return
    open[i] = 1
    queue.push(i)
  }
  for (let col = 0; col < cols; col++) [0, rows - 1].forEach((row) => visit(row, col))
  for (let row = 0; row < rows; row++) [0, cols - 1].forEach((col) => visit(row, col))
  while (queue.length) {
    const i = queue.pop()!
    const [row, col] = [Math.floor(i / cols), i % cols]
    visit(row - 1, col)
    visit(row + 1, col)
    visit(row, col - 1)
    visit(row, col + 1)
  }
  for (let i = 0; i < land.length; i++) if (!open[i]) land[i] = 1
}

/** Distance in cells from every cell to the nearest one that differs, negative outside the land. */
function distanceToCoast(land: Uint8Array, cols: number, rows: number): Float32Array {
  const measure = (value: number) => {
    const d = Float32Array.from(land, (l) => (l === value ? 1e6 : 0))
    const relax = (i: number, row: number, col: number, step: number) => {
      if (row < 0 || col < 0 || row >= rows || col >= cols) return
      d[i] = Math.min(d[i]!, d[row * cols + col]! + step)
    }
    // Two sweeps, each passing distances on from the neighbours already done.
    for (const s of [1, -1]) {
      for (let n = 0; n < d.length; n++) {
        const i = s === 1 ? n : d.length - 1 - n
        const [row, col] = [Math.floor(i / cols), i % cols]
        relax(i, row, col - s, 1)
        relax(i, row - s, col, 1)
        relax(i, row - s, col - s, Math.SQRT2)
        relax(i, row - s, col + s, Math.SQRT2)
      }
    }
    return d
  }
  const [inside, outside] = [measure(1), measure(0)]
  let shore = inside.map((d, i) => (land[i] ? d - 0.5 : 0.5 - outside[i]!))
  // Rounds off the steps of the grid.
  for (let pass = 0; pass < 2; pass++) {
    const from = shore
    shore = from.map((value, i) => {
      const [row, col] = [Math.floor(i / cols), i % cols]
      if (!row || !col || row === rows - 1 || col === cols - 1) return value
      return (value * 2 + from[i - 1]! + from[i + 1]! + from[i - cols]! + from[i + cols]!) / 6
    })
  }
  return shore
}

export function createField(places: readonly Place[], labels: readonly Label[] = []): Field {
  const [west, east] = range(places.map((p) => p.x))
  const [south, north] = range(places.map((p) => p.y))
  const elevations = settledElevations(places)
  const [low, high] = range(elevations)

  const span = Math.max(east - west, north - south, MIN_SPAN)
  const scale = (HALF_SPAN * 2) / span
  const halfX = Math.max(((east - west) / 2) * scale, HALF_SPAN * MIN_ASPECT)
  const halfZ = Math.max(((north - south) / 2) * scale, HALF_SPAN * MIN_ASPECT)
  const relief = high - low
  const heightScale = Math.min(scale * HEIGHT_EXAGGERATION, relief ? MAX_RELIEF / relief : Infinity)
  const spacing = Math.sqrt((4 * halfX * halfZ) / Math.max(places.length, 1))

  const sceneX = (x: number) => (x - (west + east) / 2) * scale
  const sceneZ = (y: number) => ((south + north) / 2 - y) * scale
  const xs = Float64Array.from(places, (p) => sceneX(p.x))
  const zs = Float64Array.from(places, (p) => sceneZ(p.y))
  const hs = Float64Array.from(elevations, (elevation) => (elevation - low) * heightScale)

  // Every place pulls the surface towards its own elevation, weighted by 1/distance^4. The softening
  // rounds the summits and stops two places on the same spot dividing by zero.
  const softening = (spacing * 0.7) ** 2
  const interpolate = (x: number, z: number) => {
    let sum = 0
    let total = 0
    for (let i = 0; i < xs.length; i++) {
      const dx = x - xs[i]!
      const dz = z - zs[i]!
      const d = dx * dx + dz * dz + softening
      const weight = 1 / (d * d)
      sum += weight * hs[i]!
      total += weight
    }
    return total ? sum / total : 0
  }

  const reachX = halfX * REACH
  const reachZ = halfZ * REACH
  const cols = Math.round(GRID * Math.min(1, halfX / halfZ)) + 1
  const rows = Math.round(GRID * Math.min(1, halfZ / halfX)) + 1
  const xOf = (col: number) => ((col / (cols - 1)) * 2 - 1) * reachX
  const zOf = (row: number) => ((row / (rows - 1)) * 2 - 1) * reachZ
  const forEachCell = (visit: (i: number, x: number, z: number) => void) => {
    for (let i = 0; i < cols * rows; i++) visit(i, xOf(i % cols), zOf(Math.floor(i / cols)))
  }
  const sample = (grid: Float32Array, x: number, z: number) => {
    const c = Math.min(cols - 1, Math.max(0, ((x / reachX + 1) / 2) * (cols - 1)))
    const r = Math.min(rows - 1, Math.max(0, ((z / reachZ + 1) / 2) * (rows - 1)))
    const c0 = Math.min(cols - 2, Math.floor(c))
    const r0 = Math.min(rows - 2, Math.floor(r))
    const at = (row: number, col: number) => grid[row * cols + col]!
    const top = at(r0, c0) + (at(r0, c0 + 1) - at(r0, c0)) * (c - c0)
    const bottom = at(r0 + 1, c0) + (at(r0 + 1, c0 + 1) - at(r0 + 1, c0)) * (c - c0)
    return top + (bottom - top) * (r - r0)
  }

  // --- Coast: land is whatever lies near a place or a name that is not water. A name with "sea" in
  // it gets a patch of open water, unless a place is there ---

  const named = labels.map((l) => ({ ...l, x: sceneX(l.x), z: sceneZ(l.y) }))
  const dry = named.filter((l) => l.kind !== 'water')
  const landX = Float64Array.from([...xs, ...dry.map((l) => l.x)])
  const landZ = Float64Array.from([...zs, ...dry.map((l) => l.z)])
  const seas = named.filter((l) => /\bsea\b/i.test(l.name))
  const margin = Math.min(reachX - halfX, reachZ - halfZ)
  const coast = Math.min(spacing * COAST, margin * 0.55)
  const land = new Uint8Array(cols * rows)
  const reach = new Float32Array(cols * rows)
  const wet = new Uint8Array(cols * rows)
  forEachCell((i, x, z) => {
    const wander = fractal(x / (coast * 2.2), z / (coast * 2.2), 11, 5) * 1.5
    if (seas.some((s) => Math.hypot(x - s.x, z - s.z) < coast * (1.1 + wander * 0.5))) wet[i] = 1
    reach[i] = coast * (wet[i] ? NARROWEST : Math.max(NARROWEST, 1 + wander))
  })
  const furthest = reach.reduce((most, r) => Math.max(most, r), 0)
  const colOf = (x: number) => ((x / reachX + 1) / 2) * (cols - 1)
  const rowOf = (z: number) => ((z / reachZ + 1) / 2) * (rows - 1)
  landX.forEach((px, n) => {
    const pz = landZ[n]!
    for (let row = Math.max(0, Math.floor(rowOf(pz - furthest))); row <= Math.min(rows - 1, rowOf(pz + furthest)); row++) {
      for (let col = Math.max(0, Math.floor(colOf(px - furthest))); col <= Math.min(cols - 1, colOf(px + furthest)); col++) {
        const i = row * cols + col
        if (wet[i] && n >= xs.length) continue // in a sea, only places make land
        if ((xOf(col) - px) ** 2 + (zOf(row) - pz) ** 2 < reach[i]! ** 2) land[i] = 1
      }
    }
  })
  fillInland(land, cols, rows)
  const cell = (2 * reachX) / (cols - 1)
  const shore = distanceToCoast(land, cols, rows).map((d) => d * cell)

  // --- Ground: the settled elevations, roughened, with a rise at each named mountain ---

  const heights = new Float32Array(cols * rows)
  const peaks = named.filter((l) => l.kind === 'peak')
  forEachCell((i, x, z) => {
    if (shore[i]! <= 0) return
    const smooth = interpolate(x, z)
    const rough = 1 - 2 * Math.abs(fractal(x / 13, z / 13, 23)) // sharp crests, rounded valleys
    let rise = 0
    peaks.forEach((peak, n) => {
      const radius = 6 + 4 * hash(n, 1)
      const away = Math.hypot(x - peak.x, z - peak.z) / radius
      if (away < 1) rise = Math.max(rise, (1 - away) ** 1.5 * (4 + 3 * hash(n, 2)) * (0.8 + 0.4 * rough))
    })
    const ground = Math.max(0, smooth + (rough - 0.5) * (0.5 + smooth * 0.09)) + rise
    heights[i] = Math.min(MAX_RELIEF, BEACH_HEIGHT + ground * ease(0.18 + shore[i]! / COAST_SLOPE))
  })

  // --- Lakes: a small invented shape at each lake's name, kept off the places ---

  const lake = new Float32Array(cols * rows).fill(-10)
  const lakes = named.filter(
    // The source repeats the name of a large lake. One shape is a symbol; several would be a tracing.
    (l, i) => /\b(lake|pond|pool|spring|springs)\b/i.test(l.name) && named.findIndex((m) => m.name === l.name) === i,
  )
  lakes.forEach(({ x, z, name }, n) => {
    const nearest = xs.reduce((least, px, i) => Math.min(least, Math.hypot(px - x, zs[i]! - z)), Infinity)
    const wanted = (/lake/i.test(name) ? 2.2 : 1.1) * (0.8 + 0.7 * hash(n, 3))
    // The outline reaches at most 1.7 radii from the centre.
    const radius = Math.min(wanted, (nearest - 1) / 1.7)
    if (radius < 0.7 || sample(shore, x, z) < radius * 2) return
    const level = sample(heights, x, z) - 0.2
    const turn = hash(n, 4) * Math.PI
    forEachCell((i, cx, cz) => {
      const [dx, dz] = [cx - x, cz - z]
      if (Math.abs(dx) > radius * 3 || Math.abs(dz) > radius * 3) return
      const along = (dx * Math.cos(turn) + dz * Math.sin(turn)) / 1.3
      const across = (dz * Math.cos(turn) - dx * Math.sin(turn)) * 1.2
      const edge = radius * (1 + 0.3 * noise(cx / radius, cz / radius, n + 40))
      const inside = edge - Math.hypot(along, across)
      lake[i] = Math.max(lake[i]!, inside)
      heights[i] = heights[i]! + (level - heights[i]!) * ease(1 + inside / (radius * 1.6))
    })
  })

  const heightAt = (x: number, z: number) => sample(heights, x, z)
  const top = heights.reduce((most, h) => Math.max(most, h), 1)

  // --- Woods: thick at each named forest, scattered groves elsewhere, none on named plains ---

  const wood = new Float32Array(cols * rows)
  const forests = named.filter((l) => l.kind === 'forest')
  const plains = named.filter((l) => l.kind === 'plain')
  const nearness = (spots: typeof named, x: number, z: number, radius: number) =>
    spots.reduce((most, s) => Math.max(most, 1 - Math.hypot(s.x - x, s.z - z) / radius), 0)
  forEachCell((i, x, z) => {
    if (shore[i]! <= 0) return
    const grove = ease((fractal(x / 15, z / 15, 71, 3) - 0.02) * 3.2) * 0.75
    const forest = ease(nearness(forests, x, z, 9) * 2 + noise(x / 3, z / 3, 72) * 0.25)
    const open = ease(nearness(plains, x, z, 7) * 1.8)
    const treeline = 1 - ease((heights[i]! / top - 0.38) * 5)
    wood[i] = Math.max(grove * (1 - open), forest) * treeline * ease(shore[i]! / 3)
  })

  return {
    halfX,
    halfZ,
    reachX,
    reachZ,
    cols,
    rows,
    heights,
    shore,
    lake,
    wood,
    top,
    zeroLevel: BEACH_HEIGHT - low * heightScale,
    contourStep: niceStep((relief || 10) / CONTOUR_LINES) * heightScale,
    spacing,
    locate(spot) {
      const x = sceneX(spot.x)
      const z = sceneZ(spot.y)
      return { x, y: heightAt(x, z), z }
    },
    heightAt,
    sample,
  }
}

/** Whether the relief blocks the straight line between two points. */
export function isHidden(field: Field, from: Point, to: Point): boolean {
  const steps = 160
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const y = from.y + (to.y - from.y) * t
    if (y < field.heightAt(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t)) return true
  }
  return false
}
