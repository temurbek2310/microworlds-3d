# Worlds B: 13 rebuilt Microworlds

Branch `claude/serene-mayer-hxiehv`. All shapes and surfaces are code: no pictures, cut-outs, downloaded models or image textures on the blocks. The production build passes.

## Read this first

- **Flicker:** all 13 worlds are under the 1% limit during a slow turn. The highest is Blocky at 0.44%.
- **Speed: 12 of the 13 worlds are slower than before**, by about 1.6 to 3.7 thousandths of a second per picture. Only Blocky is as fast as it was. The slowest, Futuristic City, takes 8.9 ms on the test computer, or about 110 pictures a second. Your brief asked not to make worlds clearly slower, and in percentage terms most of them are. The extra time goes mainly into the finer surface detail (grain, cracks, mortar, lichen). Weaker computers and phones were not tested.
- **Backgrounds:** each world keeps its own scenery behind the block, not the plain paper of the paintings.

## Results

Flicker is the share of the picture that jumps sharply in brightness between two neighbouring frames, at worst. "Slow turn" covers six camera paths. "Fast turn" is three times quicker and has no limit in the brief. Speed is milliseconds per picture (lower is better), old and new versions timed one after the other: 1600 x 900, NVIDIA RTX 3050 laptop, average of two runs.

| World | Slow turn before | Slow turn after | Fast turn after | Still camera after | Speed before | Speed after |
|---|---|---|---|---|---|---|
| Downtown | 0.93% | 0.38% | 2.61% | 0% | 4.5 ms | 6.1 ms |
| Futuristic City | 2.41% | 0.26% | 1.58% | 0.01% | 7.2 ms | 8.9 ms |
| Toxic Spill | 0.72% | 0.07% | 0.93% | 0.01% | 4.1 ms | 7.8 ms |
| Extinction | 0.16% | 0.09% | 0.68% | 0.01% | 3.9 ms | 6.0 ms |
| Old Farm | 0.08% | 0.19% | 2.09% | 0.02% | 3.3 ms | 5.7 ms |
| Western Town | 0.20% | 0.20% | 1.35% | 0% | 4.2 ms | 6.4 ms |
| Medieval | 0.33% | 0.25% | 1.03% | 0% | 5.4 ms | 7.1 ms |
| Blocky | 0.30% | 0.44% | 1.61% | 0% | 2.7 ms | 2.6 ms |
| Mars Mission | 0.04% | 0.04% | 0.36% | 0% | 4.2 ms | 6.3 ms |
| Moon Landing | 0.34% | 0.36% | 1.71% | 0% | 3.0 ms | 5.0 ms |
| Easter Island | 0.11% | 0.12% | 0.95% | 0% | 3.0 ms | 5.7 ms |
| Hell | 0.03% | 0.05% | 0.76% | 0.01% | 3.5 ms | 5.5 ms |
| Fossils | 0.03% | 0.04% | 0.90% | 0% | 3.1 ms | 5.8 ms |

Flicker rose a little in Old Farm and Blocky, and by 0.02 points or less in Moon Landing, Easter Island, Hell and Fossils. All stay well under 1%.

## Second refinement

The table above is from the first rebuild. This one compares the refined worlds with the version just before refinement (commit 702701d), on the same computer. Speeds from different days should not be compared with each other. Where two runs were made, both are given.

| World | Slow turn before | Slow turn after | Fast turn after | Still camera after | Speed before | Speed after |
|---|---|---|---|---|---|---|
| Moon Landing | 0.32% | 0.31% | 1.98% | 0% | 5.7 ms | 5.5 ms |
| Mars Mission | 0.04% | 0.06% | 0.30% | 0% | 6.5 / 6.7 ms | 6.5 / 6.0 ms |
| Easter Island | 0.12% | 0.18% | 0.50% | 0% | 7.1 / 6.8 ms | 6.6 / 6.5 ms |
| Futuristic City | 0.26% | 0.24% | 1.57% | 0.05% | 11.3 ms | 10.6 ms |
| Downtown | 0.38% | 0.34% | 2.58% | 0% | 7.9 ms | 6.75 ms |
| Extinction | 0.09% | 0.09% | 0.79% | 0% | 6.45 ms | 6.45 ms |
| Fossils | 0.04% | 0.05% | 0.59% | 0% | 5.5 ms | 4.5 ms |
| Toxic Spill | 0.08% | 0.07% | 0.96% | 0% | 7.2 ms | 6.4 ms |
| Hell | 0.05% | 0.03% | 0.66% | 0% | 5.6 ms | 5.05 ms |
| Western Town | 0.19% | 0.18% | 1.36% | 0% | 6.9 ms | 6.6 ms |
| Medieval | 0.25% | 0.22% | 0.87% | 0% | 6.95 ms | 6.6 ms |
| Old Farm | 0.19% | 0.29% | 1.43% | 0.01% | 5.9 ms | 5.4 ms |
| Blocky | 0.43% | 0.62% | 1.90% | 0.01% | 3.1 ms | 3.05 ms |

Downtown and Extinction speeds are from 24 paired rounds in alternating order, because the laptop's own speed drifted more than the difference between versions. Downtown was faster in all 24 rounds. Extinction showed no difference. Earlier, shorter runs of Extinction showed it 0 to 0.5 ms slower. Fossils, Toxic Spill and Hell are from 10 paired rounds: Fossils and Toxic Spill were faster in all 10, Hell in 9. The last four are also from 10 paired rounds: Medieval and Old Farm were faster in all 10, Western Town in 7 and Blocky in 8 (each slower in 2). Old Farm and Blocky jump slightly more in brightness than before in a slow turn, but stay under the 1% limit.

## World by world

### Downtown

Code: `site/src/build/b-downtown.ts`

- **Changed:** Towers, white flats, school, playing field, palms, streets and tunnel mouths rebuilt at measured positions. Cars and helicopter kept.
- **Refined:** Tower tops slope back as painted, so less roof shows. Flats have fewer, larger windows. The shadow lies across the field. Walls have thin slanted layers, speckled stone and a red base. Deeper glass, darker park, cooler school, dark trees by the school, larger rotor disc.
- **Still differs from the painting:** The front tower lacks its two staggered wings and the painted roof frames. The pale windows on the glass towers are more evenly scattered. The bright reflection on the tall tower is patchier. The right white tower has a coarser lattice. The three round trees at the left run together. Rust stains on the front wall are larger, and its speckles are weaker.

### Futuristic City

Code: `site/src/build/b-future.ts`

- **Changed:** Striped tower, spire, round arena with guitar, poster building, sea wall, monorail, park and hexagonal tunnels rebuilt. Train, flying cars and tunnel lights kept, slow. A calm haze over the far windows removed most of the old flicker.
- **Refined:** Layered walls with a glowing seam, glass spire, stepped crown, arena with fins, rounded guitar, clearer face on the big screen, poster moved into view, larger train, denser stones, smaller leaves.
- **Still differs from the painting:** The face has finer eyes and a faint nose. The woman poster is simplified. The arena is smoother and lighter and its lower drum shows too much. The guitar is plainer. Trees are less crisp and there is little teal haze between buildings. Foam is flatter. House windows are bigger. The train has no graffiti.

### Toxic Spill

Code: `site/src/build/b-toxic.ts`

- **Changed:** Barrels, broken slabs, slime pools and glowing seams in the cut walls rebuilt. Slime moves slowly.
- **Refined:** Lying drum larger and turned towards the viewer, with a visible leak from its rim. Fine speckled rust and grime on both drums. Sharp-edged blue-green stones lit green by the pool. Slime is murky and dark at the front, bright at the back. Finer, bluer cut walls. No hard shadow across the floor puddle.
- **Still differs from the painting:** Rust is less dense in the middle of the drums. The leak is straighter. Slates at the back left are less clearly layered. The rubble has fewer thin shards. The green light on the big front stones is weaker. The right wall is greyer.

### Extinction

Code: `site/src/build/b-extinction.ts`

- **Changed:** Three ruins with real broken walls and floors, stream, bus, car wreck, shelter, hollows in the cut walls. A white glare on the stream was removed.
- **Refined:** Crusty rust and ochre rock, shallow caves with soft rims, long overhang on the right. Left house has an open attic and two rubble-covered roof strips. Right house is torn open with tilted floors, beams and a larger rubble heap. Wider arches on the back hall. Darker, narrower-looking stream with wet stones and dark banks. Smaller bus, sign now visible.
- **Still differs from the painting:** Floors inside the right house are still too level, and its corner bay is thinner and less round. The back hall is straighter, with stepped arches and no hanging roof rags. The right rock face is lumpier. The left cave is less deep. A hard house shadow crosses the stream. Stones in the stream are too even. The bus is plainer. Ground gravel is coarser.

### Old Farm

Code: `site/src/build/b-farm.ts`

- **Changed:** Barn, wind pump, fence, path and real combed grass; layered cut walls. Pump and birds kept.
- **Refined:** Wind-combed grass in clumps with dark gaps, green patches and rust-to-gold colours. Straight left outline. Battened red boards, shingle rows, flared roof, lit back window. Red and white weather vane. Wind pump turned as painted, with visible tail. Darker soil over slanted rock.
- **Still differs from the painting:** Grass clumps are larger and softer, and the round golden bush barely stands out. The lower roof is greyer than the painted blue-black, and the upper one less olive. The loft door is faint and the side vent partly hidden by the eave. The pump tower is a little narrow. The right rock wall has less contrast. The path is paler near the door.

### Western Town

Code: `site/src/build/b-western.ts`

- **Changed:** Saloon, balcony, porches, second house, horse, signs, cracked ground. Gold glints kept, slower, dimmer and fewer.
- **Refined:** Slab-serif painted lettering with wear. Darker, browner wood with straight board joints. Darker clay walls with slanted beds. Framed crates, sagging sacks, larger casks and wheels, leaded bank windows, wanted posters, larger dappled horse, round twiggy bushes.
- **Still differs from the painting:** The hollow in the wall does not break through the bottom edge and its rim is slightly saw-toothed. The wing sign is less faded. Porch roofs have no cross joints. The horse has a simple face. The bank porch is darker and its shadow on the ground smaller.

### Medieval

Code: `site/src/build/b-medieval.ts`

- **Changed:** Keep, timbered house, bridge, stream, waterfall, pool, boulders, sheds, heather. Waterfall, birds and smoke kept.
- **Refined:** Rock walls and boulders with slanted layers, lichen and dark pits. Level masonry with rain streaks, round roof tiles, rough plaster. Browner, shorter grass with less purple heather. Darker, finely rippled water and a livelier stream. Light from further in front.
- **Still differs from the painting:** The house still shades the lower right edge of the keep, and its chimney shades the roof. Tiles on the lean-to show mostly lengthwise lines. Gorge boulders are fewer and rougher. The waterfall is simple. The right wall is browner with less contrast; the back walls are very dark.

### Blocky

Code: `site/src/build/b-blocky.ts`

- **Changed:** Terraces, pond, beach, three trees with separate leaves, tufts, flowers, ores.
- **Refined:** Leaves are thin plates with gaps, in stepped crowns. Grass is flat pixel sheets with bright tips. Pond shows its bed, banks mirrored in broken streaks, and small glints. Finer pixels on earth and stone, each with a lit and a shaded edge. Greyer stone. Larger flowers, one red flower added.
- **Still differs from the painting:** Crowns are more regular and show less sky at their edges; the left crown is taller and narrower. Grass under the trees is lighter than the painted deep shade. The pond is less blue-green, with a weaker reflection. Earth has less rounded pixels. The red glow gathers around the middle ore instead of each piece. Flowers stand on slightly different squares.

### Mars Mission

Code: `site/src/build/b-mars.ts`

- **Changed:** Rover with six wheels, arm, mast and power unit; rocky ridge and ground. The rover camera turns slowly.
- **Refined:** Blocky ridge with boulders, solid barrel wheels with windows, slimmer mast, darker metals, flaking walls.
- **Still differs from the painting:** The ridge is lumpier and its peak less sunlit. Wall flakes are patchier and less crisp, and the right wall is slightly lighter. Wheels are a little large and lack the polished sheen. Two camera lenses show that the painting hides. The rear shield is flatter and brighter. The front boulders are smaller.

### Moon Landing

Code: `site/src/build/b-moon.ts`

- **Changed:** Lander with folded shell panels, foil, ladder and dishes; astronaut, flag, bootprints, boulders along the near edge.
- **Refined:** Lander, astronaut and flag rebuilt from the painting; darker shade; pitted walls.
- **Still differs from the painting:** Wall holes are a little even. The flag's fold, and the lander's chute, struts and foil, are simpler. The soil is slightly streaky instead of crisp grit. The right boulder is less shaded, and the lander's shade is slightly bluer.

### Easter Island

Code: `site/src/build/b-easter.ts`

- **Changed:** Two carved figures and a third sunk to its nose, lichen rocks, heath, driftwood, dark earth walls. The heath moves very gently.
- **Refined:** Faces recarved with flatter brows, wide noses and thin lips; worn golden patches and streaks; the third head leans and sits deeper; small shrub sprigs instead of grass blades; redder peat walls, dark at the foot.
- **Still differs from the painting:** The pale patch on the forehead is weak; it shows on the cheek instead. The ears are flatter, and the large head is a little narrow. The third head is boxier. Rocks are rounder, with lichen spots that are too even. Walls are smoother, with fewer visible stones. The small purple flowers hardly show.

### Hell

Code: `site/src/build/b-hell.ts`

- **Changed:** Every crag built on its painted outline; lava river, red cracks, seeps in the walls, crumbs at the foot. Lava creeps slowly and never blinks.
- **Refined:** River cools from orange to dark folded crust with thin hot edges. Dark cave in the right wall, under a raised hump. Irregular broken corners. Seeps are broken embers in a dull red glow. Purple-brown ropy basalt without the pale tops and black crack lines. Side pools are deep red.
- **Still differs from the painting:** The river is narrower at its cooled end, without the folded lobes beside it. The cave sits closer to the rim. The large seep on the right looks more like flame. The left gully is wider and more even. The boulders by the crags are flatter and fewer. The hump throws a shadow the painting does not have.

### Fossils

Code: `site/src/build/b-fossils.ts`

- **Changed:** Hunter skull inside pegs and string, three-horned skull, spade, over 100 placed rocks, rippled sand, skeleton in the left wall.
- **Refined:** Hunter skull resculpted from its painted profile: shorter snout, real openings, a full row of curved teeth. Horned skull with open jaw, eye, nose horn and saddle-shaped frill. Sandstone walls with bedding, flaking and irregular dark crust. Wall skeleton has a skull with jaws. Stronger ripples; angular stones and gravel set into the sand.
- **Still differs from the painting:** The hunter skull has rounder openings, a simpler back and no deep nostril. The horned skull is smoother, its frill thinner and higher off the sand. Broad dunes are still flatter. The wall skeleton has a longer tail and straighter ribs. The front slabs are smaller and paler. The big left rock is taller and narrower.

## Files

- `cities.ts`, `towns.ts` and `barren.ts` now only point to the `b-` files.
- Shared by these 13 worlds only: `b-kit.ts` (surfaces, stones, grass, buildings), `b-crag.ts` (crags and lava), `b-settle.ts` (joins parts that never move, so fewer are drawn). In the second refinement `b-settle.ts` also merges paints that are written identically. Ten worlds use it and were compared with the old version: Blocky and Downtown were identical pixel for pixel. The others differ a little between any two pictures because things move, and they stayed within that range or looked the same side by side.
- `places.ts`: only the Downtown and Futuristic City entries changed. No shared file was touched. The credits are unchanged.

## Recommended fix in a shared file

- `moods.ts`, `openSky`: the strength of the haze over far land is fixed at `exp(-h*34)`. Make it a setting per world. The far neon windows of Futuristic City flicker without more haze. I worked around it with `farHaze` in `b-kit.ts`.

- `b-kit.ts` (used by these 13 worlds only): `boards`, `shingles` and `stonework` find the direction of a wall from the slope of the surface at each pixel, which makes long joints slightly wavy up close. Snapping that direction to the nearest axis fixes it. I did this inside `b-western.ts`, `b-medieval.ts` and `b-farm.ts` and left `b-kit.ts` alone, so other worlds may still show it.

## What was not checked

- Other graphics cards, phones, and browsers other than Chrome.
- All worlds were viewed from nine directions (front, sides, back, high, low). After the last speed changes, only the front views were looked at again; flicker was measured again from several directions.
- Flicker was measured by comparing frames, never by eye. It covers set camera paths, not every possible view.
- Second refinement: six views of each world were looked at. The gentle movement was not checked separately by watching it; its code was kept.
- A few worlds took their last comparison round after the first save: Extinction, Medieval, Blocky and Mars Mission.
