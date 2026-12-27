// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  STORAGE_KEY,
  exportProgress,
  importProgress,
  loadProgress,
  saveProgress,
} from './progress'

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('progress storage', () => {
  it('round trips the done set', () => {
    expect(saveProgress(new Set(['sample-one', 'two']))).toBeNull()
    expect(loadProgress()).toEqual({ done: new Set(['sample-one', 'two']), problem: null })
  })

  it('starts empty when nothing is stored', () => {
    expect(loadProgress()).toEqual({ done: new Set(), problem: null })
  })

  it('reports corrupt JSON and starts empty', () => {
    localStorage.setItem(STORAGE_KEY, '{nope')
    expect(loadProgress()).toEqual({
      done: new Set(),
      problem: 'Saved progress could not be read, so it starts empty.',
    })
  })

  it('reports a stored object instead of an array', () => {
    localStorage.setItem(STORAGE_KEY, '{"a":1}')
    expect(loadProgress().problem).toBe('Saved progress could not be read, so it starts empty.')
    expect(loadProgress().done.size).toBe(0)
  })

  it('keeps only valid ids from a mixed array', () => {
    localStorage.setItem(STORAGE_KEY, '["a", 1, null, "b", "<b>"]')
    expect(loadProgress()).toEqual({ done: new Set(['a', 'b']), problem: null })
  })

  it('warns when reading storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(loadProgress()).toEqual({
      done: new Set(),
      problem:
        'This browser is blocking storage, so progress will be lost when you close the page. Export it to keep it.',
    })
  })

  it('returns a message when writing storage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    expect(saveProgress(new Set(['a']))).toBe(
      'Progress could not be saved in this browser. Export it to keep it.',
    )
  })
})

describe('progress export and import', () => {
  it('round trips through a sorted file', () => {
    const text = exportProgress(new Set(['b-2', 'a-1']))
    expect(JSON.parse(text)).toEqual({ game: 'botw', done: ['a-1', 'b-2'] })
    expect(importProgress(text)).toEqual(['a-1', 'b-2'])
  })

  it.each([
    ['not JSON', 'nope', 'That file is not valid JSON.'],
    ['null', 'null', 'That file is not a Breath of the Wild progress export.'],
    ['an array', '[]', 'That file is not a Breath of the Wild progress export.'],
    ['another game', '{"game":"other","done":[]}', 'That file is not a Breath of the Wild progress export.'],
    ['done not an array', '{"game":"botw","done":"a"}', 'That file is not a Breath of the Wild progress export.'],
    ['a number id', '{"game":"botw","done":[1]}', 'That file contains entries that are not place ids.'],
    ['an HTML id', '{"game":"botw","done":["<b>"]}', 'That file contains entries that are not place ids.'],
  ])('rejects %s', (_label, text, message) => {
    expect(() => importProgress(text)).toThrow(message)
  })
})
