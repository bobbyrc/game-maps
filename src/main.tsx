import { createRoot } from 'react-dom/client'
import places from '../data/botw/places.json'
import type { Place } from './types'
import { App } from './ui/App'
import { createWorld } from './world'

// The cast is safe: data/places.test.ts checks every record.
createRoot(document.getElementById('root')!).render(
  <App places={places as Place[]} createWorld={createWorld} />,
)
