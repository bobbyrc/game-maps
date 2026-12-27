import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three'
import { BACKGROUND, CATEGORY_STYLE } from '../theme'
import type { Category, Place } from '../types'
import type { Point } from './field'

/** Uniforms used by everything drawn: where haze starts and ends, and where the light comes from. */
export const createShared = () => ({
  uHaze: { value: new Vector2() },
  uLight: { value: new Vector3(-0.55, 0.62, -0.5).normalize() },
})
export type Shared = ReturnType<typeof createShared>

/** Height of the head's centre above the foot, in head radii. */
export const STEM = 2.7
const SELECTED_SIZE = 1.6
const DONE_SIZE = 0.82

/** Each category's outline (see gauge() in the shader, and the same shapes in public/icons) and size. */
const HEAD: Record<Category, { shape: number; size: number }> = {
  landmark: { shape: 0, size: 0.8 },
  settlement: { shape: 1, size: 1.25 },
  shrine: { shape: 2, size: 1 },
  tower: { shape: 3, size: 1.2 },
  stable: { shape: 4, size: 1.2 },
  dungeon: { shape: 5, size: 1.7 },
  fountain: { shape: 6, size: 1.25 },
  korok: { shape: 7, size: 0.9 },
}

const vertexShader = /* glsl */ `
  attribute float isHead;
  attribute vec3 foot;
  attribute vec3 tint;
  attribute float shape;
  attribute float size;
  attribute float done;
  attribute float chosen;
  uniform vec2 uSize;
  varying vec2 vDisc;
  varying float vHead;
  varying vec3 vTint;
  varying float vShape;
  varying float vDone;
  varying float vChosen;
  varying float vDepth;
  void main() {
    vec4 base = modelViewMatrix * vec4(foot, 1.0);
    float radius = (uSize.x - base.z * uSize.y) * size;
    vec4 view = modelViewMatrix * vec4(foot + vec3(0.0, position.y * radius, 0.0), 1.0);
    // Heads and stems always face the camera, so a pin costs only a few triangles.
    view.xy += vec2(position.x, isHead * position.z) * radius;
    vDisc = vec2(position.x, position.z);
    vHead = isHead;
    vTint = tint;
    vShape = shape;
    vDone = done;
    vChosen = chosen;
    vDepth = -view.z;
    gl_Position = projectionMatrix * view;
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 uBackground;
  uniform vec2 uHaze;
  varying vec2 vDisc;
  varying float vHead;
  varying vec3 vTint;
  varying float vShape;
  varying float vDone;
  varying float vChosen;
  varying float vDepth;

  // 1 on the outline of the head, 0 at its centre.
  float gauge(vec2 p) {
    vec2 q = abs(p);
    if (vShape < 0.5) return length(p) / 0.96;
    if (vShape < 1.5) return max(q.x, q.y) / 0.84;
    if (vShape < 2.5) return (q.x + q.y) / 1.0;
    if (vShape < 4.5) {
      float y = vShape < 3.5 ? p.y : -p.y;
      return max(-y / 0.72, (q.x * 1.735 + y) / 0.98);
    }
    if (vShape < 5.5) {
      float turn = abs(fract(atan(p.x, p.y) / 1.256637 + 0.5) - 0.5) * 1.256637;
      return length(p) * (0.48 * sin(0.628319 - turn) + 0.99 * sin(turn)) / (0.99 * 0.48 * sin(0.628319));
    }
    if (vShape < 6.5) {
      vec2 d = vec2(q.x, p.y + 0.3);
      float r = length(d);
      return (d.y > 0.523 * r ? d.x * 0.852 + d.y * 0.523 : r) / 0.68;
    }
    return max(q.x, q.x * 0.5 + q.y * 0.866) / 0.86;
  }

  float segment(vec2 p, vec2 a, vec2 b) {
    vec2 along = b - a;
    return length(p - a - along * clamp(dot(p - a, along) / dot(along, along), 0.0, 1.0));
  }

  const vec3 PAPER = vec3(0.98, 0.95, 0.87);
  const vec3 INK = vec3(0.02, 0.025, 0.03);

  void main() {
    vec3 color = mix(INK, vTint, 0.25);
    float alpha = 1.0;
    if (vHead > 0.5) {
      float r = gauge(vDisc);
      float edge = max(fwidth(r), 1e-4) * 0.75;
      alpha = 1.0 - smoothstep(1.0 - edge, 1.0, r);
      if (alpha < 0.05) discard;
      // From the outside in: a dark line, a paper band, then the category's colour.
      color = mix(vTint, PAPER, smoothstep(-edge, edge, r - mix(0.72, 0.62, vChosen)));
      // Finished places are paper with a tick and a coloured rim.
      float tick = min(segment(vDisc, vec2(-0.3, -0.02), vec2(-0.08, -0.26)), segment(vDisc, vec2(-0.08, -0.26), vec2(0.32, 0.24)));
      float px = max(fwidth(vDisc.x), 1e-4);
      vec3 finished = mix(PAPER, vTint, smoothstep(-edge, edge, r - 0.74));
      finished = mix(finished, vTint, 1.0 - smoothstep(0.1 - px, 0.1 + px, tick));
      color = mix(color, finished, vDone);
      color = mix(color, INK, smoothstep(-edge, edge, r - mix(0.88, 0.86, vChosen)));
    }
    float haze = smoothstep(uHaze.x, uHaze.y, vDepth) * 0.3 * (1.0 - vChosen);
    gl_FragColor = vec4(mix(color, uBackground, haze), alpha);
    #include <colorspace_fragment>
  }
`

// One pin: a tapering stem and a square that the shader cuts to a disc. In both, y is the height up
// the pin; x and (for the head) z are offsets across the screen.
const W = 0.17
const POSITIONS = [
  -0.02, 0, 0, 0.02, 0, 0, W, STEM, 0, -W, STEM, 0,
  -1, STEM, -1, 1, STEM, -1, 1, STEM, 1, -1, STEM, 1,
]
const IS_HEAD = [0, 0, 0, 0, 1, 1, 1, 1]
const INDEX = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]

export function createPins(places: readonly Place[], feet: readonly Point[], shared: Shared) {
  const geometry = new InstancedBufferGeometry()
  geometry.instanceCount = places.length
  geometry.setAttribute('position', new Float32BufferAttribute(POSITIONS, 3))
  geometry.setAttribute('isHead', new Float32BufferAttribute(IS_HEAD, 1))
  geometry.setIndex(INDEX)

  const perPin = (name: string, values: number[], width: number) => {
    const attribute = new InstancedBufferAttribute(new Float32Array(values), width)
    geometry.setAttribute(name, attribute)
    return attribute.setUsage(DynamicDrawUsage)
  }
  perPin('foot', feet.flatMap(({ x, y, z }) => [x, y, z]), 3)
  perPin('tint', places.flatMap((p) => new Color(CATEGORY_STYLE[p.category].color).toArray()), 3)
  perPin('shape', places.map((p) => HEAD[p.category].shape), 1)
  const size = perPin('size', places.map(() => 1), 1)
  const done = perPin('done', places.map(() => 0), 1)
  const chosen = perPin('chosen', places.map(() => 0), 1)

  const uSize = { value: new Vector2() }
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { ...shared, uBackground: { value: new Color(BACKGROUND) }, uSize },
    alphaToCoverage: true,
  })
  const mesh = new Mesh(geometry, material)
  // The shader places the pins, so three.js cannot tell from the geometry whether they are in view.
  mesh.frustumCulled = false

  return {
    mesh,
    /** A head's radius is `fixed` scene units plus `perDistance` for each unit from the camera. */
    setSize: (fixed: number, perDistance: number) => uSize.value.set(fixed, perDistance),
    /** The head's radius, or for a name without a pin the radius a selected one would have. */
    radiusAt: (i: number, depth: number) =>
      (uSize.value.x + depth * uSize.value.y) * (i < places.length ? size.getX(i) : SELECTED_SIZE),
    update(isVisible: (i: number) => boolean, isDone: (i: number) => boolean, selected: number) {
      for (let i = 0; i < places.length; i++) {
        const isChosen = i === selected
        done.setX(i, Number(isDone(i)))
        chosen.setX(i, Number(isChosen))
        const scale = isChosen ? SELECTED_SIZE : !isVisible(i) ? 0 : isDone(i) ? DONE_SIZE : 1
        size.setX(i, scale * HEAD[places[i]!.category].size)
      }
      for (const attribute of [size, done, chosen]) attribute.needsUpdate = true
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
