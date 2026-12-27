import { ease, type Field, type Point } from './field'

/** Where the camera is, as an orbit around the point it looks at. Angles in radians. */
export interface Pose {
  target: Point
  distance: number
  /** 0 looks straight down, PI / 2 along the horizon. */
  polar: number
  azimuth: number
}

export const FIELD_OF_VIEW = 38
export const MAX_POLAR = 1.36
export const MIN_DISTANCE = 14
const CLOSE_UP_POLAR = 0.98
const CLEARANCE = 4

const halfViewTan = Math.tan((FIELD_OF_VIEW * Math.PI) / 360)

/** Scene units covered by one pixel at distance 1. */
export const unitsPerPixel = (viewportHeight: number) => (2 * halfViewTan) / viewportHeight

/** Shows all the data. A tall phone screen looks down more steeply, to use its height. */
export function overview(field: Field, aspect: number): Pose {
  const tall = aspect < 0.8
  const polar = tall ? 0.55 : 0.86
  const azimuth = tall ? -0.12 : -0.3
  const margin = tall ? 1.08 : 1.1
  const z = field.halfZ * 0.28
  const target = { x: 0, y: field.heightAt(0, z), z }

  // Stand just far enough back for every corner of the data, at its lowest and highest, to fit.
  let distance = 0
  for (const cornerX of [-field.halfX, field.halfX]) {
    for (const cornerZ of [-field.halfZ, field.halfZ]) {
      for (const y of [0, field.top]) {
        const x = cornerX * margin
        const dz = cornerZ * margin - target.z
        const dy = y - target.y
        const right = x * Math.cos(azimuth) - dz * Math.sin(azimuth)
        const near = x * Math.sin(azimuth) + dz * Math.cos(azimuth)
        const up = dy * Math.sin(polar) - near * Math.cos(polar)
        const towards = dy * Math.cos(polar) + near * Math.sin(polar)
        const needed = Math.max(Math.abs(right) / aspect, Math.abs(up)) / halfViewTan
        distance = Math.max(distance, needed + towards)
      }
    }
  }
  return { target, distance, polar, azimuth }
}

/** Sparse maps are seen from further off, or there would be nothing but the pin in view. */
export const closeUp = (field: Field, target: Point, from: Pose): Pose => ({
  target,
  distance: Math.min(from.distance, Math.min(120, Math.max(62, field.spacing * 1.3))),
  polar: CLOSE_UP_POLAR,
  azimuth: from.azimuth,
})

/** A pose part of the way (0 to 1) along a flight, easing in and out. */
export function flyBetween(from: Pose, to: Pose, progress: number): Pose {
  const t = ease(progress)
  const mix = (a: number, b: number) => a + (b - a) * t
  const travel = Math.hypot(to.target.x - from.target.x, to.target.z - from.target.z)
  // Long hops rise on the way, so the ground does not rush past.
  const lift = 1 + (Math.sin(Math.PI * t) * travel * 0.4) / Math.max(from.distance, to.distance)
  return {
    target: {
      x: mix(from.target.x, to.target.x),
      y: mix(from.target.y, to.target.y),
      z: mix(from.target.z, to.target.z),
    },
    distance: from.distance * (to.distance / from.distance) ** t * lift,
    polar: mix(from.polar, to.polar),
    azimuth: mix(from.azimuth, to.azimuth),
  }
}

export function cameraPosition({ target, distance, polar, azimuth }: Pose): Point {
  const ground = Math.sin(polar) * distance
  return {
    x: target.x + Math.sin(azimuth) * ground,
    y: target.y + Math.cos(polar) * distance,
    z: target.z + Math.cos(azimuth) * ground,
  }
}

export function poseOf(camera: Point, { x, y, z }: Point): Pose {
  const distance = Math.hypot(camera.x - x, camera.y - y, camera.z - z)
  return {
    target: { x, y, z },
    distance,
    polar: Math.acos((camera.y - y) / distance),
    azimuth: Math.atan2(camera.x - x, camera.z - z),
  }
}

/** How far a look-at point has strayed outside the data: subtract it to come back. */
export function strayed(field: Field, { x, z }: { x: number; z: number }) {
  const over = (value: number, limit: number) => value - Math.min(limit, Math.max(-limit, value))
  return { x: over(x, field.halfX), z: over(z, field.halfZ) }
}

/** The lowest the camera may be at this spot. */
export const floorAt = (field: Field, x: number, z: number) => field.heightAt(x, z) + CLEARANCE
