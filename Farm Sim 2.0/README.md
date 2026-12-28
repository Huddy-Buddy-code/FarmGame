# Farm Sim 2.0

A ground-up rebuild. The old game in the parent folder is reference only; nothing here depends on it.

**Play:** double-click `start-game.bat`, or run `npm run dev` here (port 5180).

## The idea
A 2.5D farm you run like a strategy game, on real land at true size. Fixed camera angle, real 3D machines. Pick tractors, right-click to send them, queue up jobs, and place buildings. Take the wheel when you feel like it. Services happen on their own once a tractor arrives; you wait, you don't hold a button.

## What's in it so far
A yard and four real fields (about 58 acres). Two tractors, a combine, two plows, a planter, a drill, a sprayer and two grain wagons, with bigger ones and a pickup to buy. Two crops, corn and spring wheat, each through a full year: plow or disc, plant, spray, watch it grow, harvest with wagons hauling, then store or sell. Every machine and tool has a home to go back to, in the yard or in a shed or barn bay. Orders and queues, fuel, washing, repairs, paint, a logbook, and sheds, grain bins, fuel tanks and wash pads you can place, turn, move and sell.
The farm saves itself. There's a beef herd to feed, grow, buy and sell. Not yet: sound, hired hands, selling or trading in machines.

## The corn year
- The game starts April 18. Plant April 15 to June 5; April 20 to May 10 yields best.
- **Skip ahead** (click the date) lets days go by in a few seconds. Working machines hold still, then carry on; a field job stops if its season has passed.
- Corn ripens in about 125 days. It starts wet and dries in the field to 15%; wet corn weighs in lighter. From November the stalks go down and it loses more every day.
- Goldie the combine holds 240 bushels, a wagon 480, the old bins 4,500. With no wagon around, the combine takes its own load in.
- **Unloading on the go:** at about 75% full the combine calls a wagon, which drives beside it on the side that's already cut. The wagon stops about 30 m before the end of the row and waits there until the combine has turned and is well into the next one. It can only ride along on every other row, and not on the field edges, where the combine still stops to unload. The numbers are `ROLLING` in `config.ts`.
- The elevator down the road pays the day's price, lowest from fall to spring and highest in early July.
- There is one planter. A tractor that needs it waits, or takes it from one that's idle.
- All the numbers are in `src/game/crop.ts` and `config.ts`.

## The weather
`src/game/weather.ts` has the rules and `src/view/skies.ts` how it looks. A year's weather comes from the year's number alone, hour by hour, so the forecast is always right and nothing needs saving but weather you call up and whether it's switched off.
- **Ground:** rain soaks in and dries over a day or two, faster when it's warm and windy. Plowing, planting and harvest each have their own limit (`LIMIT`). A machine caught by rain finishes its row, waits with the engine off, and carries on by itself. Frozen ground carries the combine.
- **Corn:** summer rain moves the yield between 84% and 110%, best near 14 inches from June through August. Storms can lay ripe corn flat, never more than 15% of it in a year. The first week of a new farm is always dry.
- **Machines:** mud builds faster on wet ground, and paint fades faster in rain and snow. Sheds keep it off.
- **On screen:** the bar shows the sky now; click it (or press `V`) for five days ahead. The Jobs times already count waiting for dry ground.
- **Menu:** "Turn the weather off" makes it fair and dry for good.
- The tests in `tests/help.ts` switch the weather off, so they can count on dry ground. `weather.sim.ts` and `weather.work.sim.ts` test the weather itself.

## Homes
- Click a parked tool, a tractor or the combine and choose **New home**, then click a bay or open ground. Or click a shed or the barn and pick who lives in each bay. One owner per bay.
- **Put away** (`H`) takes the tool to its home. **Go home** (`G`) empties the wagon, puts the tool away, then parks the machine. **Leave it here** in the right-click menu drops a tool on the spot and doesn't change its home.
- If something is in the way, it parks close by and still remembers its home. Homes inside a shed move with the shed.

## Testing tools
Click the date (or press `J`): jump to any day or hour, season buttons, **Finish every job now**, **Add $100,000**, and buttons that bring on any weather. Jumping changes only the date (`Farm.jump`): no wear, and corn looks as it would that day.

## Controls
- **Left click** picks; drag a box for several. **Right click** sends them: ground, station, shed or plow. On a field it opens a menu that follows the crop: plow, plant, harvest, haul. **Shift** adds to the list; Shift + right click on a field skips the menu and drops a waypoint.
- Clicking a **To do** card gives the job to whoever would finish it first, and never drops what a busy machine is on. Refuel, wash and repair go to the front of the list, then the machine goes back to work.
- The **Jobs** panel shows what each tractor is doing now in full, then its waiting jobs on one line each, with fuel and money for the whole list below. Hover a waiting job for the × to remove it. Keep both panels to one line a row; the full text goes in the tooltip.
- **Right-drag, WASD** slide the view; **wheel** zooms; **1-9** pick a tractor (again to go to it).
- **P** work a field, **U** unload grain, **R** refuel, **C** wash, **T** repair, **G** go home, **H** hitch or put away, **X** stop, **F** take the wheel.
- **B** build; **R** / **Shift R** turn a building; **Esc** backs out. **Space** pauses, **M** opens the menu, **L** changes the light, **J** opens the calendar, **V** the forecast.

## The land
`src/game/land.ts` holds the real fields and gravel roads around a farmstead in Story County, Iowa, traced from the public aerial photo in photo pixels. To add a field, trace its outline there; plowing, routes, clicks and drawing all follow. The third number on a corner is how wide to round it (in meters; under 8 stays sharp), and `wear` lets the sides drift a little. `woods.ts` marks where the photo shows trees, so the driver goes around them. Only the farmyard itself is made up.

Work goes round the edge of a field in laps, and in straight rows across the middle. A lap that never bends tighter than a machine can follow is one closed loop, done in a single trip; a sharp corner splits it, and the machine lifts and turns there. `soil.ts` plans both, and `dubins.ts` (`guiding`) works out where the tractor must drive so the tool behind it stays on the line. Square corners have a radius of 18 to 19.5 m (`FIELDS` in `land.ts`): much tighter and the inside lap can't be driven in one go. If you change a field's outline, raise `SHAPE` in `soil.ts` and keep the old outline, so saved farms carry over. The laps (`HEADLAND_STRIPS`, four of them) are also where machines turn between rows, in one round turn. Only where that doesn't fit, or for a machine too big for it, does `turns.ts` find a way that backs up. Machines keep off planted ground, from fresh seed to ripe corn: `route.ts` steers trips around it (`Roads.planted`), and the first lap starts wherever the last row ends, going over a bit twice rather than driving back across the seed. In the laps (`BEND` in `trace.ts`), corn, stubble and row marks follow the edge too.

Every field has a gravel entrance over the ditch, and a landing beside it where wagons wait. They're `ROADS`, `LANDINGS` and `CROSSINGS` in `land.ts`; a new field needs all three, plus a `LAP_START` a good way past the landing. `route.ts` prices each kind of ground (gravel cheap, field edges dear, ditches dearest), so machines take the entrance without being told to. `tests/lanes.sim.ts` holds them to it.

If a save loses what state a field was in, `Soil.retrace` works it out again from the furrows, seed rows and cut strips on the ground.

`ground.ts` draws the land around the fields. Its color is our own grass; the aerial photo only adds soft light and dark, so nothing in the photo shows a hard edge. The `roads` map says how far each spot is from the middle of a road, which places wheel tracks, loose stone, ditches and ragged verges. The yard's two-rut paths are painted into the plan there.

`relief.ts` gives the land its shape: raised roads, ditches, gentle rises, and level pads under buildings. The game's rules know nothing about it and work on a flat map; it only lifts what's drawn. Everything on the ground follows it by itself. Machines are stiff, so `stand()` tilts them as a whole. Anything that turns a spot on screen into a spot on the farm, or back, goes through `Stage.groundAt` and `toScreen`.

`yard.ts` paints how the yard has been used (wheel lanes, crushed stone, oil, trampled grass) and plants weeds along walls and posts. `clutter.ts` has the pallets, scrap, tires and pickup; each pile disappears when something is built or parked on its spot. How worn a building looks is the `age` given to `propMaterial` in `kit.ts`.

Everything is true size, and 1x is real time (a 10-acre field is close to two hours of plowing), so speeds go up to 60x.

## Saving
- The farm saves itself every half minute, after days are skipped, and when the page is closed or hidden. **Menu** has "Save now" and "Start a new farm".
- Saves live in the browser you play in, one farm each. `src/ui/store.ts` writes them. Regular saves use the browser's database, which can't finish while a page closes, so the closing save goes in localStorage (`flat.ts` squeezes it to fit); `Farm.pack()` and `Farm.unpack()` decide what's in them.
- Everything comes back, half-done jobs included. If the shape of a save ever changes, raise `VERSION` in `farm.ts` and say how to read the old one, or old farms won't open (they are set aside, not deleted).
- Add `?farm=test` to the address to play a separate farm. Use it for testing, so nobody's real farm gets touched.

## Looks
**Menu** (or `L`) changes the light and weather (`src/view/looks.ts`). Pictures are in `looks/`, including a before-and-after of the softer world.
- The light **follows the weather** unless the player picks a look by hand. `Skies` starts from Clear day and blends in the others: Dust & sun in dry spells, Harvest evening late on a clear day, then its own grey, rain, storm, fog and snow. Rain, snow and wet ground show under a picked look too.
- **Clear day** is what it all starts from, and the one to judge colors in: get grass, soil and crops right there first, since the others are only light and grading on top. The browser remembers a look only once the player picks one.
- **Lying snow** is in `view/snow.ts`: drifts, color and tracks, shared by the ground, the fields and the banks along walls and fences (`view/banks.ts`). Grass and stubble sink into it by its real depth. A tire mark made in snow keeps, as a negative seed, how much had fallen by then (`Sky.fell`, which also tells one winter from the next), so about two inches of new snow hides it.
- The ground shader uses all 16 pictures Windows allows it. To add another, make it a layer of one that's there, as the land and road maps do.
- `shade.uWet` and `shade.uSnow` (0 to 1) reach every surface: puddles, dark soil, snow in the furrows and on roofs and parked machines. Falling rain and snow, fog and lightning are drawn over the finished picture in `finish.ts`, so they cost the same at every zoom.
- All are set in a real place. `country.ts` loads public USDA/USGS aerial photos of Story County, Iowa while playing (needs internet; falls back to plain ground), shifts them from summer to late fall, and stands 3D trees where the photo shows woods. `finish.ts` adds contact shading, haze and film grain.
- Machines and buildings are the modern set only. `shapes.ts` has the tractor and combine bodies. The old set and the "Model farm" look were removed; the code as it was then is in `attic/before-modern-only.zip`.

Buildings and machines cast crisp shadows. Trees use soft shade instead (`treeshade.ts`). `trees.ts` grows them: limbs that fork and taper, with leaf clusters at the ends, and drooping tiers for spruces. The woods use a lighter version (`far`) of the same trees. The breeze is measured in real meters and is meant to be barely there.

## Big machines
Bought from **Build > Buy machines** (`WARES` in `config.ts`), up to `most` of each: the 380 Dually, the 640 Quad (it bends in the middle to steer), the 8-bottom plow, the 16-row planter, the 880 Harvester, and the tools below. `MAKES` holds what each machine can do. The models are in `bigrigs.ts` and `wide.ts`.

- Only the big tractors can pull the big plow and planter (`Tractor.pulls`). They can pull everything else too.
- Big tools fold for the road (`Tool.open`, `Tractor.fold`), standing still at the field to do it. They're too tall for a roof (`fits`), so they live outdoors, and so does the harvester.
- The big plow and planter swing on a pin behind the tractor. `Tool.frame` is where one really points, and it works the ground from there (`toolPose`), not from the tractor.
- A strip is four bottoms or rows. Big tools do two or four strips at once: `soil.passesFor` groups the ordinary strips, so big and little machines can share a field. Each four rows shut off on their own, and the harvester's end snouts reach out 30 cm, since a wide head sits skewed in a bend.
- `CombinePlan` in `harvest.ts` is what sets one combine apart from another. Its corn head is a separate `Head`, with its own fold, and the grain header (`grainhead.ts`) goes on in its place.
- `Tractor.auger` is where the spout reaches. Everything about unloading works from it.
- Each tractor adds four lights to the scene, which every surface pays for. That's the reason for the limits; time panning before raising it.

## The rest of the line
`RIGS` in `config.ts` has every tool: what it does, its size, how it hitches and what its work takes. `MODELS` in `stage.ts` says which model draws it (`tillage.ts`, `sprayers.ts`, `haulers.ts`).

- **Disc:** a quicker way than plowing to get stubble ready. It leaves more weeds (`Soil.rough`).
- **Drills:** wheat needs one, corn needs a planter (`toolFor`). Every farm has an old drill; the air drill does four times as much.
- **Spraying:** weeds come up with every crop. They hardly matter early and take up to 20% of corn or 14% of wheat by the time the crop is tall, more on disced ground (`weedLoss` in `crop.ts`). There's a window: after the weeds are up, before the crop is too tall to drive over. It needs a dry, calm day. Crops that were up before there were weeds count as clean.
- `weeds.ts` draws the weeds near the camera, and `soilart.ts` tints the ground between the rows from afar. Sprayed strips turn yellow over a few days.
- **Grain cart:** 1,000 bushels with its own auger, behind a big tractor. **Gooseneck trailer:** 460 bushels at road speed, behind the pickup only (`truck`).
- **Pickup:** carries fuel to machines that run low in the field, by itself when it's idle (`Tractor.refill`). It's nobody's real model; keep it, and every machine, free of real names and badges.
- Shiny metal (roughness 0.2 or less) is left out of the worn-iron photo in `kit.ts`, so chrome and aluminum stay bright.

## Photo textures
Gravel, stony dirt, peeling paint, corrugated tin, galvanized iron, straw and concrete come from photographs (`src/view/photos.ts`; sources and license in `src/view/photos/README.md`). Everything else is still drawn by the game.

- Colors are used relative to each photo's average, so the code still sets the color, and a photo fades to plain color from afar.
- All of them share one stack of pictures, because the ground shader is at its limit of 16. That's also why the yard's two maps are now one (`tYard`).
- `propMaterial` puts peeling paint on anything as rough as `WOOD`, by age, and ribs on anything with a roughness of exactly 0.42 (`TIN`, `SHEET`). The same trick picks the photo for `GALV` (grain bins), `HAY`, `CONCRETE` and `FLOOR` (concrete with sawn joints), so use those by name and keep their numbers to themselves.

## Machine lights
`src/view/lights.ts` has them all. Drivers switch on at dusk whenever the engine is running: a far and a near beam ahead, two work lights angled back over the implement, and red tail lights. A tractor's amber beacon turns when it's on the move after dark, outside field work.

The combine's two beacons mean one thing, day or night: it has called a wagon, or has one under the spout (`Tractor.signaling`). Each turn throws a beam out of both sides. They turn on your clock, so they don't become a blur at 60x.

Lights stay in the scene at zero when off, since adding or removing one rebuilds every material. The start of the file swaps in a spot-light loop that skips lights that are off or out of reach; without it the frame rate halves.

## Grass
`src/view/grass.ts` photographs thousands of blades once, at load, onto a square that repeats across the ground. Real blades (`scenery.ts`) stand on it only near the camera, thinning out one by one with distance. Ground and blades take their color from the same `grassColor()`, so never tint one without the other, or the patch shows.

## Soil
- `src/game/marks.ts` is the lasting record: every furrow and tire track as a shape, with straight runs merged into one. A plow bottom only marks the ground while it's down and moving forward.
- `src/view/trace.ts` draws that record into four maps: fine around the camera, coarser further out, coarsest for the whole land. The near three wrap around as the camera moves, so only newly seen strips get drawn. Cost doesn't grow with more land or more machines.
- `src/view/soilart.ts` turns the maps into shaped ground: one mesh that follows the camera, finest in the middle. `Curl` is the slice of earth rolling off each blade.
- `src/view/scatter.ts` does the same for stalks, grass and clods: one patch that wraps around the camera. Things fade by distance from the camera, before the patch ends, so its square edge never shows.
- Turned soil starts dark and dries paler over the day. Jumping ahead with `J` dries it too. The map of the whole land is too coarse for furrows (its dots are as wide as one), so `trace.ts` draws averages there (`uDot`), measured from the finer maps; if you change the furrow's shape, measure again, or wide bands or a color step will show from afar. The plow throws soil toward ground that's already turned.

## Cattle

Eight cows and their calves to start with, in a fenced pasture west of the house. Cows calve each spring, calves grow, and you haul them to the sale barn down the road.

- **Rules:** `src/game/herd.ts`. Where they go and what they're doing: they graze by day, rest at midday, lie down at night, drink, and eat hay when the grass is dead.
- **Upkeep:** `Herd.newDay`. Green grass feeds 12 (`CATTLE.grass`), and the rest is hay, which is bought by the load and reorders itself unless turned off. Short of hay they lose weight and don't calve, but never die. Weights, prices and calving days are in `src/game/stock.ts`.
- **Hauling:** the `cattle` order. The stock trailer pulls up along the fence just past the gate (`Herd.stop`, `saleStop`), so nobody has to back up, and they walk on and off by themselves (`Herd.lead`, `walk`). Stopped halfway, whoever's aboard stays aboard, and going home lets them out first.
- **Pasture:** `openPasture` takes the first of `PLACES` with nothing standing or parked on it, or none. Machines route round it, and nothing can be built or parked there.
- **Looks:** `cowshape.ts` builds the body from soft lumps wrapped in one skin, `cow.ts` colors and poses it (hooves stay where they're planted), and `cattle.ts` draws the fence, gate, tank and hay.
- They move at their own pace however fast the clock runs (`Cattle.update`), and only cows near the view are posed.
- Tests: `cattle.sim.ts`, `market.sim.ts`.

## Getting around

Nothing drives through anything: walls, trees, brush, poles, fences, bales, clutter, the woods, or another machine.

- **What's solid:** `src/game/solid.ts`. Add anything new that stands on the ground to `SCENERY` (or `CLUTTER`), or give a building `walls`. The views draw from the same lists, so what you see is what you hit.
- **Finding a way:** `route.ts`. A map of how far it is to the nearest solid thing makes checking a spot one look. It first tries a direct curve, then a quick way along the map, and only if a machine and what it tows won't fit does it search with real steering, backing up included.
- **Other machines:** parked ones are routed round. Moving ones are watched for as far as it takes to stop (`Tractor.coming`, `Farm.inTheWay`). Blocked for a few seconds, a machine finds another way, and asks idle ones to move over. Two stuck behind each other: one backs off, and if it can't, the other does.
- **Keeping it fast:** a hard search is a generator (`Roads.planning`) that does a little each step, so the picture never waits for it. Others may be searching in between, so read `roads.forced` right after your own search ends. A spot shut in on all sides is spotted at once (`shutIn`) instead of searching the whole farm.
- **Homes:** `whyNotHome` refuses spots a tractor couldn't hitch up in, or that block the pump, wash pad or shop.
- Tests: `collide.sim.ts`, which checks every outline all through a run (`bumps.ts`).

## Wheat

- Rules for each crop are in `CROPS` (`crop.ts`): `CORN` and `WHEAT`. Wheat goes in from March 20, is ripe around the start of August and shatters from September. It costs less to plant than corn and earns less.
- A field's crop is `soil.crop`. A field that's part planted always gets more of the same.
- **Rotation:** a crop that follows a different one yields 20% more (`ROTATION`). That is just enough for wheat then corn to beat corn twice. `soil.grew` is the last crop harvested off a field, `soil.after` what came before the one in it now, and `soil.rotates(crop)` says if the bonus applies. The same crop again loses nothing.
- The header a combine has on is `Tool.cuts`. Sent to cut the other crop, it empties its tank and goes to the shop for the other header first (`Tractor.swapHead`); the panel has a button for it too.
- Grain never mixes: `Tool.crop` and `Building.crop` say what's aboard or in store, and `roomIn(b, crop)` is 0 for the wrong one.
- Saves from before wheat have none of these, which means corn.
- `corn.ts` draws both crops. Wheat has its own pictures on the same cards, an extra card between each two rows, and stems of its own close up, which are also its stubble. In shaders, `cornAt` sets `wheaty`.

## Corn
`src/view/corn.ts` draws it three ways: whole plants near the camera, cut-out pictures of rows further off, and painted ground from way up. The pictures are taken at load from the game's own camera angle. `cornTone` sets how patchy a stand looks, and is shared by all three. The levels swap plant by plant with distance and share one set of colors and shading (`cornColor`, `cornDeep`, `cornFar`), so the switch doesn't show. Ground under tall corn is painted shaded and ignores the corn's shadow. Tires only knock corn down once it's standing (`FLATTENS` in `marks.ts`). All of them read the soil maps, so corn disappears exactly where the combine has cut. `season()` in `crop.ts` sets how green the grass and trees are.

## Where things are
- `src/game/`: the rules. No graphics, fully tested. Start with `config.ts` (all the numbers) and `farm.ts`. `tractor.ts` carries out orders, `route.ts` finds the way, `forecast.ts` estimates how long orders take (tests hold it to within 10% on every field), `buildings.ts` is what can be built.
- `src/view/`: the picture. `machines.ts` is the tractor and plow, `harvest.ts` the planter, wagon and combine, `ground.ts` the yard, grass and roads, `structures.ts` the placeable buildings, `overlay.ts` rings and routes.
- `src/ui/`: `controls.ts` turns clicks and keys into orders, `hud.ts` is the panels, `minimap.ts` the corner map.
- `tests/*.sim.ts`: named that way so the old game's test run doesn't pick them up. Each field has its own file so they run at once.

## Speed
Moving the view must stay smooth at every zoom. The graphics card is the limit, not the rules or the panels.
- Time it while **panning**, at zooms 60, 150, 420 and 900, with tall corn in every field, at 3440x1440. A still camera hides problems. Use the card's own timer (`EXT_disjoint_timer_query_webgl2`), and take turns with the version before.
- Set the picture's size before every single measurement (a tab can quietly shrink it), check that corn is really standing (`soil.stand(day)`), and use a fresh browser tab for each version.
- Check what else is using the card first (`nvidia-smi pmon -c 1`): the game open in another browser is enough to ruin the numbers.
- Never work out what can't be seen. In the ground's shader use `speck`, `cloudy` and `stones`, which cost nothing once finer than a pixel, and keep yard and road work inside their `if`s. `thin` in `scatter.ts` hides plants too small to see; `Country.thin` draws the woods with fewer, bigger leaves from high up.
- `seen.ts` works out what's in view. Scattered plants (`Patch`) and the ground (`Pieces`) are cut into squares, and only the squares in view are drawn. Give anything new that's scattered a `where`, so it's skipped off its fields too.
- Lamps share a fixed set of lights (`Spots` in `lights.ts`). Never add a light with a machine: a different number of lights makes the card rebuild every shader, which froze the game for seconds.
- Spread big redraws over several frames (the weed map in `weeds.ts`, the wide ground maps in `trace.ts`), and stop a search as soon as the answer can't change (`dubinsFirst`, `nextPass`).
- The ground draws after everything solid, so nothing is spent on what trees and roofs hide.

## Commits
- Never stash or check out older code here while the game is open in a browser: it reloads into the old code and saves over the farm. Try risky changes in a copy of the folder, on another port.
- Each finished round of work gets one local commit on `master`, once the typecheck and all tests pass. The message says in plain words what changed for the player.
- Commits stay on this computer. Pushing to GitHub happens only when Hudson asks.
- `git log --oneline -- "Farm Sim 2.0"` in the parent folder lists them.

## Worth knowing
- `Stage.warmUp` draws everything once at load, so nothing stutters the first time it appears.
- Two materials with the same shader-editing code need their own `customProgramCacheKey`, or three.js silently shares one shader between them.
- The preview pane slows a page to a few frames a second while hidden. Drive `window.__farm` by hand to test.
