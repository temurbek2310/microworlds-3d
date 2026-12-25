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
