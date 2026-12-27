import { useEffect, useRef } from 'react'
import type { CreateWorld, Place } from '../types'

interface Props {
  places: readonly Place[]
  createWorld: CreateWorld
}

// Placeholder: the explorer stream replaces this with search, filters, details and progress.
export function App({ places, createWorld }: Props) {
  const container = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const world = createWorld(container.current!, places, () => {})
    return () => world.dispose()
  }, [places, createWorld])

  return (
    <main>
      <h1>Game Maps</h1>
      <div ref={container} />
      <ul>
        {places.map((p) => (
          <li key={p.id}>{p.name}</li>
        ))}
      </ul>
    </main>
  )
}
