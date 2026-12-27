import { expect, test } from 'vitest'
import { convert, convertLabels, kindOf } from './import-botw'

const at = (X: number, Y: number, Z: number) => ({ Translate: { X, Y, Z } })
const names = { V: "Vee's Village", Oasis: 'Oasis', H: 'Stable', C: 'Castle', T: 'Tower', L: 'Lab', WeaponCureSpring: 'Spring', M: 'Mount', Flat: 'Flat ', Clash: "Vee's Village", Trail: 'Ridge Trail', HyruleCastle_Room_1: 'Room', HyruleCastle_Room_2: 'Room' }
const file = () => ({
  markers: {
    Tower: [{ MessageID: 'T', ...at(1.234, 5, 0) }],
    Place: [
      { Icon: 'Village', MessageID: 'V', SaveFlag: 'V', ...at(10, -18, 20) },
      { Icon: 'CheckPoint', MessageID: 'Oasis', SaveFlag: 'O', ...at(0, 129, 1) },
      { Icon: 'Hatago', MessageID: 'H', ...at(0, 1, 1) },
      { Icon: 'Castle', MessageID: 'C', ...at(0, 1, 1) },
    ],
    Shop: [
      { Icon: 'ShopYorozu', SaveFlag: 'V', ...at(0, 7, 0) },
      { Icon: 'ShopYadoya', SaveFlag: 'VShopYadoya', ...at(0, 240, 0) },
      { Icon: 'ShopYadoya', SaveFlag: 'O', ...at(0, 200, 0) },
    ],
    Dungeon: [{ MessageID: 'D1', ...at(0, 1, -3) }],
    Labo: [{ MessageID: 'L', ...at(0, 1, 1) }],
    Location: [
      { MessageID: 'WeaponCureSpring', SaveFlag: 'S1', ...at(0, 1, 1) },
      { MessageID: 'WeaponCureSpring', SaveFlag: 'S2', ...at(0, 2, 1) },
      { MessageID: 'M', SaveFlag: 'M', ...at(0, 900, 1) },
      { MessageID: 'M', SaveFlag: 'M', ...at(0, 30, 1) },
      { MessageID: 'Flat', ...at(0, 0, 1) },
      { MessageID: 'Clash', ...at(3, 0, 20) },
      { MessageID: 'HyruleCastle_Room_2', ...at(0, 0, 1) },
      { MessageID: 'Trail', ...at(-2.5, 0, -4) },
      { MessageID: 'M', SaveFlag: 'M', ...at(0, 0, 1) },
      { MessageID: 'HyruleCastle_Room_1', SaveFlag: 'R', ...at(0, 5, 1) },
    ],
  },
})

test('applies the axis, height, category and filter rules', () => {
  const places = convert(file(), names, { D1: 'Shrine' })
  expect(places.map((p) => [p.id, p.category, p.x, p.y, p.elevation])).toEqual([
    ['tower', 'tower', 1.23, 0, 5],
    ['vees-village', 'settlement', 10, -20, 240],
    ['oasis', 'settlement', 0, -1, 129],
    ['stable', 'stable', 0, -1, 1],
    ['castle', 'dungeon', 0, -1, 1],
    ['shrine', 'shrine', 0, 3, 1],
    ['lab', 'landmark', 0, -1, 1],
    ['spring', 'fountain', 0, -1, 1],
    ['spring-2', 'fountain', 0, -1, 2],
    ['mount', 'landmark', 0, -1, 30],
  ])
})

test('rejects malformed input', () => {
  expect(() => convert({}, names, {})).toThrow('no Shop markers')
  expect(() => convert(file(), names, {})).toThrow('no name for D1')
  const bad = file()
  bad.markers.Tower[0]!.Translate.X = NaN
  expect(() => convert(bad, names, { D1: 'Shrine' })).toThrow('bad position')
})

test('zero-height locations become labels, not places', () => {
  const places = convert(file(), names, { D1: 'Shrine' })
  expect(places.some((p) => p.name === 'Flat')).toBe(false)
  const labels = convertLabels(file(), names, places)
  expect(labels).toEqual([
    { id: 'flat', name: 'Flat', x: 0, y: -1, kind: 'other' },
    { id: 'vees-village-2', name: "Vee's Village", x: 3, y: -20, kind: 'ruins' },
    { id: 'ridge-trail', name: 'Ridge Trail', x: -2.5, y: 4, kind: 'crossing' },
  ])
  for (const l of labels) expect(Object.keys(l)).toEqual(['id', 'name', 'x', 'y', 'kind'])
})

test('labels need a name', () => {
  expect(() => convertLabels(file(), { ...names, Flat: '' }, [])).toThrow('no name for Flat')
})

test('kindOf matches whole words in source order', () => {
  const cases: [string, string][] = [
    ['Lake of the Horse God', 'water'],
    ['Hylia Island', 'other'],
    ['Pikida Stonegrove', 'other'],
    ['Forest of Time', 'forest'],
    ['Hyrule Castle Moat', 'water'],
    ['Mount Drena', 'peak'],
    ['Hateno Village', 'ruins'],
    ['Great Plateau Bridge', 'crossing'],
    ['Dunes of Gerudo', 'plain'],
  ]
  for (const [name, kind] of cases) expect([name, kindOf(name)]).toEqual([name, kind])
})
