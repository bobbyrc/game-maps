import { expect, test } from 'vitest'
import { formatView, parseView, type ViewState } from './url'

test('view state survives a round trip through the URL', () => {
  const view: ViewState = { place: 'sample-a', hidden: ['shrine', 'korok'], query: 'a & b' }
  expect(parseView(formatView(view))).toEqual(view)
})

test('empty and unknown values fall back to defaults', () => {
  const empty = { place: null, hidden: [], query: '' }
  expect(parseView('?place=&hide=nope')).toEqual(empty)
  expect(formatView(empty)).toBe('')
})
