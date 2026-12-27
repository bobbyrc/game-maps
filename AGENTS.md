# game-maps

- Artwork, terrain, icons and descriptions are original. Never add, trace or imitate Nintendo map
  images, characters, logos or icons, and never copy another map site's text, art or database.
- The terrain is an abstract relief chart of our own design. Do not model recognisable in-game
  buildings, creatures, items or scenery.
- Location data is facts only (name, category, coordinates), each with a `source` URL. It may be
  derived from the game's files, but only through a public community project the user has approved;
  `data/botw/SOURCES.md` records its terms. Never unpack game files or invent coordinates for a real
  place.
- `src/types.ts`, `src/url.ts` and `src/theme.ts` are shared interfaces, and `package.json` is the
  shared dependency list: do not change them inside a stream; ask the coordinator.
- Before calling work done: `npm test && npm run build`.
