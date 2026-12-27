import { expect, test } from 'vitest'
import { convert } from './import-botw'

const at = (X: number, Y: number, Z: number) => ({ Translate: { X, Y, Z } })
const names = { V: "Vee's Village", Oasis: 'Oasis', H: 'Stable', C: 'Castle', T: 'Tower', L: 'Lab', WeaponCureSpring: 'Spring', M: 'Mount', Flat: 'Flat', HyruleCastle_Room_1: 'Room' }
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
