import { describe, expect, it } from 'vitest'
import type { Category, Place } from '../types'
import { searchPlaces } from './search'

function place(id: string, name: string, category: Category = 'shrine'): Place {
  return { id, name, category, x: 0, y: 0, elevation: 0, source: 'sample' }
}

const places = [
  place('dune-sample', 'Dune Sample', 'settlement'),
  place('harbour-sample', 'Sample Harbour', 'settlement'),
  place('cafe-accent', 'Sample Café', 'shrine'),
  place('cafe-plain', 'Sample Cafe', 'stable'),
  place('hero-curly', 'Sample Hero’s Hill', 'tower'),
  place('hero-straight', "Sample Hero's Rest", 'tower'),
]

const ids = (found: Place[]) => found.map((p) => p.id).sort()

describe('searchPlaces', () => {
  it('ignores case', () => {
    expect(ids(searchPlaces(places, [], 'SAMPLE HARBOUR'))).toEqual(['harbour-sample'])
  })

  it('matches accents in either direction', () => {
    expect(ids(searchPlaces(places, [], 'cafe'))).toEqual(['cafe-accent', 'cafe-plain'])
    expect(ids(searchPlaces(places, [], 'CAFÉ'))).toEqual(['cafe-accent', 'cafe-plain'])
  })

  it('treats straight and curly apostrophes as equal', () => {
    expect(ids(searchPlaces(places, [], "hero's"))).toEqual(['hero-curly', 'hero-straight'])
    expect(ids(searchPlaces(places, [], 'hero’s'))).toEqual(['hero-curly', 'hero-straight'])
  })

  it('trims surrounding whitespace', () => {
    expect(ids(searchPlaces(places, [], '   harbour  '))).toEqual(['harbour-sample'])
  })

  it('leaves out hidden categories', () => {
    expect(ids(searchPlaces(places, ['shrine'], 'cafe'))).toEqual(['cafe-plain'])
  })

  it('lists prefix matches before other matches', () => {
    const found = searchPlaces(
      [place('dune', 'Dune Sample'), place('harbour', 'Sample Harbour')],
      [],
      'sam',
    )
    expect(found.map((p) => p.id)).toEqual(['harbour', 'dune'])
  })

  it('does not mutate the input array', () => {
    const input = [place('b', 'Bravo'), place('a', 'Alpha')]
    searchPlaces(input, [], '')
    expect(input.map((p) => p.id)).toEqual(['b', 'a'])
  })
})
