import type { Place } from '../types'

// The relief chart as plain numbers. Scene units: x east, y up, z south, centred on the data, with
// the longer side of the data always HALF_SPAN * 2 long, whatever distance it covers in metres.

export const HALF_SPAN = 100
/** Real slopes look flat from the air, so heights are stretched by this much... */
export const HEIGHT_EXAGGERATION = 2.5
/** ...but the relief never grows taller than this many scene units. */
export const MAX_RELIEF = 46

const GRID = 280
const MIN_SPAN_METRES = 100
/** A single row of places still gets a chart at least this wide relative to its length. */
const MIN_ASPECT = 0.45
/** The chart is solid to EDGE_START times the data's half-size and has dissolved by EDGE_END. */
const EDGE_START = 1.2
const EDGE_END = 1.8
const EDGE_DROP = 9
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
  /** Half-size of the grid, which goes on past the data to the dissolving edge. */
  reachX: number
  reachZ: number
  cols: number
  rows: number
  /** Row by row, north to south, west to east. */
  heights: Float32Array
  /** 1 on the solid chart, falling to 0 at its edge. */
  mask: Float32Array
  /** Scene height of the highest settled elevation. */
  top: number
  /** Scene height of sea level, so contour lines sit on round elevations. */
  seaLevel: number
  contourStep: number
  /** Typical gap between neighbouring places. */
  spacing: number
  /** Where a place stands: on the drawn surface, whatever its own elevation. */
  locate(place: Place): Point
  heightAt(x: number, z: number): number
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

export function createField(places: readonly Place[]): Field {
  const [west, east] = range(places.map((p) => p.x))
  const [south, north] = range(places.map((p) => p.y))
  const elevations = settledElevations(places)
  const [low, high] = range(elevations)

  const span = Math.max(east - west, north - south, MIN_SPAN_METRES)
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

  const reachX = halfX * EDGE_END
  const reachZ = halfZ * EDGE_END
  const cols = Math.round(GRID * Math.min(1, halfX / halfZ)) + 1
  const rows = Math.round(GRID * Math.min(1, halfZ / halfX)) + 1
  const heights = new Float32Array(cols * rows)
  const mask = new Float32Array(cols * rows)
  for (let row = 0; row < rows; row++) {
    const v = (row / (rows - 1)) * 2 - 1
    for (let col = 0; col < cols; col++) {
      const u = (col / (cols - 1)) * 2 - 1
      const edge = (u ** 4 + v ** 4) ** 0.25 * EDGE_END
      const solid = 1 - ease((edge - EDGE_START) / (EDGE_END - EDGE_START))
      const i = row * cols + col
      mask[i] = solid
      const height = solid ? interpolate(u * reachX, v * reachZ) : 0
      heights[i] = height * solid - EDGE_DROP * (1 - solid)
    }
  }

  const heightAt = (x: number, z: number) => {
    const c = Math.min(cols - 1, Math.max(0, ((x / reachX + 1) / 2) * (cols - 1)))
    const r = Math.min(rows - 1, Math.max(0, ((z / reachZ + 1) / 2) * (rows - 1)))
    const c0 = Math.min(cols - 2, Math.floor(c))
    const r0 = Math.min(rows - 2, Math.floor(r))
    const at = (row: number, col: number) => heights[row * cols + col]!
    const top = at(r0, c0) + (at(r0, c0 + 1) - at(r0, c0)) * (c - c0)
    const bottom = at(r0 + 1, c0) + (at(r0 + 1, c0 + 1) - at(r0 + 1, c0)) * (c - c0)
    return top + (bottom - top) * (r - r0)
  }

  return {
    halfX,
    halfZ,
    reachX,
    reachZ,
    cols,
    rows,
    heights,
    mask,
    top: relief && relief * heightScale,
    seaLevel: -low * heightScale,
    contourStep: niceStep((relief || 10) / CONTOUR_LINES) * heightScale,
    spacing,
    locate(place) {
      const x = sceneX(place.x)
      const z = sceneZ(place.y)
      return { x, y: heightAt(x, z), z }
    },
    heightAt,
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
