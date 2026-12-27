// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { CreateWorld, Label, Place, World } from '../types'
import { App } from './App'
import { STORAGE_KEY, importProgress } from './progress'

const places: Place[] = [
  { id: 'sample-harbour', name: 'Sample Harbour', category: 'settlement', x: 120, y: -40, elevation: 12, source: 'sample' },
  { id: 'sample-stable', name: 'Sample Stable', category: 'stable', x: -300, y: 500, elevation: 80, source: 'https://example.com/stable' },
  { id: 'emile-shrine', name: 'Émile Shrine', category: 'shrine', x: 0, y: 0, elevation: 5, source: 'sample' },
  { id: 'hollow-tower', name: 'Hollow Tower', category: 'tower', x: 1500, y: -2500, elevation: 300, source: 'https://example.com/tower' },
]

const labels: Label[] = [
  { id: 'lake-harbour', name: 'Sample Harbour Lake', x: 130, y: -60, kind: 'water' },
  { id: 'ridge-north', name: 'Long Ridge', x: 10, y: 20, kind: 'peak' },
  { id: 'ridge-south', name: 'Long Ridge', x: 30, y: 40, kind: 'peak' },
]

function setup(list: Place[] = places, extra: Label[] = []) {
  const world: World = { setVisible: vi.fn(), setDone: vi.fn(), select: vi.fn(), dispose: vi.fn() }
  const create = vi.fn<CreateWorld>(() => world)
  render(<App places={list} labels={extra} createWorld={create} />)
  return { world, create, input: screen.getByRole('combobox') as HTMLInputElement }
}

const option = (name: string) => screen.getByRole('option', { name: new RegExp(name) })

afterEach(() => {
  cleanup()
  localStorage.clear()
  history.replaceState(null, '', '/')
  vi.restoreAllMocks()
})

test('lists places and disposes the world on unmount', () => {
  const places: Place[] = [
    { id: 'a', name: 'Place A', category: 'landmark', x: 0, y: 0, elevation: 0, source: 'sample' },
  ]
  const dispose = vi.fn()
  const createWorld = vi.fn(() => ({ setVisible() {}, setDone() {}, select() {}, dispose }))
  const { unmount } = render(<App places={places} labels={[]} createWorld={createWorld} />)
  expect(screen.getByText('Place A')).toBeTruthy()
  expect(createWorld).toHaveBeenCalledOnce()
  unmount()
  expect(dispose).toHaveBeenCalledOnce()
})

test('search narrows the list and hides the rest on the map', () => {
  const { world, input } = setup()
  fireEvent.change(input, { target: { value: 'harbour' } })
  expect(screen.getAllByRole('option')).toHaveLength(1)
  expect(screen.getByText('1 place')).toBeTruthy()
  expect(world.setVisible).toHaveBeenLastCalledWith(new Set(['sample-harbour']))
})

test('search ignores case and accents', () => {
  const { input } = setup()
  fireEvent.change(input, { target: { value: 'EMILE' } })
  expect(option('Émile Shrine')).toBeTruthy()
  expect(screen.getAllByRole('option')).toHaveLength(1)
})

test('slash focuses the search', () => {
  const { input } = setup()
  fireEvent.keyDown(document.body, { key: '/' })
  expect(document.activeElement).toBe(input)
})

test('arrow keys and Enter select a place and focus its details', () => {
  const { world, input } = setup()
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  fireEvent.keyDown(input, { key: 'ArrowUp' })
  expect(input.getAttribute('aria-activedescendant')).toBe('result-emile-shrine')
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(world.select).toHaveBeenLastCalledWith('emile-shrine')
  expect(document.activeElement).toBe(document.getElementById('detail-name'))
})

test('Escape closes the details and returns focus to the search', () => {
  const { world, input } = setup()
  fireEvent.change(input, { target: { value: 'harbour' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(world.select).toHaveBeenLastCalledWith('sample-harbour')
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  expect(world.select).toHaveBeenLastCalledWith(null)
  expect(document.querySelector('.detail')).toBeNull()
  expect(document.activeElement).toBe(input)
})

test('Escape clears a non-empty query without closing anything', () => {
  const { input } = setup()
  fireEvent.change(input, { target: { value: 'harbour' } })
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(input.value).toBe('')
  expect(screen.getAllByRole('option')).toHaveLength(4)
})

test('category filter hides places, updates counts and aria-pressed', () => {
  const { world } = setup()
  const settlements = screen.getByRole('button', { name: 'Settlements, 0 of 1 done' })
  expect(settlements.getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(settlements)
  expect(settlements.getAttribute('aria-pressed')).toBe('false')
  expect(world.setVisible).toHaveBeenLastCalledWith(new Set(['emile-shrine', 'sample-stable', 'hollow-tower']))
  expect(screen.getByText('3 places')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Show all categories' }))
  expect(settlements.getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByText('4 places')).toBeTruthy()
})

test('only categories with places get a filter, with done counts', () => {
  const { input } = setup()
  expect(document.querySelectorAll('.filter')).toHaveLength(4)
  expect(screen.queryByRole('button', { name: /Korok/ })).toBeNull()
  fireEvent.change(input, { target: { value: 'emile' } })
  fireEvent.click(option('Émile Shrine'))
  fireEvent.click(screen.getByLabelText('Done'))
  expect(screen.getByRole('button', { name: 'Shrines, 1 of 1 done' })).toBeTruthy()
})

test('done checkbox saves progress and updates the map', () => {
  const { world } = setup()
  fireEvent.click(option('Sample Harbour'))
  fireEvent.click(screen.getByLabelText('Done'))
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual(['sample-harbour'])
  expect(world.setDone).toHaveBeenLastCalledWith(new Set(['sample-harbour']))
  expect(screen.getByText('1', { selector: 'strong' })).toBeTruthy()
})

test('corrupt storage still renders, shows an alert, and is not overwritten until a change', () => {
  localStorage.setItem(STORAGE_KEY, '{nope')
  setup()
  expect(screen.getByRole('alert').textContent).toContain('could not be read')
  expect(screen.getAllByRole('option')).toHaveLength(4)
  expect(localStorage.getItem(STORAGE_KEY)).toBe('{nope')
  fireEvent.click(option('Sample Harbour'))
  fireEvent.click(screen.getByLabelText('Done'))
  expect(localStorage.getItem(STORAGE_KEY)).toBe('["sample-harbour"]')
})

test('unavailable storage shows a warning and the app still works', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  setup()
  expect(screen.getByRole('alert').textContent).toContain('blocking storage')
  expect(screen.getAllByRole('option')).toHaveLength(4)
})

test('importing a valid file merges it with existing progress', async () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(['sample-harbour']))
  setup()
  const file = new File([JSON.stringify({ game: 'botw', done: ['hollow-tower', 'sample-harbour'] })], 'p.json')
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } })
  expect(await screen.findByText('Imported 2 places, 1 new.')).toBeTruthy()
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).sort()).toEqual(['hollow-tower', 'sample-harbour'])
})

test('importing an invalid file shows the reason and keeps progress', async () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(['sample-harbour']))
  setup()
  const file = new File([JSON.stringify({ game: 'botw', done: ['Not An Id'] })], 'p.json')
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } })
  expect(await screen.findByText('That file contains entries that are not place ids.')).toBeTruthy()
  expect(localStorage.getItem(STORAGE_KEY)).toBe('["sample-harbour"]')
})

test('URL restores the selected place, hidden category and query', () => {
  history.replaceState(null, '', '/?place=hollow-tower&hide=settlement&q=tower')
  const { world, input } = setup()
  expect(input.value).toBe('tower')
  expect(world.select).toHaveBeenLastCalledWith('hollow-tower')
  expect(world.setVisible).toHaveBeenLastCalledWith(new Set(['hollow-tower']))
  expect(screen.getByRole('button', { name: /Settlements/ }).getAttribute('aria-pressed')).toBe('false')
  expect(document.getElementById('detail-name')?.textContent).toBe('Hollow Tower')
})

test('an unknown place id in the URL is ignored', () => {
  history.replaceState(null, '', '/?place=nowhere')
  const { world } = setup()
  expect(world.select).toHaveBeenLastCalledWith(null)
  expect(document.querySelector('.detail')).toBeNull()
})

test('the URL follows state changes', async () => {
  const { input } = setup()
  fireEvent.change(input, { target: { value: 'harbour' } })
  await waitFor(() => expect(location.search).toBe('?q=harbour'))
})

test('the 3D view is created once across state changes', () => {
  const { create, input } = setup()
  fireEvent.change(input, { target: { value: 's' } })
  fireEvent.click(option('Sample Harbour'))
  fireEvent.click(screen.getByLabelText('Done'))
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  fireEvent.click(screen.getByRole('button', { name: /Settlements/ }))
  expect(create).toHaveBeenCalledOnce()
})

test('a failing 3D view still shows the list and an alert', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const create = vi.fn<CreateWorld>(() => {
    throw new Error('no WebGL')
  })
  render(<App places={places} labels={[]} createWorld={create} />)
  expect(screen.getByRole('alert').textContent).toContain('The 3D map could not start')
  expect(screen.getAllByRole('option')).toHaveLength(4)
})

test('a click on the map selects a place, and null clears the selection', () => {
  const { world, create } = setup()
  const onSelect = create.mock.calls[0]![3]
  act(() => onSelect('hollow-tower'))
  expect(world.select).toHaveBeenLastCalledWith('hollow-tower')
  expect(document.querySelector('.detail')).toBeTruthy()
  act(() => onSelect(null))
  expect(world.select).toHaveBeenLastCalledWith(null)
  expect(document.querySelector('.detail')).toBeNull()
})

test('details show no source, link or objmap text', () => {
  setup()
  fireEvent.click(option('Hollow Tower'))
  const detail = document.querySelector('.detail')!
  expect(detail.querySelector('a')).toBeNull()
  expect(detail.textContent).not.toMatch(/Source|example\.com|objmap/i)
})

test('labels stay out of the list and the count until a query matches them', () => {
  setup(places, labels)
  expect(screen.getAllByRole('option')).toHaveLength(4)
  expect(screen.getByText('4 places')).toBeTruthy()
  expect(screen.queryByRole('option', { name: /Long Ridge/ })).toBeNull()
})

test('a query lists a place and a label, with both counts in the status', () => {
  const { input } = setup(places, labels)
  fireEvent.change(input, { target: { value: 'harbour' } })
  expect(option('Sample Harbour Lake')).toBeTruthy()
  expect(screen.getByText('1 place, 1 name')).toBeTruthy()
  expect(screen.getByText('Water, name only')).toBeTruthy()
})

test('repeated label names give one row, while the map shows every match', () => {
  const { world, input } = setup(places, labels)
  fireEvent.change(input, { target: { value: 'long ridge' } })
  expect(screen.getAllByRole('option')).toHaveLength(1)
  expect(screen.getByText('0 places, 1 name')).toBeTruthy()
  expect(world.setVisible).toHaveBeenLastCalledWith(new Set(['ridge-north', 'ridge-south']))
})

test('choosing a label selects it with no Done box, no height and no change to the tally', () => {
  const { world, input } = setup(places, labels)
  fireEvent.change(input, { target: { value: 'lake' } })
  fireEvent.click(option('Sample Harbour Lake'))
  expect(world.select).toHaveBeenLastCalledWith('lake-harbour')
  expect(screen.queryByLabelText('Done')).toBeNull()
  expect(screen.queryByText('Height')).toBeNull()
  expect(screen.getByText('Name only. There is nothing to check off here.')).toBeTruthy()
  expect(document.querySelector('.tally')!.textContent).toContain('of 4')
})

test('?place= restores a selected label', () => {
  history.replaceState(null, '', '/?place=lake-harbour')
  const { world } = setup(places, labels)
  expect(world.select).toHaveBeenLastCalledWith('lake-harbour')
  expect(document.getElementById('detail-name')?.textContent).toBe('Sample Harbour Lake')
})

test('hiding every category still finds labels by query', () => {
  const { input } = setup(places, labels)
  for (const c of ['Settlements', 'Stables', 'Shrines', 'Towers']) {
    fireEvent.click(screen.getByRole('button', { name: new RegExp(c) }))
  }
  fireEvent.change(input, { target: { value: 'lake' } })
  expect(option('Sample Harbour Lake')).toBeTruthy()
  expect(screen.getByText('0 places, 1 name')).toBeTruthy()
})

test('copy link writes the place URL to the clipboard', async () => {
  const writeText = vi.fn(() => Promise.resolve())
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  setup()
  fireEvent.click(option('Émile Shrine'))
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
  expect(await screen.findByRole('button', { name: 'Link copied' })).toBeTruthy()
  expect(writeText).toHaveBeenCalledWith(`${location.origin}/?place=emile-shrine`)
})

test('a blocked clipboard shows the link to copy by hand', async () => {
  const writeText = vi.fn(() => Promise.reject(new Error('denied')))
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  setup()
  fireEvent.click(option('Émile Shrine'))
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
  expect(await screen.findByDisplayValue(`${location.origin}/?place=emile-shrine`)).toBeTruthy()
})

test('details show East, North and Height as plain signed numbers', () => {
  setup([
    { id: 'fractional-peak', name: 'Fractional Peak', category: 'landmark', x: -12.6, y: 3.4, elevation: -0.2, source: 'sample' },
  ])
  fireEvent.click(option('Fractional Peak'))
  const values = [...document.querySelectorAll('.detail dd')].map((dd) => dd.textContent)
  expect(values.slice(0, 3)).toEqual(['-13', '3', '0'])
  expect(document.querySelector('.detail')!.textContent).not.toContain(' m')
  expect([...document.querySelectorAll('.detail dt')].map((dt) => dt.textContent)).toContain('Height')
})

test('slash focuses the search while the Done checkbox has focus', () => {
  const { input } = setup()
  fireEvent.click(option('Sample Harbour'))
  const done = screen.getByLabelText('Done')
  done.focus()
  fireEvent.keyDown(done, { key: '/' })
  expect(document.activeElement).toBe(input)
})

test('import counts duplicates once, reports unknown ids and keeps them', async () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(['sample-harbour']))
  setup()
  const text = JSON.stringify({ game: 'botw', done: ['hollow-tower', 'hollow-tower', 'ghost-place'] })
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [new File([text], 'p.json')] },
  })
  expect(await screen.findByText('Imported 1 place, 1 new. 1 not on this map.')).toBeTruthy()
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).sort()).toEqual(['ghost-place', 'hollow-tower', 'sample-harbour'])
})

test('export downloads the done ids as a valid progress file', async () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(['sample-harbour']))
  const createObjectURL = vi.fn((_blob: Blob) => 'blob:progress')
  const revokeObjectURL = vi.fn((_url: string) => {})
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const original = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL }
  Object.assign(URL, { createObjectURL, revokeObjectURL })
  try {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Export progress' }))
    const blob = createObjectURL.mock.calls[0]![0]
    expect(blob.type).toBe('application/json')
    expect(importProgress(await blob.text())).toEqual(['sample-harbour'])
    expect(click).toHaveBeenCalledOnce()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:progress')
  } finally {
    Object.assign(URL, original)
  }
})

test('Show all categories keeps keyboard focus in the list', () => {
  setup()
  fireEvent.click(screen.getByRole('button', { name: /Settlements/ }))
  const showAll = screen.getByRole('button', { name: 'Show all categories' })
  showAll.focus()
  fireEvent.click(showAll)
  expect(document.activeElement).toBe(document.getElementById('results'))
})

test('Clear search in the empty state returns focus to the search', () => {
  const { input } = setup()
  fireEvent.change(input, { target: { value: 'zzz' } })
  const clear = document.querySelector<HTMLButtonElement>('.empty .text-button')!
  clear.focus()
  fireEvent.click(clear)
  expect(input.value).toBe('')
  expect(document.activeElement).toBe(input)
})

test('Show on map reveals the place and focuses its details', () => {
  setup()
  fireEvent.click(option('Hollow Tower'))
  fireEvent.click(screen.getByRole('button', { name: /Towers/ }))
  const show = screen.getByRole('button', { name: 'Show on map' })
  show.focus()
  fireEvent.click(show)
  expect(document.activeElement).toBe(document.getElementById('detail-name'))
  expect(screen.queryByRole('button', { name: 'Show on map' })).toBeNull()
})
