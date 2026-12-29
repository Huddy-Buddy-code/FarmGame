# How it's built

Read this before changing how anything looks, moves or is drawn. The rules of the farm are in [how-it-plays.md](how-it-plays.md).

## Where things are

Everything in `src/game/` is rules: no graphics, fully tested. Everything in `src/view/` is the picture, and `src/ui/` is panels and controls.

| Folder | What's in it |
|---|---|
| `src/game/` | `farm.ts` ties it all together. `config.ts` has nearly all the numbers. `buildings.ts` is what can be built, `crew.ts` who drives. |
| `src/game/land/` | The real fields and roads (`land.ts`), woods, what state the soil is in, and every furrow and track (`marks.ts`). |
| `src/game/crops/` | Corn and wheat, and the weather. |
| `src/game/machines/` | `tractor.ts` carries out orders, for the combines and pickup too. `forecast.ts` estimates how long orders take (tests hold it to within 10% on every field). `dirt.ts` is mud on machines. |
| `src/game/driving/` | Finding the way (`route.ts`), what's solid (`solid.ts`), curves (`dubins.ts`) and row-end turns. |
| `src/game/cattle/` | The herd, and what cattle weigh, eat and sell for. |
| `src/view/` | `stage.ts` is the camera and light, and draws the rest. `kit.ts` has the shared materials and shapes, `structures.ts` the buildings, `overlay.ts` rings and routes, `effects.ts` dust and smoke (ground dust settles sooner when sped up, and past 8x there's none, or it would hang behind like smoke), `seen.ts` what's in view. |
| `src/view/land/` | Ground, soil, grass, snow, the yard, and the countryside around it. |
| `src/view/plants/` | Crops, weeds, trees, and what's scattered on the ground. |
| `src/view/machines/` | `machines.ts` is the small tractors and plow, `bigrigs.ts` the big tractors, `harvest.ts` the planter and wagon, `wide.ts` the big planter, `combine.ts` how a combine moves, `harvesters.ts` the two combines, `cornhead.ts` and `grainhead.ts` their headers, `sign.ts` the slow-vehicle sign, `parts.ts` what the implements and trailers share (shaped boxes, ribbed tires, disc blades, drawbar ends, jacks and fold rams). Then tillage, sprayers, spreaders, haulers and lights. `broadcast.ts` is the spreaders' flying granules and `churn.ts` the earth at the disc's blades: both ride with the implement and move in real time, so fast forward doesn't stretch them into trails. |
| `src/view/cattle/`, `sky/`, `photos/` | The cows; weather, light and the finishing pass; and the photo textures. |
| `src/ui/` | `controls.ts` turns clicks and keys into orders, `hud.ts` is the panels, `board.ts` how a job is drawn, `waiting.ts` what a machine is waiting on, `minimap.ts` the corner map, `store.ts` saving. |
| `src/sound/` | `hear.ts` decides what's heard and how loud (rules only, tested), `sound.ts` plays it, `files/` has the recordings. |
| `tests/` | One file per subject, helpers in `tests/help/`. Long field runs have a file each so they run at once. |

## The land

`src/game/land/land.ts` holds the real fields and gravel roads around a farmstead in Story County, Iowa, traced from the public aerial photo in photo pixels. To add a field, trace its outline there; plowing, routes, clicks and drawing all follow. The third number on a corner is how wide to round it (in meters; under 8 stays sharp), and `wear` lets the sides drift a little. `woods.ts` marks where the photo shows trees, so the driver goes around them. Only the farmyard itself is made up.

Work goes round the edge of a field in laps, and in straight rows across the middle. A lap that never bends tighter than a machine can follow is one closed loop, done in a single trip; a sharp corner splits it, and the machine lifts and turns there. `soil.ts` plans both, and `dubins.ts` (`guiding`) works out where the tractor must drive so the tool behind it stays on the line. Square corners have a radius of 18 to 19.5 m (`FIELDS` in `land.ts`): much tighter and the inside lap can't be driven in one go. If you change a field's outline, raise `SHAPE` in `soil.ts` and keep the old outline, so saved farms carry over. The laps (`HEADLAND_STRIPS`, four of them) are also where machines turn between rows, in one round turn. Only where that doesn't fit, or for a machine too big for it, does `turns.ts` find a way that backs up. Machines keep off planted ground, from fresh seed to ripe corn: `route.ts` steers trips around it (`Roads.planted`), and the first lap starts wherever the last row ends, going over a bit twice rather than driving back across the seed. In the laps (`BEND` in `trace.ts`), corn, stubble and row marks follow the edge too.

Every field has a gravel entrance over the ditch, and a landing beside it where wagons wait. They're `ROADS`, `LANDINGS` and `CROSSINGS` in `land.ts`; a new field needs all three, plus a `LAP_START` a good way past the landing. `route.ts` prices each kind of ground (gravel cheap, field edges dear, ditches dearest), so machines take the entrance without being told to. `tests/lanes.test.ts` holds them to it.

If a save loses what state a field was in, `Soil.retrace` works it out again from the furrows, seed rows and cut strips on the ground.

`ground.ts` draws the land around the fields. Its color is our own grass; the aerial photo only adds soft light and dark, so nothing in the photo shows a hard edge. The `roads` map says how far each spot is from the middle of a road, which places wheel tracks, loose stone, ditches and ragged verges. The yard's two-rut paths are painted into the plan there.

`relief.ts` gives the land its shape: raised roads, ditches, gentle rises, and level pads under buildings. The game's rules know nothing about it and work on a flat map; it only lifts what's drawn. Everything on the ground follows it by itself. Machines are stiff, so `stand()` tilts them as a whole. Anything that turns a spot on screen into a spot on the farm, or back, goes through `Stage.groundAt` and `toScreen`.

`yard.ts` paints how the yard has been used (wheel lanes, crushed stone, oil, trampled grass) and plants weeds along walls and posts. `clutter.ts` has the pallets, scrap, tires and pickup; each pile disappears when something is built or parked on its spot. How worn a building looks is the `age` given to `propMaterial` in `kit.ts`.

Everything is true size, and 1x is real time (a 10-acre field is close to two hours of plowing), so speeds go up to 60x.

## Getting around

Nothing drives through anything: walls, trees, brush, poles, fences, bales, clutter, the woods, or another machine.

- **What's solid:** `src/game/driving/solid.ts`. Add anything new that stands on the ground to `SCENERY` (or `CLUTTER`), or give a building `walls`. The views draw from the same lists, so what you see is what you hit.
- **Finding a way:** `route.ts`. A map of how far it is to the nearest solid thing makes checking a spot one look. It first tries a direct curve, then a quick way along the map, and only if a machine and what it tows won't fit does it search with real steering, backing up included.
- **Other machines:** parked ones are routed round. Moving ones are watched for as far as it takes to stop (`Tractor.coming`, `Farm.inTheWay`). Blocked for a few seconds, a machine finds another way, and asks idle ones to move over. Two stuck behind each other: one backs off, the one with no row to work first, and if it can't, the other does. Face to face in rows side by side, neither can, so they squeeze past after 20 seconds. Anyone stuck for 90 seconds without getting 3 m does the same (`Tractor.jam`), however many other ways it has tried.
- **Keeping it fast:** a hard search is a generator (`Roads.planning`) that does a little each step, so the picture never waits for it. Others may be searching in between, so read `roads.forced` right after your own search ends. A spot shut in on all sides is spotted at once (`shutIn`) instead of searching the whole farm.
- **Homes:** `whyNotHome` refuses spots a tractor couldn't hitch up in, or that block the pump, wash pad or shop.
- Tests: `collide.test.ts`, which checks every outline all through a run (`bumps.ts`).

## Soil

- `src/game/land/marks.ts` is the lasting record: every furrow and tire track as a shape, with straight runs merged into one. A plow bottom only marks the ground while it's down and moving forward.
- `src/view/land/trace.ts` draws that record into four maps: fine around the camera, coarser further out, coarsest for the whole land. The near three wrap around as the camera moves, so only newly seen strips get drawn. Cost doesn't grow with more land or more machines. The shapes themselves (the plow's furrows, the disc's ridges and clods) are drawn in `CUT_FRAG` there, once per mark, and `soilart.ts` raises the ground to match.
- `src/view/land/soilart.ts` turns the maps into shaped ground: one mesh that follows the camera, finest in the middle. `Curl` is the slice of earth rolling off each blade.
- `src/view/plants/scatter.ts` does the same for stalks, grass and clods: one patch that wraps around the camera. Things fade by distance from the camera, before the patch ends, so its square edge never shows.
- Turned soil starts dark and dries paler over the day. Jumping ahead with `J` dries it too. The map of the whole land is too coarse for furrows (its dots are as wide as one), so `trace.ts` draws averages there (`uDot`), measured from the finer maps; if you change the furrow's shape, measure again, or wide bands or a color step will show from afar. The plow throws soil toward ground that's already turned.

## Grass

`src/view/land/grass.ts` photographs thousands of blades once, at load, onto a square that repeats across the ground. Real blades (`scenery.ts`) stand on it only near the camera, thinning out one by one with distance. Ground and blades take their color from the same `grassColor()`, so never tint one without the other, or the patch shows.

## Corn

`src/view/plants/corn.ts` draws it three ways: whole plants near the camera, cut-out pictures of rows further off, and painted ground from way up. The pictures are taken at load from the game's own camera angle. `cornTone` sets how patchy a stand looks, and is shared by all three. So are `cornLook` (lush low spots, pale rises that ripen first, and the gust of wind passing over) and `cornTint`, which turns that into color. `uGlow` is the sun shining through the leaves toward the camera or glancing off them, worked out once a frame. The row pictures work these out at each card's corners, not at every dot, to keep them cheap. The levels swap plant by plant with distance and share one set of colors and shading (`cornColor`, `cornDeep`, `cornFar`), so the switch doesn't show. Ground under tall corn is painted shaded and ignores the corn's shadow. Tires only knock corn down once it's standing (`FLATTENS` in `marks.ts`). All of them read the soil maps, so corn disappears exactly where the combine has cut. At the header the close-up plants don't just vanish: `reaping.ts` tips each one back, carries it up onto the head and draws it in, going by how far the knife has passed it, so it holds still when the combine does and needs nothing saved. `effects.ts` throws the bits of leaf and chaff. `season()` in `crop.ts` sets how green the grass and trees are.

## Looks

**Menu** (or `L`) changes the light (`src/view/sky/looks.ts`).
- The light **follows the weather** unless the player picks a look by hand. `Skies` starts from Clear day and blends in the others: Dust & sun in dry spells, Harvest evening late on a clear day, then its own grey, rain, storm, fog and snow. Rain, snow and wet ground show under a picked look too.
- **Clear day** is what it all starts from, and the one to judge colors in: get grass, soil and crops right there first, since the others are only light and grading on top. The browser remembers a look only once the player picks one.
- **Lying snow** is in `src/view/land/snow.ts`: drifts, color and tracks, shared by the ground, the fields and the banks along walls and fences (`src/view/land/banks.ts`). Grass and stubble sink into it by its real depth. A tire mark made in snow keeps, as a negative seed, how much had fallen by then (`Sky.fell`, which also tells one winter from the next), so about two inches of new snow hides it.
- The ground shader uses all 16 pictures Windows allows it. To add another, make it a layer of one that's there, as the land and road maps do.
- `shade.uWet` and `shade.uSnow` (0 to 1) reach every surface: puddles, dark soil, snow in the furrows and on roofs and parked machines. Falling rain and snow, fog and lightning are drawn over the finished picture in `finish.ts`, so they cost the same at every zoom.
- All are set in a real place. `country.ts` loads public USDA/USGS aerial photos of Story County, Iowa while playing (needs internet; falls back to plain ground), shifts them from summer to late fall, and stands 3D trees where the photo shows woods. `finish.ts` adds contact shading, haze and film grain.
- Machines and buildings are the modern set only. `shapes.ts` has the small tractor, and the tires (`radial`) and guards (`arch`) that the tools share. The V of the tread points the way the wheel rolls.
- The three tractors are put together from shared parts: `cab.ts` (glass, roof, mirrors, inside, exhaust), `chassis.ts` (fenders, engine, front axle, tanks, steps), `wheels.ts` (their own rims and hubs on the shared tire), `hood.ts` (the front ends of the small tractor and the Quad) and `rear.ts` (the back end). `bigrigs.ts` has the two big ones.
- The two combines are put together in `harvesters.ts` from the parts in `combinebody.ts` (grain tank, engine deck, underside, chopper, ladder and landing, spout), with the tractors' cab and wheels. Their curved sides are worked out in `hide.ts`: a `Hide` is the body as one smooth surface, and each `panel` lies on it between its own edges, with gaps showing the dark skin under it. To move a door or a stripe, change its edges there. `pipe.ts` bends tube for rails, hoses and spouts.
- A combine's tank is a stack of `Level`s, and the grain fits itself between them. The spout lies along the outside of the body and tips up as it swings out (`rise`), so it clears the tank; its rubber end has to finish right above where the grain falls (`Tractor.auger`, and the heights in `stage.ts`).
- The exhaust stops under the roof, outside the glass, so it never crosses the roof from any side.
- Nothing slides sideways: `articulate.ts` rolls each tractor, combine and pickup along after the path it's driving, steering the way real wheels must, and `rolled` is where that puts it. It's drawn, hitched to and leaves its tracks from there (`stance`). The wheels that steer start turning just before a corner (`locksAlong`) and go no further than `maxSteer` in `config.ts`, short of where the tires would meet the hood, which is pinched in to make room, or a combine's body. Each `turnRadius` has to stay a little wider than that lock can manage. Each wheel spins by the ground its own hub covers (`spin`), so in a bend the outside ones turn faster. A combine steers from the back, so its wheels turn the other way.
- The Quad bends in the middle, and its joint is all it steers with. `bendsAlong` works out the bend a path calls for, so the front half leads into a curve; `chase` steers back onto the line after a sharp start. It bends no further than `MOST_BEND`, short of where its tires would meet, so its turning circle in `config.ts` has to stay wide enough for that, and `ROOMY` in `farm.ts` gives it wider turns on the road. Its rams and hoses (`Ram`, `Hose` in `parts.ts`) stretch across the joint.
- The wagon, grain cart and grain trailer boxes are stacks of rounded outlines (`hull` in `parts.ts`), bottom first. The same outlines say how wide a box is at any height (`within`), so a load of grain fits inside it: change a box's shape there and the grain follows. Their wheel positions match the tire tracks in `WAGON_TIRES` (`config.ts`).
- Anything that moves against something else has to be worked out each frame, or it ends up floating or in the ground. Fold rams (`Ram` in `parts.ts`) aim from a mast at a lug on the wing and stretch; the disc's drawbar also hinges at the hitch pin so it meets the frame at any height.

Buildings and machines cast crisp shadows. Trees use soft shade instead (`treeshade.ts`). `trees.ts` grows them: limbs that fork and taper, with leaf clusters at the ends, and drooping tiers for spruces. The woods use a lighter version (`far`) of the same trees. The breeze is measured in real meters and is meant to be barely there.

## Machine lights

`src/view/machines/lights.ts` has them all. Drivers switch on at dusk whenever the engine is running: a far and a near beam ahead, two work lights angled back over the implement, and red tail lights. A tractor's amber beacon turns when it's on the move after dark, outside field work.

The combine's two beacons mean one thing, day or night: it has called a wagon, or has one under the spout (`Tractor.signaling`). Each turn throws a beam out of both sides. They turn on your clock, so they don't become a blur at 60x.

Lights stay in the scene at zero when off, since adding or removing one rebuilds every material. The start of the file swaps in a spot-light loop that skips lights that are off or out of reach; without it the frame rate halves.

## Cattle

`cowshape.ts` is the body and how long the hair grows where (`hairAt`); `cow.ts` is the coat and how she moves.
- **Hair** is the skin drawn again in up to 10 layers, each a little further out, keeping only the hairs that reach that far. The card repeats the layers itself, so it's one more thing to draw for each cow, not ten. `setFur` draws fewer as you zoom out, and none past `FUR_GONE`. It gets longer as the grass dies back (winter coats).
- Skin and hair take their color from the same `PATTERN`, so change markings there or the two won't match. `looksOf` picks each cow's markings.
- **Hoofprints in snow** are stamped where each hoof comes down (`CowModel.trod`, or `stroll` out of view) into `lying.hooves`, and drawn on the two finest snow maps in `trace.ts`. They fill in with new snow like tire tracks, go when it melts, and aren't saved: a reloaded farm starts with clean snow in the pasture.
- Her build (rib, belly, neck) is bent in the shader, not in the shape, so all cows share the same few shapes. Horns do need their own.
- Move a joint and the numbers in the shader for hooves, udder and eyes have to follow (`DRAWN_IN`, `EYE_AT`).

## Photo textures

Gravel, stony dirt, peeling paint, corrugated tin, galvanized iron, straw and concrete come from photographs (`src/view/photos.ts`; sources and license in `src/view/photos/README.md`). Everything else is still drawn by the game.

- Colors are used relative to each photo's average, so the code still sets the color, and a photo fades to plain color from afar.
- All of them share one stack of pictures, because the ground shader is at its limit of 16. That's also why the yard's two maps are now one (`tYard`).
- `propMaterial` puts peeling paint on anything as rough as `WOOD`, by age, and ribs on anything with a roughness of exactly 0.42 (`TIN`, `SHEET`). The same trick picks the photo for `GALV` (grain bins), `HAY`, `CONCRETE` and `FLOOR` (concrete with sawn joints), so use those by name and keep their numbers to themselves.

Machines get their shine in `MachineSkin` (`kit.ts`), and `aged` (0 new, 1 old) drives all the wear: fresh paint is smooth and mirrors a little sky, old paint is chalky and chipped. Bare steel (metal above 0.85) stays bright and only spots with rust as it ages. Dust dulls the shine and mud hides it. The sky in it is worked out from the sky light, not a reflection picture, because of the limit of 16.

## Sound

`src/sound/` plays real recordings; sources and license are in `src/sound/files/README.md`. The farm's rules know nothing about it: `Sound.update` looks at the farm and the view 20 times a second and adjusts what's playing.

- **Browsers allow no sound before the first click or key**, so nothing is loaded until then. It stops altogether in a hidden tab or with the volume at zero.
- **How loud** (`from` in `hear.ts`) goes by distance from the middle of the view and by zoom, which stands in for height. Farther off is duller too.
- **Engines** share one recording, played faster or slower for the revs (`ENGINES`), at most six at once. `WORK` adds the noise of the job itself, such as a combine threshing.
- **Rain, wind and thunder** follow `Skies`, so they match what's on screen. Thunder waits a bit after its flash.
- Sounds keep to your clock, not the farm's, so nothing speeds up at 60x. They hush when paused and while days fly by.

## Speed

Moving the view must stay smooth at every zoom. The graphics card is the limit, not the rules or the panels.
- Time it while **panning**, at zooms 60, 150, 420 and 900, with tall corn in every field, at 3440x1440. A still camera hides problems. Use the card's own timer (`EXT_disjoint_timer_query_webgl2`), and take turns with the version before.
- Set the picture's size before every single measurement (a tab can quietly shrink it), check that corn is really standing (`soil.stand(day)`), and use a fresh browser tab for each version.
- Check what else is using the card first (`nvidia-smi pmon -c 1`): the game open in another browser is enough to ruin the numbers.
- Never work out what can't be seen. In the ground's shader use `speck`, `cloudy` and `stones`, which cost nothing once finer than a pixel, and keep yard and road work inside their `if`s. `thin` in `scatter.ts` hides plants too small to see; `Country.thin` draws the woods with fewer, bigger leaves from high up.
- `seen.ts` works out what's in view. Scattered plants (`Patch`) and the ground (`Pieces`) are cut into squares, and only the squares in view are drawn. Give anything new that's scattered a `where`, so it's skipped off its fields too.
- `Crowd` in `seen.ts` does the same for things standing all over the land (the woods, weeds along walls), nearest first, and `parts` for big welded shapes that never move (fences, the yard's trees). Give either a new one of its kind.
- Grass is drawn with fewer, wider blades once they're finer than a pixel (`thinGrass` in `scenery.ts`).
- The shade under trees is redrawn a batch a frame (`treeshade.ts`), into a spare picture that's swapped in when it's whole.
- `pace.ts` eases the sharpness of the land, down to 70%, when frames keep coming late and the card is why. Late frames decide it, not the card's timer: with the screen setting the pace, the timer counts waiting as work and reads about 6.8 ms on a half-idle card. To time the card properly, turn the browser's frame limit off. It's a safety net: a change that leans on it is too slow. Measure at full sharpness.
- **Run speed test** in the Testing menu flies over the cattle, the yard and a field at six heights, at full sharpness, and gives frames a second and the card's time at each.
- Counting triangles and draws (`renderer.info`) needs no graphics card, so it works in a cloud copy. Times from there mean nothing for a real card.
- Lamps share a fixed set of lights (`Spots` in `lights.ts`). Never add a light with a machine: a different number of lights makes the card rebuild every shader, which froze the game for seconds.
- Spread big redraws over several frames (the weed map in `weeds.ts`, the wide ground maps in `trace.ts`), and stop a search as soon as the answer can't change (`dubinsFirst`, `nextPass`).
- The ground draws after everything solid, so nothing is spent on what trees and roofs hide.

## Commits

- Never stash or check out older code here while the game is open in a browser: it reloads into the old code and saves over the farm. Try risky changes in a copy of the folder, on another port.
- Each finished round of work gets one commit, once the typecheck and all tests pass. The message says in plain words what changed for the player.
- Work goes in through pull requests, merged as soon as they're ready and their tests pass, and then pulled down to Hudson's computer. A merge to `master` also publishes the game as a website (`.github/workflows/deploy.yml`).
- The first game, a different one played on a satellite map, is in the history under the tag `old-game`.

## Worth knowing

- `Stage.warmUp` draws everything once at load, so nothing stutters the first time it appears.
- Two materials with the same shader-editing code need their own `customProgramCacheKey`, or three.js silently shares one shader between them.
- The preview pane slows a page to a few frames a second while hidden. Drive `window.__farm` by hand to test.
