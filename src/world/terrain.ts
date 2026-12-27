import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  FloatType,
  Mesh,
  RedFormat,
  ShaderMaterial,
  Vector2,
} from 'three'
import { BACKGROUND } from '../theme'
import { MAX_RELIEF, type Field } from './field'
import type { Shared } from './pins'

const vertexShader = /* glsl */ `
  attribute float solid;
  varying vec3 vPosition;
  varying float vSolid;
  varying float vDepth;
  void main() {
    vPosition = position;
    vSolid = solid;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vDepth = -view.z;
    gl_Position = projectionMatrix * view;
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 uBackground;
  uniform vec3 uShade;
  uniform vec3 uSlope;
  uniform vec3 uLine;
  uniform float uZeroLevel;
  uniform float uContourStep;
  uniform float uRelief;
  uniform vec2 uHaze;
  uniform vec2 uRing;
  uniform float uRingRadius;
  uniform sampler2D uHeights;
  uniform vec2 uReach;
  varying vec3 vPosition;
  varying float vSolid;
  varying float vDepth;

  // The mesh is flat between grid points, which shows as kinks in the lines up close. So the height
  // (z) and slope (xy) are read here from a smooth cubic B-spline surface through the same grid.
  vec3 surface(vec2 at) {
    ivec2 last = textureSize(uHeights, 0) - 1;
    vec2 cell = (at / uReach * 0.5 + 0.5) * vec2(last);
    vec2 base = floor(cell);
    vec2 t = cell - base;
    vec2 s = 1.0 - t;
    vec2 weight[4] = vec2[4](
      s * s * s / 6.0, (4.0 - 3.0 * t * t * (2.0 - t)) / 6.0,
      (4.0 - 3.0 * s * s * (2.0 - s)) / 6.0, t * t * t / 6.0);
    vec2 change[4] = vec2[4](
      -s * s / 2.0, t * (3.0 * t - 4.0) / 2.0, -s * (3.0 * s - 4.0) / 2.0, t * t / 2.0);
    vec3 sum = vec3(0.0);
    for (int j = 0; j < 4; j++) {
      for (int i = 0; i < 4; i++) {
        float h = texelFetch(uHeights, clamp(ivec2(base) + ivec2(i, j) - 1, ivec2(0), last), 0).r;
        sum += h * vec3(change[i].x * weight[j].y, weight[i].x * change[j].y, weight[i].x * weight[j].y);
      }
    }
    return vec3(sum.xy * vec2(last) / (2.0 * uReach), sum.z);
  }

  // A line of constant pixel width at every whole number, fading out where lines would merge.
  float lines(float value, float width) {
    float perPixel = max(fwidth(value), 1e-6);
    float away = abs(fract(value - 0.5) - 0.5) / perPixel;
    return (1.0 - smoothstep(width - 0.5, width + 0.5, away)) * (1.0 - smoothstep(0.12, 0.45, perPixel));
  }

  float ring(float radius, float width) {
    float away = distance(vPosition.xz, uRing) - radius;
    return 1.0 - smoothstep(width - 0.5, width + 0.5, abs(away) / max(fwidth(away), 1e-6));
  }

  void main() {
    vec3 ground = surface(vPosition.xz);
    vec3 normal = normalize(vec3(-ground.x, 1.0, -ground.y));
    float height = clamp(ground.z / uRelief, 0.0, 1.0);
    float light = clamp(dot(normal, normalize(vec3(-0.6, 0.55, -0.5))), 0.0, 1.0);
    vec3 color = mix(uShade, uSlope, light * (0.35 + 0.65 * height));

    float level = (ground.z - uZeroLevel) / uContourStep;
    // Dead-level ground at a contour's own elevation would otherwise light up as one solid patch.
    float sloping = smoothstep(0.00002, 0.0002, 1.0 - normal.y);
    float minor = lines(level, 0.5) * (0.26 + 0.3 * height);
    float major = lines(level / 5.0, 0.8) * (0.6 + 0.4 * height);
    // Finer lines appear only once there is room for them.
    float fine = lines(level * 5.0, 0.4) * (1.0 - smoothstep(0.03, 0.1, fwidth(level * 5.0))) * 0.13;
    float toMajor = abs(fract(level / 5.0 - 0.5) - 0.5) / max(fwidth(level / 5.0), 1e-6);
    color += uLine * exp(-toMajor * 0.35) * 0.2 * sloping;
    color += uLine * max(max(minor, major), fine) * sloping;

    if (uRingRadius > 0.0) {
      float rings = max(ring(uRingRadius, 1.3), ring(uRingRadius * 1.7, 0.7) * 0.5);
      float glow = 1.0 - smoothstep(0.0, uRingRadius, distance(vPosition.xz, uRing));
      color = mix(color, vec3(1.0), max(rings * 0.9, glow * 0.07));
    }

    float haze = smoothstep(uHaze.x, uHaze.y, vDepth) * 0.72;
    color = mix(color, uBackground, max(haze, 1.0 - vSolid));
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`

export function createTerrain(field: Field, shared: Shared) {
  const { cols, rows, heights, mask, reachX, reachZ } = field
  const count = cols * rows
  const position = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    position[i * 3] = ((i % cols) / (cols - 1) - 0.5) * 2 * reachX
    position[i * 3 + 1] = heights[i]!
    position[i * 3 + 2] = (Math.floor(i / cols) / (rows - 1) - 0.5) * 2 * reachZ
  }
  const index: number[] = []
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < cols - 1; col++) {
      const a = row * cols + col
      const [b, c, d] = [a + 1, a + cols, a + cols + 1]
      if (mask[a] || mask[b] || mask[c] || mask[d]) index.push(a, c, b, b, c, d)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('solid', new BufferAttribute(mask, 1))
  geometry.setIndex(index)

  const texture = new DataTexture(heights, cols, rows, RedFormat, FloatType)
  texture.needsUpdate = true

  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      ...shared,
      uBackground: { value: new Color(BACKGROUND) },
      uShade: { value: new Color('#080d14') },
      uSlope: { value: new Color('#254256') },
      uLine: { value: new Color('#9bd3e6') },
      uHeights: { value: texture },
      uReach: { value: new Vector2(reachX, reachZ) },
      uZeroLevel: { value: field.zeroLevel },
      uContourStep: { value: field.contourStep },
      uRelief: { value: MAX_RELIEF },
      uRing: { value: new Vector2() },
      uRingRadius: { value: 0 },
    },
  })
  return {
    mesh: new Mesh(geometry, material),
    /** Draws the selection rings around a point, or none for radius 0. */
    setRing(x: number, z: number, radius: number) {
      material.uniforms.uRing!.value.set(x, z)
      material.uniforms.uRingRadius!.value = radius
    },
    dispose() {
      geometry.dispose()
      texture.dispose()
      material.dispose()
    },
  }
}
