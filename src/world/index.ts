import { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { BACKGROUND } from '../theme'
import type { CreateWorld } from '../types'
import { createField, isHidden } from './field'
import { createNames, type Rect } from './names'
import { pickPin, type ScreenPin } from './pick'
import { STEM, createPins, createShared } from './pins'
import { createScenery } from './scenery'
import { createTerrain } from './terrain'
import {
  FIELD_OF_VIEW,
  MAX_POLAR,
  MIN_DISTANCE,
  cameraPosition,
  closeUp,
  floorAt,
  flyBetween,
  overview,
  poseOf,
  strayed,
  unitsPerPixel,
  type Pose,
} from './view'

const FLIGHT_MS = 1300
const OPENING_MS = 2200
const CLICK_SLOP = 5
const TOUCH_SLOP = 12

export const createWorld: CreateWorld = (container, places, labels, onSelect) => {
  const root = document.createElement('div')
  root.style.cssText = `position:relative;width:100%;height:100%;overflow:hidden;background:${BACKGROUND}`
  container.append(root)

  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ antialias: true })
  } catch {
    root.style.cssText += ';display:grid;place-items:center;color:#1d2a30;font:16px/1.5 system-ui'
    const message = document.createElement('p')
    message.style.cssText = 'max-width:36ch;margin:24px;text-align:center'
    message.textContent =
      'The 3D map cannot be shown because WebGL is unavailable. Turn on hardware acceleration or try another browser.'
    root.append(message)
    return { setVisible() {}, setDone() {}, select() {}, dispose: () => root.remove() }
  }

  const canvas = renderer.domElement
  canvas.tabIndex = 0
  canvas.setAttribute('role', 'application')
  canvas.setAttribute(
    'aria-label',
    '3D map. Arrow keys move, Shift and arrow keys turn, plus and minus zoom.',
  )
  canvas.style.cssText = 'display:block;width:100%;height:100%;outline-offset:-3px'
  root.append(canvas)
  renderer.setClearColor(BACKGROUND)

  const field = createField(places, labels)
  /** Places first, so an index below places.length has a pin and any other is only a name. */
  const spots = [...places, ...labels]
  const feet = spots.map(field.locate)
  const indexOf = new Map(spots.map((s, i) => [s.id, i]))
  const shared = createShared()
  const terrain = createTerrain(field, shared)
  const pinFeet = feet.slice(0, places.length)
  const scenery = createScenery(field, pinFeet, labels, shared)
  const pins = createPins(places, pinFeet, shared)
  const scene = new Scene().add(terrain.mesh, scenery.group, pins.mesh)
  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 4000)

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const controls = new MapControls(camera, canvas)
  const names = createNames(root, spots, reducedMotion.matches)
  controls.minDistance = MIN_DISTANCE
  controls.maxPolarAngle = MAX_POLAR
  controls.dampingFactor = 0.12
  controls.zoomToCursor = true
  controls.keyPanSpeed = 40
  controls.keyRotateSpeed = 12
  controls.listenToKeyEvents(canvas)

  let visible: ReadonlySet<string> | null = null
  let done: ReadonlySet<string> = new Set()
  let selected = -1
  let hovered = -1
  let width = 0
  let height = 0
  let frame = 0
  let dragging = false
  /** Until the user or a selection moves the camera, a resize fits the whole chart again. */
  let atHome = true
  let flight: { from: Pose; to: Pose; start: number; duration: number } | null = null

  const label = () => {
    const element = document.createElement('div')
    element.style.cssText =
      'position:absolute;left:0;top:0;z-index:2;display:none;max-width:min(240px,80%);padding:4px 8px;' +
      'border-radius:4px;background:#22303a;color:#fdf6e3;font:600 14px/1.4 "Avenir Next","Segoe UI",system-ui;' +
      'pointer-events:none;overflow-wrap:anywhere;width:max-content'
    // The page already gives the name in its list and details.
    element.setAttribute('aria-hidden', 'true')
    root.append(element)
    return element
  }
  const hoverLabel = label()
  const selectedLabel = label()
  selectedLabel.style.boxShadow = '0 0 0 2px #fdf6e3'

  const invalidate = () => {
    if (!frame && width && height) frame = requestAnimationFrame(render)
  }

  // --- Camera ---

  const currentPose = () => poseOf(camera.position, controls.target)
  const applyPose = (pose: Pose) => {
    const { x, y, z } = cameraPosition(pose)
    camera.position.set(x, y, z)
    controls.target.set(pose.target.x, pose.target.y, pose.target.z)
    camera.lookAt(controls.target)
  }
  // A place can be selected before the container has a size, and a flight needs a real start.
  applyPose(overview(field, 1))

  const flyTo = (to: Pose, duration = FLIGHT_MS) => {
    setHovered(-1)
    // Without damping, update() spends whatever is left of an earlier drag at once.
    const from = currentPose()
    controls.enableDamping = false
    controls.update()
    applyPose(from)
    flight = reducedMotion.matches ? null : { from, to, start: performance.now(), duration }
    if (!flight) applyPose(to)
    invalidate()
  }
  const interrupt = () => {
    flight = null
    setHovered(-1)
  }

  const keepAboveGround = () => {
    const floor = floorAt(field, camera.position.x, camera.position.z)
    if (camera.position.y >= floor) return
    camera.position.y = floor
    camera.lookAt(controls.target)
  }

  /** Keeps the look-at point on the chart and the camera above ground. True if still settling. */
  const holdInBounds = (): boolean => {
    const { target } = controls
    const away = strayed(field, target)
    target.x -= away.x
    target.z -= away.z
    camera.position.x -= away.x
    camera.position.z -= away.z
    // The look-at point rides on the relief, but not mid-drag, where it would fight the pointer.
    const rise = field.heightAt(target.x, target.z) - target.y
    const settling = !dragging && Math.abs(rise) > 0.01
    if (settling) {
      const step = reducedMotion.matches ? rise : rise * 0.15
      target.y += step
      camera.position.y += step
    }
    keepAboveGround()
    return settling
  }

  // --- Drawing ---

  const projected = new Vector3()
  let homeDistance = 1
  /** The pin as it appears on screen, or null when it is behind the camera. */
  const project = (i: number): ScreenPin | null => {
    const foot = feet[i]!
    const depth = -projected.set(foot.x, foot.y, foot.z).applyMatrix4(camera.matrixWorldInverse).z
    if (depth < camera.near) return null
    const radius = pins.radiusAt(i, depth)
    const toScreen = (y: number) => {
      projected.set(foot.x, y, foot.z).project(camera)
      return [((projected.x + 1) / 2) * width, ((1 - projected.y) / 2) * height] as const
    }
    const [footX, footY] = toScreen(foot.y)
    if (i >= places.length) return { id: spots[i]!.id, x: footX, y: footY, footX, footY, radius: 0, depth }
    const [x, y] = toScreen(foot.y + STEM * radius)
    const pixels = radius / (depth * unitsPerPixel(height))
    return { id: spots[i]!.id, x, y, footX, footY, radius: pixels, depth }
  }

  /** Returns the area the label takes up, if it is in view. */
  const placeLabel = (element: HTMLElement, i: number): Rect[] => {
    const pin = i < 0 ? null : project(i)
    const inView = pin && pin.x > 0 && pin.x < width && pin.y > 0 && pin.y < height
    element.style.display = inView ? 'block' : 'none'
    if (!inView) return []
    if (element.textContent !== spots[i]!.name) element.textContent = spots[i]!.name
    const { offsetWidth, offsetHeight } = element
    const left = Math.max(8, Math.min(width - offsetWidth - 8, pin.x - offsetWidth / 2))
    const above = pin.y - pin.radius - offsetHeight - 8
    const top = above < 8 ? pin.y + pin.radius + 8 : above
    element.style.transform = `translate(${Math.round(left)}px,${Math.round(top)}px)`
    return [{ left: left - 4, top: top - 4, right: left + offsetWidth + 4, bottom: top + offsetHeight + 4 }]
  }

  const drawNames = (taken: Rect[]) => {
    const zoom = controls.getDistance() / homeDistance
    const inView = ({ x, y }: ScreenPin) => x > -20 && x < width + 20 && y > -20 && y < height + 20
    const heads: ScreenPin[] = []
    const candidates = spots.flatMap((_, i) => {
      if (!isShown(i)) return []
      const pin = project(i)
      if (!pin || !inView(pin)) return []
      if (i < places.length) heads.push(pin)
      if (i === selected || i === hovered || !names.fits(i, zoom)) return []
      return names.candidate(i, pin.x, pin.y, pin.radius)
    })
    names.draw(candidates, heads, taken, { width, height }, (i) => {
      const { x, y, z } = feet[i]!
      return isHidden(field, camera.position, { x, y: y + 1, z })
    })
  }

  function render(now: number) {
    frame = 0
    let moving = true
    if (flight) {
      const progress = Math.min(1, Math.max(0, (now - flight.start) / flight.duration))
      applyPose(flyBetween(flight.from, flight.to, progress))
      if (progress === 1) flight = null
      keepAboveGround()
    } else {
      controls.enableDamping = !reducedMotion.matches
      moving = controls.update()
      moving = holdInBounds() || moving
    }
    camera.updateMatrixWorld()

    const distance = controls.getDistance()
    shared.uHaze.value.set(distance * 1.05, distance * 1.05 + field.halfZ * 2.4)
    if (selected >= 0) {
      const { x, y, z } = feet[selected]!
      const depth = camera.position.distanceTo(projected.set(x, y, z))
      terrain.setRing(x, z, pins.radiusAt(selected, depth) * 1.7)
    } else {
      terrain.setRing(0, 0, 0)
    }
    renderer.render(scene, camera)
    drawNames([
      ...placeLabel(selectedLabel, selected),
      ...placeLabel(hoverLabel, hovered === selected ? -1 : hovered),
    ])
    if (moving) invalidate()
  }

  const isShown = (i: number) => i === selected || !visible || visible.has(spots[i]!.id)
  const refreshPins = () => {
    pins.update(isShown, (i) => done.has(places[i]!.id), selected)
    if (hovered >= 0 && !isShown(hovered)) setHovered(-1)
    invalidate()
  }

  function setHovered(i: number) {
    if (i === hovered) return
    hovered = i
    canvas.style.cursor = i < 0 ? '' : 'pointer'
    invalidate()
  }

  const resize = () => {
    width = root.clientWidth
    height = root.clientHeight
    if (!width || !height) return
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    // Pins shrink as they get more crowded, within limits that stay readable and clickable.
    const home = overview(field, camera.aspect)
    const gap = field.spacing / (home.distance * unitsPerPixel(height))
    const pixels = Math.min(8, Math.max(4.6, gap * 0.2))
    pins.setSize(Math.min(0.6, field.spacing * 0.09), pixels * unitsPerPixel(height))
    homeDistance = home.distance
    controls.maxDistance = home.distance * 1.25
    if (atHome) {
      if (flight) flight.to = home
      else applyPose(home)
    }
    // Drawing now, not next frame, avoids a blank flash: resizing clears the canvas.
    cancelAnimationFrame(frame)
    render(performance.now())
  }

  // --- Input ---

  const pick = (event: PointerEvent): number => {
    const box = canvas.getBoundingClientRect()
    const candidates = places.flatMap((_, i) => (isShown(i) && project(i)) || [])
    const id = pickPin(
      candidates,
      event.clientX - box.left,
      event.clientY - box.top,
      event.pointerType === 'mouse' ? 4 : 14,
      (pin) => {
        const foot = feet[indexOf.get(pin.id)!]!
        const lift = STEM * pins.radiusAt(indexOf.get(pin.id)!, pin.depth)
        return isHidden(field, camera.position, { ...foot, y: foot.y + lift })
      },
    )
    return id === null ? -1 : indexOf.get(id)!
  }

  let press: { pointer: number; x: number; y: number } | null = null
  const listeners = new AbortController()
  const on = <K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (event: HTMLElementEventMap[K]) => void,
  ) => canvas.addEventListener(type, listener, { signal: listeners.signal })

  on('pointerdown', (event) => {
    // A second finger makes it a gesture, not a click.
    press = event.isPrimary && event.button === 0
      ? { pointer: event.pointerId, x: event.clientX, y: event.clientY }
      : null
  })
  on('pointermove', (event) => {
    const slop = event.pointerType === 'mouse' ? CLICK_SLOP : TOUCH_SLOP
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > slop) press = null
    if (dragging && !press) atHome = false
    if (event.pointerType === 'mouse') setHovered(event.buttons ? -1 : pick(event))
  })
  on('pointerup', (event) => {
    if (press?.pointer !== event.pointerId) return
    press = null
    const i = pick(event)
    onSelect(i < 0 ? null : places[i]!.id)
  })
  on('wheel', () => (atHome = false))
  on('pointercancel', () => (press = null))
  on('pointerleave', () => setHovered(-1))
  on('keydown', (event) => {
    if (event.key.startsWith('Arrow')) {
      interrupt()
      atHome = false
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if ('+='.includes(event.key)) zoom(0.8)
    if ('-_'.includes(event.key)) zoom(1.25)
  })
  const zoom = (factor: number) => {
    interrupt()
    atHome = false
    controls.dollyIn(factor) // also zooms out, for a factor above 1
  }
  canvas.addEventListener('webglcontextrestored', invalidate, { signal: listeners.signal })

  controls.addEventListener('change', invalidate)
  controls.addEventListener('start', () => {
    dragging = true
    interrupt()
  })
  controls.addEventListener('end', () => {
    dragging = false
    invalidate()
  })

  const observer = new ResizeObserver(resize)
  observer.observe(root)
  resize()
  if (!reducedMotion.matches && width && height) {
    const home = overview(field, camera.aspect)
    applyPose({ ...home, distance: controls.maxDistance, polar: 0.3, azimuth: home.azimuth - 0.7 })
    flyTo(home, OPENING_MS)
  }

  return {
    setVisible(ids) {
      visible = ids
      refreshPins()
    },
    setDone(ids) {
      done = ids
      refreshPins()
    },
    select(id) {
      const next = id === null ? -1 : (indexOf.get(id) ?? -1)
      if (next >= 0) {
        atHome = false
        flyTo(closeUp(field, feet[next]!, currentPose()))
      } else if (selected >= 0) {
        flight = null
      }
      selected = next
      refreshPins()
    },
    dispose() {
      cancelAnimationFrame(frame)
      observer.disconnect()
      listeners.abort()
      controls.dispose()
      terrain.dispose()
      scenery.dispose()
      pins.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      root.remove()
    },
  }
}
