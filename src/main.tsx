import { createRoot } from 'react-dom/client'
import labels from '../data/botw/labels.json'
import places from '../data/botw/places.json'
import type { Label, Place } from './types'
import { App } from './ui/App'
import { createWorld } from './world'

// The casts are safe: the data tests check every record.
createRoot(document.getElementById('root')!).render(
  <App places={places as Place[]} labels={labels as Label[]} createWorld={createWorld} />,
)
