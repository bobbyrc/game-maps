import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  FloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RGBAFormat,
  RedFormat,
  RepeatWrapping,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three'
import { BACKGROUND } from '../theme'
import type { Field } from './field'
import { fractal } from './noise'
import type { Shared } from './pins'

const vertexShader = /* glsl */ `
  varying vec3 vPosition;
  varying float vDepth;
  void main() {
    vPosition = position;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vDepth = -view.z;
    gl_Position = projectionMatrix * view;
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 uBackground;
  uniform vec3 uLight;
  uniform float uZeroLevel;
  uniform float uContourStep;
  uniform float uTop;
  uniform vec2 uHaze;
  uniform vec2 uRing;
  uniform float uRingRadius;
  uniform sampler2D uGround; // height, distance from the coast, lake, wood
  uniform sampler2D uPaint;
  uniform vec2 uReach;
  uniform vec3 uGrid; // where East 0, North 0 lies, and the length of 1,000 game units
  varying vec3 vPosition;
  varying float vDepth;

  const vec3 MEADOW = vec3(0.420, 0.560, 0.210);
  const vec3 GRASS = vec3(0.590, 0.660, 0.290);
  const vec3 DRY = vec3(0.790, 0.660, 0.360);
  const vec3 WOOD = vec3(0.225, 0.360, 0.130);
  const vec3 UPLAND = vec3(0.560, 0.480, 0.300);
  const vec3 ROCK = vec3(0.350, 0.310, 0.270);
  const vec3 SNOW = vec3(0.900, 0.930, 0.960);
  const vec3 SAND = vec3(0.860, 0.750, 0.480);
  const vec3 SHALLOWS = vec3(0.420, 0.720, 0.690);
  const vec3 INK = vec3(0.120, 0.150, 0.130);

  // The mesh is flat between grid points, which shows as kinks in the lines up close. So the height
  // (z) and slope (xy) are read here from a smooth cubic B-spline surface through the same grid.
  vec4 surface(vec2 at, out vec2 slope) {
    ivec2 last = textureSize(uGround, 0) - 1;
    vec2 cell = (at / uReach * 0.5 + 0.5) * vec2(last);
    vec2 base = floor(cell);
    vec2 t = cell - base;
    vec2 s = 1.0 - t;
    vec2 weight[4] = vec2[4](
      s * s * s / 6.0, (4.0 - 3.0 * t * t * (2.0 - t)) / 6.0,
      (4.0 - 3.0 * s * s * (2.0 - s)) / 6.0, t * t * t / 6.0);
    vec2 change[4] = vec2[4](
      -s * s / 2.0, t * (3.0 * t - 4.0) / 2.0, -s * (3.0 * s - 4.0) / 2.0, t * t / 2.0);
    vec4 sum = vec4(0.0);
    slope = vec2(0.0);
    for (int j = 0; j < 4; j++) {
      for (int i = 0; i < 4; i++) {
        vec4 g = texelFetch(uGround, clamp(ivec2(base) + ivec2(i, j) - 1, ivec2(0), last), 0);
        sum += g * weight[i].x * weight[j].y;
        slope += g.r * vec2(change[i].x * weight[j].y, weight[i].x * change[j].y);
      }
    }
    slope *= vec2(last) / (2.0 * uReach);
    return sum;
  }

  // A line of constant pixel width at every whole number, fading out where lines would merge.
  float lines(float value, float width) {
    float perPixel = max(fwidth(value), 1e-6);
    float away = abs(fract(value - 0.5) - 0.5) / perPixel;
    return (1.0 - smoothstep(width - 0.5, width + 0.5, away)) * (1.0 - smoothstep(0.12, 0.45, perPixel));
  }

  float paint(vec2 at, float size) { return texture2D(uPaint, at / size).r; }

  // Drawn at a fixed width in pixels where a distance reaches a value.
  float stroke(float away, float width) {
    return 1.0 - smoothstep(width - 0.5, width + 0.5, abs(away) / max(fwidth(away), 1e-6));
  }

  void main() {
    vec2 at = vPosition.xz;
    float brush = paint(at.yx, 47.0);
    vec2 grid = (at - uGrid.xy) / uGrid.z;
    float chart = max(lines(grid.x, 0.4), lines(grid.y, 0.4)) * 0.2;
    vec2 rim = abs(at / uReach);
    float dissolve = max(smoothstep(0.86, 0.99, max(rim.x, rim.y)), smoothstep(uHaze.x, uHaze.y, vDepth) * 0.45);

    // Most of the screen can be open sea, which needs only a rough depth. Nothing may return early
    // here: the line widths below compare neighbouring pixels.
    vec2 slope = vec2(0.0);
    vec4 ground = texelFetch(uGround, ivec2((at / uReach * 0.5 + 0.5) * vec2(textureSize(uGround, 0) - 1)), 0);
    if (ground.g > -24.0) ground = surface(at, slope);
    float shore = ground.g;
    // 0 to 1 blotches: broad washes, brush marks and paper grain.
    float wash = paint(at, 190.0);
    float grain = paint(at, 9.0);

    // Sea: shallows, then the old map-maker's lines that follow the coast.
    float offing = -shore + (brush - 0.5) * 2.4;
    vec3 sea = mix(SHALLOWS, uBackground, smoothstep(0.0, 13.0, offing));
    float echo = stroke(shore + 1.5, 0.45) * 0.5 + stroke(shore + 3.4, 0.4) * 0.34 + stroke(shore + 5.8, 0.4) * 0.2;
    sea = mix(sea, vec3(0.95), echo);
    sea = mix(sea, vec3(0.95), chart * smoothstep(5.0, 14.0, -shore));
    sea *= 0.94 + 0.12 * brush;

    // Land: colour from height, steepness and our own blotches.
    float high = ground.r / uTop;
    float steep = length(slope);
    float ragged = high + (brush - 0.5) * 0.16 + (grain - 0.5) * 0.05;
    vec3 land = mix(MEADOW, GRASS, smoothstep(0.3, 0.7, brush * 0.6 + wash * 0.4));
    land = mix(land, DRY, smoothstep(0.52, 0.72, wash + (brush - 0.5) * 0.3) * 0.85);
    land = mix(land, UPLAND, smoothstep(0.22, 0.46, ragged) * 0.8);
    land = mix(land, WOOD, ground.a * 0.62);
    land = mix(land, ROCK, max(smoothstep(0.5, 1.0, steep + (grain - 0.5) * 0.3), smoothstep(0.42, 0.62, ragged) * 0.6));
    land = mix(land, SNOW, smoothstep(0.55, 0.64, ragged - steep * 0.05));
    land = mix(land, SAND, 1.0 - smoothstep(0.5, 1.3, shore + (grain - 0.5) * 0.8));
    land *= (0.88 + 0.24 * grain) * (0.9 + 0.2 * paint(at.yx, 2.7));

    vec3 normal = normalize(vec3(-slope.x, 0.62, -slope.y));
    float light = dot(normal, uLight) / uLight.y;
    land *= mix(vec3(0.42, 0.48, 0.62), vec3(1.0), clamp(light, 0.0, 1.0));
    land += land * 0.35 * clamp(light - 1.0, 0.0, 1.0);

    float level = (ground.r - uZeroLevel) / uContourStep;
    float sloping = smoothstep(0.02, 0.12, steep);
    land = mix(land, INK, (lines(level, 0.4) * 0.1 + lines(level / 5.0, 0.55) * 0.16) * sloping);

    float lake = ground.b;
    float edge = max(fwidth(lake), 1e-6);
    float wet = smoothstep(-edge, edge, lake);
    vec3 fresh = mix(SHALLOWS, uBackground * 0.92, smoothstep(0.0, 1.6, lake));
    land = mix(land, fresh, wet);
    land = mix(land, INK, stroke(lake, 0.6) * 0.45);

    float coastEdge = max(fwidth(shore), 1e-6);
    vec3 color = mix(sea, land, smoothstep(-coastEdge, coastEdge, shore));
    color = mix(color, INK, stroke(shore, 0.8) * 0.6);

    if (uRingRadius > 0.0) {
      float away = distance(at, uRing);
      float inner = stroke(away - uRingRadius, 1.6);
      float halo = stroke(away - uRingRadius, 3.4);
      color = mix(color, vec3(1.0), (1.0 - smoothstep(0.0, uRingRadius, away)) * 0.25);
      color = mix(mix(color, INK * 0.4, halo * 0.75), vec3(1.0), inner);
    }

    // The far side pales, and the map's outer edge dissolves into plain sea.
    color = mix(color, uBackground, dissolve);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`

/** Seamless blotches for the shader to paint with. */
function paintTexture() {
  const size = 256
  const data = new Uint8Array(size * size)
  for (let i = 0; i < data.length; i++) {
    const [x, y] = [(i % size) / size, Math.floor(i / size) / size]
    // Blending the tile with its own neighbours makes opposite edges meet.
    const at = (dx: number, dy: number) => fractal((x - dx) * 7, (y - dy) * 7, 90, 5)
    const mixed = (at(0, 0) * (1 - x) + at(1, 0) * x) * (1 - y) + (at(0, 1) * (1 - x) + at(1, 1) * x) * y
    const evened = mixed / Math.sqrt(((1 - x) ** 2 + x ** 2) * ((1 - y) ** 2 + y ** 2))
    data[i] = 255 * Math.min(1, Math.max(0, 0.5 + evened * 0.95))
  }
  const texture = new DataTexture(data, size, size, RedFormat)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

export function createTerrain(field: Field, shared: Shared) {
  const { cols, rows, heights, shore, lake, wood, reachX, reachZ } = field
  const count = cols * rows
  const position = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    position[i * 3] = ((i % cols) / (cols - 1) - 0.5) * 2 * reachX
    position[i * 3 + 1] = heights[i]!
    position[i * 3 + 2] = (Math.floor(i / cols) / (rows - 1) - 0.5) * 2 * reachZ
  }
  const index = new Uint32Array((rows - 1) * (cols - 1) * 6)
  let next = 0
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < cols - 1; col++) {
      const a = row * cols + col
      const [b, c, d] = [a + 1, a + cols, a + cols + 1]
      index.set([a, c, b, b, c, d], next)
      next += 6
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setIndex(new BufferAttribute(index, 1))

  const grid = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) grid.set([heights[i]!, shore[i]!, lake[i]!, wood[i]!], i * 4)
  const ground = new DataTexture(grid, cols, rows, RGBAFormat, FloatType)
  ground.needsUpdate = true
  const paint = paintTexture()

  const origin = field.locate({ x: 0, y: 0 })
  const thousand = field.locate({ x: 1000, y: 0 }).x - origin.x
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      ...shared,
      uBackground: { value: new Color(BACKGROUND) },
      uGround: { value: ground },
      uPaint: { value: paint },
      uReach: { value: new Vector2(reachX, reachZ) },
      uGrid: { value: new Vector3(origin.x, origin.z, thousand) },
      uZeroLevel: { value: field.zeroLevel },
      uContourStep: { value: field.contourStep },
      uTop: { value: field.top },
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
      ground.dispose()
      paint.dispose()
      material.dispose()
    },
  }
}
