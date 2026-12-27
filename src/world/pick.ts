/** A pin as drawn: the centre of its head and its foot, in pixels. */
export interface ScreenPin {
  id: string
  x: number
  y: number
  footX: number
  footY: number
  radius: number
  /** Distance from the camera. */
  depth: number
}

/**
 * The pin under the pointer: the nearest to the camera among heads that contain it, otherwise the
 * closest head or stem within the tolerance.
 */
export function pickPin(
  pins: Iterable<ScreenPin>,
  x: number,
  y: number,
  tolerance: number,
  isHidden: (pin: ScreenPin) => boolean,
): string | null {
  const hits: { pin: ScreenPin; miss: number }[] = []
  for (const pin of pins) {
    const miss = Math.max(0, distanceToPin(pin, x, y))
    if (miss <= tolerance) hits.push({ pin, miss })
  }
  hits.sort((a, b) => a.miss - b.miss || a.pin.depth - b.pin.depth)
  return hits.find(({ pin }) => !isHidden(pin))?.pin.id ?? null
}

function distanceToPin(pin: ScreenPin, x: number, y: number): number {
  const head = Math.hypot(x - pin.x, y - pin.y) - pin.radius
  const dx = pin.footX - pin.x
  const dy = pin.footY - pin.y
  const along = ((x - pin.x) * dx + (y - pin.y) * dy) / (dx * dx + dy * dy || 1)
  const t = Math.min(1, Math.max(0, along))
  return Math.min(head, Math.hypot(x - pin.x - dx * t, y - pin.y - dy * t))
}
