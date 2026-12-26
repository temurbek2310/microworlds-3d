# Rebuilding the worlds as real 3D models

Status: **built.** All 26 worlds are now modelled in Three.js code. No painting is used on any block.

- Models: `site/src/build/` (`barren`, `sea`, `heights`, `towns`, `cities`), with shared shapes in `shape.ts`, materials in `skin.ts`, reusable objects in `props.ts` and scene helpers in `kit.ts`.
- Still picture files: the sky, far land and surrounding ground. Our own scripts draw them (`site/scripts/scenery.mjs`, `places.mjs`); they do not come from the paintings.
- The picture-based version is kept in `old version/`.

The rest of this file is the original plan.

## The problem

Every world is drawn by Three.js, but its surfaces are the original picture projected onto shapes. Light and shadow are painted in, so they never change. Many objects are cut-outs of the picture that were given a rounded thickness, or flat cards that turn to face the viewer. From the front they match the painting. From the side they look like stretched pictures.

## What each world needs (all 26 viewed from 80 degrees to the side)

**A. Rebuild fully: the main objects fall apart from the side (9)**

| World | What is wrong | What to model |
|---|---|---|
| Mars Mission | Rover becomes a stack of shiny shapes | Body, six wheels, suspension, arm, mast, camera |
| Moon Landing | Lander becomes a round pot | Lander, legs, ladder, astronaut, flag, rocks |
| Easter Island | Heads become pillars, no profile | Heads with brow, nose, chin, ears |
| Hell | Rock spikes become rounded slabs | Sharp rock spikes, boulders, lava |
| Lonely Island | Crag becomes a pillar, palms are cards | Crag, stones, two palms |
| Ethereum Mine | Entrance becomes a pile of discs | Rock entrance with a real opening, timber, cart, sign |
| Fossils | Skulls become balls | Two skulls, bones, rocks, spade |
| Blocky | Trees become one lump | Everything from real cubes |
| Extinction | Ruined tower becomes a stretched slab | Broken buildings with floors and window holes, bus, rubble |

**B. Keep the land, replace the weak objects (11)**

| World | What to model |
|---|---|
| Tropical Shore | Palms, lifebuoy, spade |
| Western Town | Horse, railings, side room; buildings with real roofs and porches |
| Futuristic City | Towers, arena, trees, street lamps |
| Medieval | Tower, house, bridge, rocks |
| Toxic Spill | Both barrels, broken slabs |
| Downtown | Balconies, roofs, trees |
| Mediterranean | Trees on the hill, boats |
| Shipwreck | Hull, masts, sails, ropes |
| North Pole | Boat, iceberg |
| Antarctica | Penguins |
| Old Farm | Windmill, fence, grass |

**C. Land carries the scene: new light and new wall corners only (6)**

Mount Everest, Canyons, Egyptian Desert, Nuclear Wasteland, Crystal Caves, Volcanic Wasteland.

## Method

1. **Models made in code** with Three.js shapes: no downloads, no paid services. The painting becomes the reference for shape, position and colour.
2. **Real light and shadow.** One sun or glow per world, matching its sky, with shadows that fall from the models. Painted shadows are taken out of the ground.
3. **Real materials.** Rock, metal, wood, ice, sand and leaves that react to light, coloured from the painting.
4. **A shared kit**, built once: rocks, palms and trees, timber, windows and walls, barrels, cloth, water.
5. **Four different walls.** The mirrored pattern at the block's corners goes away.
6. **Kept as it is:** skies, far land, weather, movements, menu, camera and credits.

## Order

1. **Pilot: Mars Mission.** It has the worst object, and tests light, metal and ground together. Stop for approval of the look.
2. Moon Landing, Easter Island, Hell.
3. Lonely Island, Ethereum Mine, Fossils, Blocky, Extinction.
4. Group B, then group C.

The old version of a world stays until its new one is approved.

## A world is done when

- It holds up at 0, 45, 90, 135, 180, 225, 270 and 315 degrees, from low and high.
- No object is a picture cut-out or a card.
- Its front view is recognisably the original composition.
- One frame takes no more than about 16 ms on this laptop, and it has been watched running live.

## Risks

- The front will no longer be the exact painting. It will look like a 3D model of it.
- Natural and complex shapes (skulls, horse, astronaut, ship) are the hardest to model in code and will be simpler than the paintings.
- Real shadows and more detail cost drawing time, so phones may need a lighter setting.

## Final check of all 26 worlds (26 December 2026)

- Every world was looked at from four sides. In a slow turn, less than 1% of the picture jumps in brightness (worst: Mount Everest 0.87%, Mediterranean 0.86%), except North Pole, where the falling snow brings it to about 1.3%. There is no lightning or flashing.
- Land meshes are kept coarser than first drawn (`fair` in `site/src/build/kit.ts`): triangles smaller than a few dots had made the graphics card repeat its work. The slowest worlds became roughly a third faster and look the same.
- On basic built-in laptop graphics the four heaviest worlds that were timed live (Hell, Toxic Spill, Futuristic City, Fossils) run at about 29 to 36 pictures a second. No real phone has been tried.
- Two worlds may give a surface the same name; each surface program is now told apart by its code (`stamp` in `a-kit.ts`). Before that, going from Easter Island to Western Town crashed.

What still differs from the paintings for the second half of the worlds is in WORLDS-B.md. For the first half:

- Tropical Shore: rocks softer-edged and less tightly packed than the painted ones, foam in short streaks instead of lace, scrub coarser, seabed greener on the left. Volcanic Wasteland: the arch is rounder and has fewer sharp planes and black scars, the crust has fewer ropy folds, and the lava pools are rounder and more evenly spread.
- Mount Everest: the shaded wall has fewer ledges, the ice stream has fewer and wider cracks, and the left crag shows less bare rock. Canyons: the cliffs have fewer long cracks and dark stains, the butte is rounder with a less stepped top, and the scrub on the banks is thinner. Egyptian Desert: the ridges are shorter and rougher than the long painted gullies, with fewer pale channels between them, and the stone courses are straighter. Nuclear Wasteland: the tower cracks form closed plates more than forked lines, the glowing seam has flatter colour, and the rust drips are fewer and wider.
- Crystal Caves: crystals lack the soft folded glass and white bloom, the right wall is blotchier with fewer long streaks, and fewer separate stones stand on the right bank. Ethereum Mine: the entrance is built of more, smaller stones than the painted one, its tunnel is bluer and shows no inner posts, and the heather is flatter. Lonely Island: boulders more even and less tightly packed, right palm thinner, water greyer. Mediterranean: pines spread too evenly with little bare earth, cliffs more regular, weed and coral softer, water darker under the boat.
- Shipwreck: weathering of the planks and sails is plainer, the far surf is less white, and the crag is made of cleaner columns.
- North Pole: the ice is a little rounder than the painted ice, and the floes are flatter. The falling snow alone makes about 1% of the picture jump (0.0 to 0.2% without it); it is set in world.ts.
- Antarctica: the ice has fewer fine cracks and more blue patches than the painted ice, the foam is in larger patches, there is less spray at the foot of the falls, and the snow on the left is smoother.
