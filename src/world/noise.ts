// Our own repeatable randomness: the same place always gets the same hill, tree or bay.

/** 0 to 1, fixed for each set of inputs. */
export function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32
}

/** Smooth noise, -1 to 1, with features about one unit across. */
export function noise(x: number, y: number, seed = 0): number {
  const [ix, iy] = [Math.floor(x), Math.floor(y)]
  const [fx, fy] = [x - ix, y - iy]
  const [u, v] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)]
  const top = hash(ix, iy, seed) * (1 - u) + hash(ix + 1, iy, seed) * u
  const bottom = hash(ix, iy + 1, seed) * (1 - u) + hash(ix + 1, iy + 1, seed) * u
  return (top * (1 - v) + bottom * v) * 2 - 1
}

/** Noise with finer noise on top of it, still within -1 to 1. */
export function fractal(x: number, y: number, seed = 0, octaves = 4): number {
  let sum = 0
  let total = 0
  for (let i = 0, size = 1; i < octaves; i++, size /= 2) {
    // The offset keeps the grids of successive layers from lining up.
    sum += size * noise(x / size + i * 17.3, y / size - i * 9.1, seed + i)
    total += size
  }
  return sum / total
}
