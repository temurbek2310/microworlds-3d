# Microworlds in 3D: site plan

## What the images are

26 different artworks from the *Microworlds* series: 25 by Benny Productions and one guest piece by Phase Runner. Each is a square block of land cut out of the world, sitting on a pale studio floor, with a large edition number and a heavy black title.

- 22 files are 8000x4500. Four are only 1920x1080 and will look softer up close: Tropical Shore, Hell, Lonely Island, Extinction.
- **They all share one camera and one block.** I solved the camera from the block's corners (average error 0.74 px at 1100 px wide), and the same wireframe lines up on all 26.
- Each background is a soft gradient in that world's own tint, which gives the site its colour changes for free.
- The number, title and credits are baked into the pictures. They get cropped out and rebuilt as real text.

### Shared camera (starting values for Three.js)

| Setting | Value |
|---|---|
| Vertical field of view | 39.7 degrees |
| Camera tilt | about 24 degrees downward |
| Turn around the block | about 50 degrees |
| Distance to front top corner | 2.66 block widths |
| Block size (width x depth x height) | 1 x 1.04 x 0.38 |

## The worlds

File names are shortened: `-7` means `wallpaperflare.com_wallpaper-7.jpg`, `24` means `wallpaperflare.com_wallpaper24.jpg`.

| No. | World | File | What is in it | What should move |
|---|---|---|---|---|
| 01 | Tropical Shore | `01` | Palms on a green hill, rocky beach, life ring, sunken chest-like box, fish | Waves, foam, palms, bobbing ring, fish |
| 02 | Volcanic Wasteland | `-6` | Black rock arch, warning sign, lava pool, lava vein in the side | Flowing lava, embers, heat shimmer |
| 03 | Downtown | `-8` | Glass towers, apartments, sports court, two tunnels, drone-like aircraft | Aircraft hover, glints on glass |
| 04 | Ethereum Mine | `-18` | Stone mine entrance, rails, ore cart, signpost, violet crystals | Violet pulse, sparks, dust |
| 05 | Canyons | `-11` | Horseshoe bend, river around a central butte | Slow river, drifting light |
| 06 | Nuclear Wasteland | `-22` | Two cooling towers (one broken), river, burning ground below | Smoke, glowing seam, river |
| 07 | North Pole | `-13` | Iceberg, broken ice, trawler, whale in the side wall | Whale swims, boat and ice bob |
| 08 | Crystal Caves | `-19` | Two green crystal clusters, dark pool, hollow glowing underside | Crystal pulse, ripples, motes |
| 09 | Mount Everest | `-7` | Snow peaks, glacier, small plane | Blowing snow, plane circles |
| 10 | Egyptian Desert | `-16` | Pyramid, dunes, layered rock, birds | Blowing sand, birds |
| 11 | Blocky | `-20` | Voxel trees, pond, sand steps, red ore | Ore flicker, pond, stepped motion |
| 12 | Mediterranean | `-2` | Wooded island, striped lighthouse, sailboat, rowboat, birds | Lighthouse beam, sailing, water |
| 13 | Mars Mission | `-17` | Rover on red ground, rocky ridge | Rover mast turns, dust |
| 14 | Medieval | `-12` | Stone tower, timber house, bridge, waterfall into pool, birds | Waterfall, chimney smoke, birds |
| 15 | Antarctica | `-4` | Ice shelf with frozen falls, deep blue bay, three penguins | Water, snow, spray |
| 16 | Fossils | `-14` | Desert dig, skull, horned skull, string grid, shovel | Sand drift, passing light |
| 18 | Easter Island | `-15` | Three stone heads on moss | Cloud shadows, slow light |
| 19 | Western Town | `-21` | Saloon, second building, horse, cracked earth, gold in the side | Dust, glinting gold |
| 20 | Old Farm | `-10` | Red barn, wind pump, fence, orange grass, birds | Wind pump spins, grass, birds |
| 22 | Moon Landing | `-9` | Lunar lander, astronaut, flag | Stark light, sparse dust |
| 24 | Toxic Spill | `-23` | Yellow barrels, green slime, puddle on the floor | Slime flow, bubbles, glow |
| 27 | Hell | `27` | Black spires, curved lava river, glowing cracks | Lava, embers, pulse |
| 29 | Shipwreck | `-3` | Torn galleon on its side, rock, clear sea, birds | Ship rocks, swell, birds |
| 34 | Lonely Island | `24` | Small rock island, two palms, green water | Palms, ripples |
| 35 | Extinction | `00` (no number) | Ruined buildings, wrecked bus, thin river | Ash, river, haze |
| C01 | Futuristic City | `-5` | Neon towers, monorail, flying cars, hex tunnels, billboard | Train, cars, neon flicker, tunnel light |

C01 is a separate "Community" edition, so it must not be sorted together with Tropical Shore (01). The set has gaps (17, 21, 23 and others); the site should not imply it is complete.

## How visitors move through it

1. **Shuffle.** The page opens straight onto the worlds, switching quickly from one to the next. Because every block sits in exactly the same spot, the block appears to stay put while its world changes. Background tint, number and title change with it. The switching slows and settles on one.
2. **Browse.** Scroll, drag, swipe or arrow keys move between worlds. A small numbered index jumps to any of them.
3. **Enter.** Click a block: the camera moves in, the full-quality version loads and the world comes alive. Drag to look around it.
4. **Leave.** Escape or Back returns to the same place in the browse view.

Each world has its own link. Visitors with reduced motion turned on skip the shuffle and get simple fades.

## Making a flat picture 3D

**Replaced.** The blocks are now modelled entirely in code; see `REBUILD.md`. The method below, and the scripts named in "Order of work" steps 1, 3 and 4, describe the earlier picture-based version kept in `old version/`.

**Recommended: rebuild from the original picture.**

1. Cut the block out of its background.
2. Build the block's two visible walls exactly from the shared camera.
3. Estimate depth for the top and turn it into a real raised surface.
4. Split tall things (trees, towers, ships) into their own pieces so they move apart correctly.
5. Project the original artwork onto all of it, and fill the small gaps behind objects.
6. Add moving water, lava, smoke, birds and glow on top.

It keeps the real artwork. The back of each block was never pictured, so it is made from what was: `site/scripts/solid.mjs` gives rocks and ice a rounded far side, mirrors hulls across their keel, and fills in hidden land. The two unseen walls borrow the two painted ones. Visitors can turn a full 360 degrees.

**Alternative: full 360-degree models**, made by an AI image-to-3D service. Visitors can spin all the way round, but the back is invented, fine detail (rigging, leaves, windows) tends to go soft, it may cost credits, and the images must be uploaded to that service.

## Build

- Vite, Three.js and plain TypeScript, with one shared scene and one settings entry per world.
- A preparation script makes web-sized files. The originals are never changed.
- Small textures for the shuffle; about 2048 px for the entered world. Only the current world and its neighbours stay loaded at full quality, since all 26 at once would need over 500 MB of graphics memory.
- Look: keep the big number and heavy title from the originals. Each world stands in its own place instead of the pale studio (`site/src/moods.ts`): a smoky lava plain, polar ice under northern lights, a stormy sea, and so on for all 26.

## Order of work

1. **Done: prototype of three worlds** (North Pole, Volcanic Wasteland, Shipwreck), in `site/`. What it showed:
   - Turning all the way round works in all three.
   - Each world needs its objects traced by hand and a few depth hints (`site/scripts/worlds.mjs`). Simple worlds need little; anything with overlapping thin parts, like the ship, must be split into several pieces.
   - The three worlds together are about 6 MB.
2. Shuffle, browse and enter, working with all 26 in simple form.
3. **Done: full 3D for the remaining 23.** `site/scripts/atlas.mjs` holds the hand-traced shapes, `npm run forge` builds the blocks from them, `site/scripts/places.mjs` computes the skies, far land and grounds, and `site/src/places.ts` sets each world's light, colours and weather. The first three worlds keep their own scripts.
   - The unseen sides come from `site/scripts/backs.mjs`: plain stone wrapped round rocks and statues, whole crystals, and building walls laid flat, cleaned and continued. Per-world marks for these are in the atlas (`barks`, `shards`, `trust`, `plain`, `panes`, `mend`).
4. **Done: movement.** Every world has a living sky, and most have weather or drifting dust; water, glow, birds, boats, palms, penguins, smoke and flying cars move. The last six are in too: lighthouse beam (`beacon` in `src/places.ts`), waterfall (`flow` in the atlas), monorail (`beam` things with `move: run`), rover camera head (`move: look`), tunnel lights (`lamps` in `src/places.ts`) and gold glints (`gold` in the atlas).
5. **Done: real models.** The picture-covered blocks were replaced by models built only in code (see REBUILD.md), then every world was compared with its painting and refined.
6. **Done: phone layout, loading speed, keyboard use and calm mode.**
   - Phones upright and on their side have their own layouts. They load half-size background pictures (`site/scripts/small.mjs`, about a third of the download) and slow devices draw a little less finely.
   - The worlds' code comes in five parts, loaded only when needed; a short notice shows if a world takes a moment.
   - Keys: left and right change world, W A S D turn, plus and minus zoom, 0 goes back to the front, M opens the list, C is calm mode, ? shows the keys.
   - Calm mode stops all movement. It follows the device's reduced-motion setting until the visitor chooses, and the choice is remembered.

## Before going public

The pictures say copyright remains with the author. The project owner has confirmed (25 December 2026) that both authors, Benny Productions and Phase Runner, have given their consent. Keep their credits visible.
