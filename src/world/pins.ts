import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  Vector2,
} from 'three'
import { BACKGROUND, CATEGORY_STYLE } from '../theme'
import type { Place } from '../types'
import type { Point } from './field'

/** Uniforms used by both the terrain and the pins: the depths where haze starts and ends. */
export const createShared = () => ({ uHaze: { value: new Vector2() } })
export type Shared = ReturnType<typeof createShared>

/** Height of the head's centre above the foot, in head radii. */
export const STEM = 3.4
export const SELECTED_SIZE = 1.6
const DONE_SIZE = 0.8

const vertexShader = /* glsl */ `
  attribute float isHead;
  attribute vec3 foot;
  attribute vec3 tint;
  attribute float size;
  attribute float done;
  attribute float chosen;
  uniform vec2 uSize;
  varying vec2 vDisc;
  varying float vHead;
  varying vec3 vTint;
  varying float vDone;
  varying float vChosen;
  varying float vDepth;
  varying float vUp;
  void main() {
    vec4 base = modelViewMatrix * vec4(foot, 1.0);
    float radius = (uSize.x - base.z * uSize.y) * size;
    vec4 view = modelViewMatrix * vec4(foot + vec3(0.0, position.y * radius, 0.0), 1.0);
    // Heads and stems always face the camera, so a pin costs only a few triangles.
    view.xy += vec2(position.x, isHead * position.z) * radius;
    vDisc = vec2(position.x, position.z);
    vHead = isHead;
    vTint = tint;
    vDone = done;
    vChosen = chosen;
    vDepth = -view.z;
    vUp = position.y;
    gl_Position = projectionMatrix * view;
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 uBackground;
  uniform vec2 uHaze;
  varying vec2 vDisc;
  varying float vHead;
  varying vec3 vTint;
  varying float vDone;
  varying float vChosen;
  varying float vDepth;
  varying float vUp;
  void main() {
    vec3 tint = mix(vTint, mix(vTint, uBackground, 0.62), vDone);
    vec3 color = tint * mix(0.45, 0.85, vUp / ${STEM.toFixed(1)});
    float alpha = 1.0;
    if (vHead > 0.5) {
      float r = length(vDisc);
      float edge = max(fwidth(r), 1e-4);
      alpha = 1.0 - smoothstep(1.0 - edge, 1.0, r);
      if (alpha < 0.05) discard;
      vec3 normal = vec3(vDisc, sqrt(max(0.0, 1.0 - r * r)));
      float light = clamp(dot(normal, normalize(vec3(-0.45, 0.6, 0.65))), 0.0, 1.0);
      color = tint * (0.55 + 0.55 * light) + 0.25 * pow(light, 12.0) * (1.0 - vDone);
      // Finished places are hollow as well as dim.
      color = mix(color, uBackground * 0.7, vDone * (1.0 - vChosen) * (1.0 - smoothstep(0.5 - edge, 0.5 + edge, r)));
      // A dark rim keeps crowded heads apart. The chosen one adds a white band outside it.
      color = mix(color, uBackground * 0.5, smoothstep(-edge, edge, r - mix(0.86, 0.64, vChosen)));
      color = mix(color, vec3(1.0), vChosen * smoothstep(-edge, edge, r - 0.76));
    }
    float haze = smoothstep(uHaze.x, uHaze.y, vDepth) * 0.5 * (1.0 - vChosen);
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
    radiusAt: (i: number, depth: number) =>
      (uSize.value.x + depth * uSize.value.y) * size.getX(i),
    update(isVisible: (i: number) => boolean, isDone: (i: number) => boolean, selected: number) {
      for (let i = 0; i < places.length; i++) {
        const isChosen = i === selected
        done.setX(i, Number(isDone(i)))
        chosen.setX(i, Number(isChosen))
        size.setX(i, isChosen ? SELECTED_SIZE : !isVisible(i) ? 0 : isDone(i) ? DONE_SIZE : 1)
      }
      for (const attribute of [size, done, chosen]) attribute.needsUpdate = true
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
