# Sources for Breath of the Wild places

**The positions, heights and place names here are derived from Nintendo's game data.** They were read
from a public community project, not measured by us and not unpacked by us. We keep facts only: name,
category, position, height and source URL. No descriptions, trial titles, images, icons or code were
copied. This project is unofficial and not affiliated with Nintendo.

## Source and credit

Credit: the [objmap](https://github.com/zeldamods/objmap) project by zeldamods.

| File (under `https://objmap.zeldamods.org/game_files/`) | Used for | SHA-256 |
|---|---|---|
| `map_summary/MainField/static.json` | positions, heights, categories | `db50e3f1b36f7b6ad701f666c8266dd1d9a30f4dc1a5d66f1c4ca766cc12be02` |
| `text/StaticMsg/LocationMarker.json` | place names other than shrines | `308965ed16ba7beffc31356d12e361d8f163fb2e29bc54e61d4eae6490b80dff` |
| `text/StaticMsg/Dungeon.json` | shrine names only | `e3999ac097acded5d2f94f1d7c262e26b38db9c672957d004b0396c6c632f068` |

Downloaded 2026-12-27.

## Terms

- We found no reuse terms from objmap for these hosted files. We do not claim to have permission.
- The site's `robots.txt` holds only a content-signal notice, with no signal set. By its own wording
  that neither grants nor restricts use.
- The objmap repository's code is licensed GPL-3.0. The hosted files are not in the repository, and
  we found nothing saying whether that licence is meant to cover them.
- The project's user approved using location facts from this source despite that uncertainty.

## Importing

Download the three files into an empty directory, then run (Node 24 or later):

    node scripts/import-botw.ts <directory>

The script reads those copies, stops on missing names or malformed positions, and rewrites
`places.json`. It never contacts the site.

## Conversion

The source gives `X`, `Y`, `Z` in game units: X runs east, Y is height and Z runs **south**.

- `x = X`, `y = -Z`, `elevation = Y`, each rounded to two decimals.
- We have not verified that a unit is a metre.
- `elevation` is the raw game height. Zero is **not** sea level: a shop in coastal Lurelin Village is
  at 106.8.

## Rules

- **Villages** use the height of their inn, because the village marker is often far from the ground
  (Kakariko's is at -18, its inn at 240). Position still comes from the village marker.
- **Gerudo Town and Kara Kara Bazaar** keep the marker height: all their shops read exactly 200,
  which looks like a placeholder.
- **Kara Kara Bazaar** is a settlement. The source's other checkpoints and both tech labs are
  landmarks.
- **Landmarks with a height of exactly 0** are dropped (491 labels): 0 looks like "not set".
- **Rooms inside Hyrule Castle** are dropped (14 labels).
- **Two labels for one place** (Great Plateau, Tanagar Canyon Course): the lower one is kept.

## Coverage

| Category | Count | Notes |
|---|---|---|
| tower | 15 | all |
| settlement | 10 | 9 villages and Kara Kara Bazaar |
| stable | 15 | all |
| fountain | 4 | Great Fairy Fountains; Malanya Spring is a landmark |
| dungeon | 1 | Hyrule Castle |
| shrine | 136 | 120 base game, 16 DLC |
| landmark | 118 | only those with a height |
| korok | 0 | left out on purpose |

## Gaps and known inaccuracies

- **Missing:** the four Divine Beasts (Vah Ruta, Vah Rudania, Vah Medoh, Vah Naboris). The source
  file has no position for them.
- **Missing:** the 491 labels without a height, which include many mountains, lakes and plains.
- **Heights are marker heights, not ground heights.** Compared with BOTWmap's height table, shrines
  are typically about 14 units higher, stables about 44 and towers 37 to 95. Flight Range (293
  higher) and Abandoned North Mine (159 higher) are the furthest off.
- Lomei Labyrinth Island is at -110.3 and Thundra Plateau at 997. Both are as published and unlikely
  to be ground level.
- Lurelin Village's inn is at 134.65, about 28 above its general store.

## Spot checks

Compared on 2026-12-27. Nothing was imported from these projects.

- [MrCheeze/botw-waypoint-map](https://github.com/MrCheeze/botw-waypoint-map) (M) and
  [yalincc/BOTWmap](https://github.com/yalincc/BOTWmap) (Y) also derive from game data, so they
  catch import mistakes, not errors in the game data.
- [cannin/botw_maps](https://github.com/cannin/botw_maps) lists five fairy springs as positions on a
  map image, apparently placed by hand. After fitting its scale and offset, all five agree with ours
  to within 20 units on each axis.

| Place | Ours (x, y) | Second source (x, y) |
|---|---|---|
| Akkala Tower | 3308, 1500.1 | M 3308, 1500.1 |
| Hebra Tower | -2173, 2034 | M -2173, 2034 |
| Lake Tower | -31.82, -2961.6 | M -31.82, -2961.6 |
| Hateno Village | 3592.74, -2121.85 | M 3592.74, -2121.85 |
| Gerudo Town | -3835, -2915 | M -3835, -2915 |
| Rito Stable | -3255.57, 1757.63 | M -3255.57, 1757.62 |
| Lakeside Stable | 1552.02, -3537.84 | M 1552.02, -3537.84 |
| Hyrule Castle | -254, 611.37 | M -254, 611.37 |
| Temple of Time | -818.75, -2005.45 | M -818.75, -2005.45 |
| Akh Va'quot Shrine | -3656.03, 1757.7 | Y -3656, 1760.4 |
| Oman Au Shrine | -672.46, -1513.63 | Y -670.4, -1515.6 |
| Shai Yota Shrine | 4245.25, -253.91 | Y 4244.4, -256.4 |

Matching every shared name (Great Fairy Fountains excluded for M): 159 places in M agree to within 1
unit except Kakariko Village (49 apart) and Lurelin Village (77 apart); 168 places in Y agree to
within 3 units except Kakariko Village (8 apart).

## Considered and rejected

- **Zelda Wiki, Zelda Dungeon, StrategyWiki:** `robots.txt` disallows our crawler. **Fandom:** answered
  with a bot challenge. We did not read their articles.
- **[jwodder/botw-checklist](https://github.com/jwodder/botw-checklist)** (CC0): names but no
  positions. Its 136 shrine and 15 tower names match ours, ignoring case and punctuation.
- **Wikidata** (CC0): our query found no positions or heights for places in the game.
- **cannin/botw_maps** (Apache-2.0): five positions, no heights.
- **MrCheeze/botw-waypoint-map:** no licence and no heights.
- **yalincc/BOTWmap:** MIT for code only; takes positions from other map sites and describes itself as
  for learning and communication only.
- **[Zelda-Universe/Tingle](https://github.com/Zelda-Universe/Tingle)** (GPL-2.0): another map site's
  database, no heights.
- **[zeldamods/radar](https://github.com/zeldamods/radar):** its repository contains converted game map
  files, which we do not download.
