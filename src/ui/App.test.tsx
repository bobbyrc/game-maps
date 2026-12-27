// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import type { Place } from '../types'
import { App } from './App'

test('lists places and disposes the world on unmount', () => {
  const places: Place[] = [
    { id: 'a', name: 'Place A', category: 'landmark', x: 0, y: 0, elevation: 0, source: 'sample' },
  ]
  const dispose = vi.fn()
  const createWorld = vi.fn(() => ({ setVisible() {}, setDone() {}, select() {}, dispose }))
  const { unmount } = render(<App places={places} createWorld={createWorld} />)
  expect(screen.getByText('Place A')).toBeTruthy()
  expect(createWorld).toHaveBeenCalledOnce()
  unmount()
  expect(dispose).toHaveBeenCalledOnce()
})
