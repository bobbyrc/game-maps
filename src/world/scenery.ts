import {
  BufferGeometry,
  Color,
  ConeGeometry,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
} from 'three'
import { BACKGROUND } from '../theme'
import type { Label } from '../types'
import type { Field, Point } from './field'
import { hash } from './noise'
import type { Shared } from './pins'

// Small invented trees and mountains, scattered by our own rules. None of them is a real landmark.

const TREE_GAP = 1.15
/** Clear ground around a pin's foot. */
export const PIN_CLEARANCE = { tree: 1.5, peak: 3.2 }

const vertexShader = /* glsl */ `
  attribute vec3 foot;
  attribute vec4 shape; // width, height, turn, snow
  attribute vec3 tint;
  uniform vec3 uLight;
  varying vec3 vTint;
  varying float vLight;
  varying float vHeight;
  varying float vSnow;
  varying float vDepth;
  varying vec2 vSide;
  void main() {
    float c = cos(shape.z), s = sin(shape.z);
    mat2 turn = mat2(c, s, -s, c);
    vec3 at = position * shape.xyx;
    at.xz = turn * at.xz;
    vec3 n = normal / shape.xyx;
    n.xz = turn * n.xz;
    vLight = clamp(dot(normalize(n), uLight), 0.0, 1.0);
    vTint = tint;
    vHeight = position.y;
    vSnow = shape.w;
    vSide = position.xz;
    vec4 view = modelViewMatrix * vec4(foot + at, 1.0);
    vDepth = -view.z;
    gl_Position = projectionMatrix * view;
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 uBackground;
  uniform vec2 uHaze;
  varying vec3 vTint;
  varying float vLight;
  varying float vHeight;
  varying float vSnow;
  varying float vDepth;
  varying vec2 vSide;
  void main() {
    float angle = atan(vSide.y, vSide.x);
    float snowline = vSnow + 0.09 * sin(angle * 9.0) + 0.05 * sin(angle * 23.0);
    vec3 color = mix(vTint, vec3(0.93, 0.95, 0.97), step(snowline, vHeight));
    color *= mix(vec3(0.5, 0.56, 0.68), vec3(1.12, 1.08, 1.0), vLight);
    color *= 0.8 + 0.2 * smoothstep(0.0, 0.4, vHeight);
    color = mix(color, uBackground, smoothstep(uHaze.x, uHaze.y, vDepth) * 0.45);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`

interface Item {
  foot: Point
  shape: [width: number, height: number, turn: number, snow: number]
  tint: Color
}

const NO_SNOW = 9

/** Trees and mountains as numbers, so the tests can check where they stand. */
export function placeScenery(field: Field, feet: readonly Point[], labels: readonly Label[]) {
  const clearOfPins = (x: number, z: number, gap: number) =>
    feet.every((foot) => (foot.x - x) ** 2 + (foot.z - z) ** 2 > gap * gap)

  const peaks: Item[] = []
  labels.forEach((label, n) => {
    if (label.kind !== 'peak') return
    const centre = field.locate(label)
    // A main summit with two lesser ones beside it.
    for (let i = 0; i < 3; i++) {
      const angle = (hash(n, i, 5) + i / 3) * Math.PI * 2
      const away = i && 1.6 + hash(n, i, 6) * 1.4
      const x = centre.x + Math.cos(angle) * away
      const z = centre.z + Math.sin(angle) * away
      const size = (i ? 0.6 : 1) * (0.8 + 0.4 * hash(n, i, 7))
      if (!clearOfPins(x, z, PIN_CLEARANCE.peak * size)) continue
      if (field.sample(field.shore, x, z) < 1.5 || field.sample(field.lake, x, z) > -1) continue
      const y = field.heightAt(x, z)
      const high = y / field.top
      peaks.push({
        foot: { x, y: y - 0.7, z },
        shape: [1.9 * size, 3.9 * size, hash(n, i, 8) * 6.3, 0.95 - high * 0.75],
        tint: new Color('#8d8071').lerp(new Color('#a5977f'), hash(n, i, 9)),
      })
    }
  })

  const conifers: Item[] = []
  const broadleaves: Item[] = []
  const across = Math.floor(field.reachX / TREE_GAP)
  const down = Math.floor(field.reachZ / TREE_GAP)
  for (let row = -down; row <= down; row++) {
    for (let col = -across; col <= across; col++) {
      const x = (col + (hash(col, row, 1) - 0.5) * 0.9) * TREE_GAP
      const z = (row + (hash(col, row, 2) - 0.5) * 0.9) * TREE_GAP
      const wood = field.sample(field.wood, x, z)
      if (hash(col, row, 3) > wood * 0.85 + (wood > 0 ? 0.022 : 0)) continue
      if (field.sample(field.shore, x, z) < 1 || field.sample(field.lake, x, z) > -0.5) continue
      if (!clearOfPins(x, z, PIN_CLEARANCE.tree)) continue
      if (peaks.some(({ foot, shape }) => Math.hypot(foot.x - x, foot.z - z) < shape[0])) continue
      const y = field.heightAt(x, z)
      const size = 0.75 + 0.5 * hash(col, row, 4)
      const shade = hash(col, row, 5)
      const upland = y / field.top > 0.16 + 0.2 * hash(col, row, 6)
      if (upland) {
        conifers.push({
          foot: { x, y: y - 0.05, z },
          shape: [0.42 * size, 1.45 * size, shade * 6, NO_SNOW],
          tint: new Color('#3f6b4c').lerp(new Color('#5d8558'), shade),
        })
      } else {
        broadleaves.push({
          foot: { x, y, z },
          shape: [0.52 * size, 0.95 * size, shade * 6, NO_SNOW],
          tint: new Color('#5c8a3c').lerp(new Color('#86a94a'), shade),
        })
      }
    }
  }
  return { peaks, conifers, broadleaves }
}

/** Flat-faced, one unit high, standing on y = 0. */
function mountainGeometry(): BufferGeometry {
  const cone = new ConeGeometry(1, 1, 9, 3).translate(0, 0.5, 0)
  const at = cone.getAttribute('position')
  for (let i = 0; i < at.count; i++) {
    const y = at.getY(i)
    if (y > 0.99) continue
    const side = Math.round((Math.atan2(at.getZ(i), at.getX(i)) / Math.PI) * 4.5 + 9) % 9
    const ridge = (side % 2 ? 0.72 : 1.12) + 0.3 * (hash(side, Math.round(y * 3), 12) - 0.5)
    at.setXYZ(i, at.getX(i) * ridge, y + (y > 0.1 ? (hash(side, 3, 13) - 0.5) * 0.12 : 0), at.getZ(i) * ridge)
  }
  const flat = cone.toNonIndexed()
  flat.computeVertexNormals()
  return flat
}

function crowd(base: BufferGeometry, items: Item[], material: ShaderMaterial) {
  const geometry = new InstancedBufferGeometry()
  geometry.instanceCount = items.length
  geometry.setAttribute('position', base.getAttribute('position'))
  geometry.setAttribute('normal', base.getAttribute('normal'))
  if (base.index) geometry.setIndex(base.index)
  const perItem = (name: string, values: number[], width: number) =>
    geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(values), width))
  perItem('foot', items.flatMap(({ foot }) => [foot.x, foot.y, foot.z]), 3)
  perItem('shape', items.flatMap(({ shape }) => shape), 4)
  perItem('tint', items.flatMap(({ tint }) => tint.toArray()), 3)
  const mesh = new Mesh(geometry, material)
  // The shader places the copies, so three.js cannot tell from the geometry whether they are in view.
  mesh.frustumCulled = false
  return mesh
}

export function createScenery(
  field: Field,
  feet: readonly Point[],
  labels: readonly Label[],
  shared: Shared,
) {
  const { peaks, conifers, broadleaves } = placeScenery(field, feet, labels)
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { ...shared, uBackground: { value: new Color(BACKGROUND) } },
  })
  const meshes = [
    crowd(mountainGeometry(), peaks, material),
    crowd(new ConeGeometry(1, 1, 6).translate(0, 0.5, 0).toNonIndexed(), conifers, material),
    crowd(new IcosahedronGeometry(1, 1).scale(1, 0.55, 1).translate(0, 0.5, 0), broadleaves, material),
  ]
  return {
    group: new Group().add(...meshes),
    dispose() {
      for (const mesh of meshes) mesh.geometry.dispose()
      material.dispose()
    },
  }
}
