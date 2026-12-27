import type { Label, Place } from '../types'

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

/** A pin's head on screen. */
export interface Head {
  x: number
  y: number
  radius: number
}

export interface Candidate {
  /** Which name this is, as an index the caller understands. */
  key: number
  text: string
  /** The point named, and how far the text must stay from it. */
  x: number
  y: number
  gap: number
  width: number
  height: number
  /** Lower goes first; names that already showed go before others of the same rank. */
  rank: number
  /** Essential names may cover a pin when there is no free spot; the rest are left out. */
  essential: boolean
  /** Names of places stand beside their pin, others sit on their point, and those of wide areas may drift. */
  sits: 'beside' | 'on' | 'near'
}

const PADDING = 3
const HEAD_MARGIN = 1

const overlaps = (a: Rect, b: Rect) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

const covers = (rect: Rect, { x, y, radius }: Head) => {
  const dx = x - Math.min(rect.right, Math.max(rect.left, x))
  const dy = y - Math.min(rect.bottom, Math.max(rect.top, y))
  return dx * dx + dy * dy < (radius + HEAD_MARGIN) ** 2
}

/** How far the name of a wide area may drift to find room, in pixels. */
const DRIFT = [22, 44]

function spots({ x, y, gap, width, height, sits }: Candidate): Rect[] {
  const at = (left: number, top: number) => ({ left, top, right: left + width, bottom: top + height })
  const middle = at(x - width / 2, y - height / 2)
  const below = at(x - width / 2, y + gap)
  const above = at(x - width / 2, y - gap - height)
  if (sits === 'near') {
    const around = DRIFT.flatMap((d) => [[0, d], [0, -d], [d, 0], [-d, 0], [d, d], [-d, d], [d, -d], [-d, -d]])
    return [middle, ...around.map(([dx, dy]) => at(x + dx! - width / 2, y + dy! - height / 2))]
  }
  if (sits === 'on') return [middle, below, above]
  return [at(x + gap, y - height / 2), at(x - gap - width, y - height / 2), above, below]
}

/**
 * Chooses which names to show and where. No two overlap, none leaves the view or enters a taken area,
 * and each name appears once. Returns the spot of each shown candidate by its key.
 */
export function layoutNames(
  candidates: Candidate[],
  heads: readonly Head[],
  taken: readonly Rect[],
  view: { width: number; height: number },
  wasShown: (key: number) => boolean,
  isHidden: (key: number) => boolean,
): Map<number, Rect> {
  const placed = new Map<number, Rect>()
  const texts = new Set<string>()
  const blocked = [...taken]
  const order = [...candidates].sort(
    (a, b) => a.rank - b.rank || Number(wasShown(b.key)) - Number(wasShown(a.key)) || a.key - b.key,
  )
  for (const candidate of order) {
    if (texts.has(candidate.text)) continue
    let best: Rect | null = null
    let fewest = Infinity
    for (const spot of spots(candidate)) {
      if (spot.left < 4 || spot.top < 4 || spot.right > view.width - 4 || spot.bottom > view.height - 4) continue
      if (blocked.some((rect) => overlaps(rect, spot))) continue
      const covered = heads.reduce((count, head) => count + Number(covers(spot, head)), 0)
      if (covered < fewest && (candidate.essential || !covered)) [best, fewest] = [spot, covered]
      if (!covered) break
    }
    if (!best || isHidden(candidate.key)) continue
    placed.set(candidate.key, best)
    texts.add(candidate.text)
    blocked.push({
      left: best.left - PADDING,
      top: best.top - PADDING,
      right: best.right + PADDING,
      bottom: best.bottom + PADDING,
    })
  }
  return placed
}

const SERIF = "'Iowan Old Style','Palatino Linotype',Palatino,'Book Antiqua',Georgia,serif"
const SANS = "'Avenir Next','Segoe UI',system-ui,sans-serif"

interface Style {
  rank: number
  /** Shown when the camera is nearer than this share of the overview's distance. */
  within: number
  css: string
}

const OVERVIEW = Infinity

/** Which names matter most is our own choice: by category or kind, never by place. */
function styleOf(spot: Place | Label): Style {
  if ('category' in spot) {
    switch (spot.category) {
      case 'dungeon':
        return { rank: 0, within: OVERVIEW, css: `font:700 1.0625em/1.18 ${SERIF};color:#33135f` }
      case 'settlement':
        return { rank: 1, within: OVERVIEW, css: `font:700 0.9375em/1.20 ${SERIF};color:#2b1712` }
      case 'tower':
      case 'stable':
        return { rank: 5, within: 0.6, css: `font:600 0.75em/1.25 ${SANS};color:#2c2a22` }
      case 'fountain':
      case 'landmark':
        return { rank: 7, within: 0.42, css: `font:500 0.75em/1.25 ${SANS};color:#2c2a22` }
      default:
        return { rank: 9, within: 0.26, css: `font:500 0.75em/1.25 ${SANS};color:#163f80` }
    }
  }
  if (/\bsea\b/i.test(spot.name)) {
    return { rank: 2, within: OVERVIEW, css: `font:italic 600 1em/1.25 ${SERIF};letter-spacing:.12em;color:#0f4054` }
  }
  // A one-word name stands for a whole area, so it gets wide capitals.
  if (spot.kind === 'other' && !spot.name.includes(' ')) {
    return {
      rank: 3,
      within: OVERVIEW,
      css: `font:600 0.8125em/1.31 ${SERIF};letter-spacing:.3em;text-transform:uppercase;color:#4b3a1c`,
    }
  }
  switch (spot.kind) {
    case 'peak':
      return { rank: 4, within: 0.75, css: `font:600 0.8125em/1.23 ${SERIF};color:#4a2f1c` }
    case 'forest':
      return { rank: 5, within: 0.75, css: `font:italic 600 0.8125em/1.23 ${SERIF};color:#1f4418` }
    case 'water':
      return { rank: 6, within: 0.6, css: `font:italic 600 0.8125em/1.23 ${SERIF};color:#0f4054` }
    case 'plain':
      return { rank: 6, within: 0.6, css: `font:italic 500 0.8125em/1.23 ${SERIF};color:#43380f` }
    default:
      return { rank: 8, within: 0.42, css: `font:500 0.8125em/1.23 ${SERIF};color:#3a3022` }
  }
}

/** The names as page elements over the map. They repeat what the list offers, so are not read out. */
export function createNames(root: HTMLElement, spotsOnMap: readonly (Place | Label)[], reduced: boolean) {
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText = 'position:absolute;inset:0;z-index:1;overflow:hidden;pointer-events:none;' +
    // A phone shows the same land in a third of the width.
    `font-size:${root.clientWidth < 500 ? 13.5 : 16}px`
  const halo = 'text-shadow:' + '0 0 2px #fdf6e3,'.repeat(4) + '0 0 5px #fdf6e3'
  const styles = spotsOnMap.map(styleOf)
  const elements = spotsOnMap.map((spot, i) => {
    const element = document.createElement('div')
    element.textContent = spot.name
    element.style.cssText =
      `position:absolute;left:0;top:0;white-space:nowrap;opacity:0;visibility:hidden;${halo};` +
      (reduced ? '' : 'transition:opacity 160ms ease-out;') +
      styles[i]!.css
    layer.append(element)
    return element
  })
  root.append(layer)
  // Measured together, before anything moves, so the page is laid out once.
  const sizes = elements.map((e) => ({ width: e.offsetWidth, height: e.offsetHeight }))
  let shown = new Map<number, Rect>()

  return {
    /** Whether a name belongs at this zoom: the camera's distance over the overview's. */
    fits: (i: number, zoom: number) => zoom < styles[i]!.within,
    candidate(i: number, x: number, y: number, radius: number): Candidate {
      const isPlace = 'category' in spotsOnMap[i]!
      return {
        key: i,
        text: spotsOnMap[i]!.name,
        x,
        y,
        gap: isPlace ? radius + 4 : 10,
        ...sizes[i]!,
        rank: styles[i]!.rank,
        essential: styles[i]!.rank < 2,
        sits: isPlace ? 'beside' : styles[i]!.rank < 4 ? 'near' : 'on',
      }
    },
    draw(
      candidates: Candidate[],
      heads: readonly Head[],
      taken: readonly Rect[],
      view: { width: number; height: number },
      isHidden: (i: number) => boolean,
    ) {
      const next = layoutNames(candidates, heads, taken, view, (i) => shown.has(i), isHidden)
      for (const i of shown.keys()) {
        if (next.has(i)) continue
        // At once, not faded: another name may already be taking the spot.
        elements[i]!.style.opacity = '0'
        elements[i]!.style.visibility = 'hidden'
      }
      for (const [i, { left, top }] of next) {
        const { style } = elements[i]!
        style.transform = `translate(${Math.round(left)}px,${Math.round(top)}px)`
        style.opacity = '1'
        style.visibility = 'visible'
      }
      shown = next
    },
  }
}
