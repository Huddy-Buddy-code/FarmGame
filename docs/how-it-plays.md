# How it plays

The rules of the farm, and where each one lives in the code. How it's built is in [how-its-built.md](how-its-built.md).

## The corn year

- The game starts April 18. Plant April 15 to June 5; April 20 to May 10 yields best.
- **Skip ahead** (click the date) lets days go by in a few seconds. Working machines hold still, then carry on; a field job stops if its season has passed.
- **Next day** (in the bar, or `N`) plays on to 7:30 the next morning as fast as the computer can, and everyone works until dark, then starts again at first light (`Controls.nextDay`, `rush`). With nobody busy it just skips the day. Press it again, or `Esc`, to stop.
- Corn ripens in about 125 days. It starts wet and dries in the field to 15%; wet corn weighs in lighter. From November the stalks go down and it loses more every day.
- Seen close up, corn and wheat tip back and ride into the header as it cuts them, with bits of leaf and chaff flying. From farther off the crop simply goes.
- Fields have lush and pale patches, and the pale ones ripen first. That's only for looks, not a sign of yield. Gusts of wind cross the crop as lighter waves, and leaves glow when the sun is low behind them.
- Goldie the combine holds 240 bushels, a wagon 480, the old bins 4,500. With no wagon around, the combine takes its own load in.
- **Unloading on the go:** at about 75% full the combine calls a wagon, which drives beside it on the side that's already cut. The wagon stops about 30 m before the end of the row and waits there until the combine has turned and is well into the next one. It can only ride along on every other row, and not on the field edges, where the combine still stops to unload. The numbers are `ROLLING` in `config.ts`.
- The elevator down the road pays the day's price, lowest from fall to spring and highest in early July.
- There is one planter. A tractor that needs it waits, or takes it from one that's idle.
- All the numbers are in `src/game/crops/crop.ts` and `src/game/config.ts`.

## Wheat

- Rules for each crop are in `CROPS` (`crop.ts`): `CORN` and `WHEAT`. Wheat goes in from March 20, is ripe around the start of August and shatters from September. It costs less to plant than corn and earns less.
- A field's crop is `soil.crop`. A field that's part planted always gets more of the same.
- **Rotation:** a crop that follows a different one yields 20% more (`ROTATION`). That is just enough for wheat then corn to beat corn twice. `soil.grew` is the last crop harvested off a field, `soil.after` what came before the one in it now, and `soil.rotates(crop)` says if the bonus applies. The same crop again loses nothing.
- The header a combine has on is `Tool.cuts`. Sent to cut the other crop, it empties its tank and goes to the shop for the other header first (`Tractor.swapHead`); the panel has a button for it too.
- Grain never mixes: `Tool.crop` and `Building.crop` say what's aboard or in store, and `roomIn(b, crop)` is 0 for the wrong one.
- Saves from before wheat have none of these, which means corn.
- `corn.ts` draws both crops. Wheat has its own pictures on the same cards, an extra card between each two rows, and stems of its own close up, which are also its stubble. In shaders, `cornAt` sets `wheaty`.

## Hired hands

`src/game/crew.ts` has the rules. Every machine with a job needs someone in the seat (`Tractor.hand`). You and Dale come with the farm, and up to six more can be hired from **Buy > Crew** (`K`).

- **Skills**, from 1 to 5: field work and harvest set how fast they go (6% a point), a poor harvester spills up to 3% of the grain, and care sets how fast parts wear. At 3 everything goes at its ordinary pace. Skills grow slowly with practice.
- **Habits**, one each (`HABITS`): early bird, night owl, lead foot, easy on the throttle, long lunch, tidy.
- **Pay** is by the hour, only while they're at work: not at night, in the rain, or with nothing to do. Hiring costs 20 hours of pay, once. With no money left, only you will start a job. New people are looking each month, worked out from the date alone.
- **Who drives what:** the best free person for the job (`Crew.pick`), unless the job names someone (`by` in `Order`) or they've been told to drive one machine first (`Hand.rides`). Someone stuck waiting for a minute and a half gets out and drives a machine that needs them. A wagon doesn't take a driver until its combine has one, or two people could wait on each other forever.
- **Dark:** field work, hauling, selling and cattle stop from 7 PM to 6:30 AM (`WORKDAY`), at the end of the row, right where they are. Fuel, repairs, parking and moving still go on. The times on the job board count the night.
- Losing its driver, a machine starts its list again from where it stands (`Tractor.startAgain`), just as it does when a farm is opened.
- Driving a machine yourself takes you off whatever you were on.
- Most tests use farms with `crew.free`, where machines need nobody. `hands.test.ts` tests the crew.

## The job board

One panel on the right (`src/ui/board.ts`, and `todo`, `jobs` and `finished` in `hud.ts`): each machine's list, what needs doing, and what's done.

- **From a tractor:** with a machine picked, click a field (either button) for its jobs. A click starts one now, Shift+click lines it up after the others, and clicking one that's lined up takes it off (`Controls.press`). Each lights up with its place in line.
- **From the board or a field:** click jobs to number them, pick who does them, and press Start (`Controls.setUp`, `Plan`; `then` is what follows the first job). Shift+click on the board sends the best machine without asking.
- **Which tool:** a lit job with more than one tool for it shows them all, and says which need a big tractor or are in use (`toolChoice`, `Controls.retool`, `planTool`). A job that names a tool waits for that one. Once a machine is working, it keeps the one it has.
- `Controls.steps` is every job a field could use now, with why not. Planting bare ground puts plowing on the list first. It's plowed or disced, and one crop or the other.
- Planting waits for whoever else has that field to plow, and does the rest of its own list first (`Tractor.plowing`).
- **Checking off:** `Farm.finish` records a job and tells the board, once, whoever finishes it. The ring closes, the job is struck out, the field's edge lights up (`Overlay.glow`) and two notes play, a little higher each time that day. Planting a field with nothing left to do, or getting one in, gets a banner and a chord. The board holds still meanwhile (`SAVOR`).
- `Farm.finished` keeps today's and yesterday's, and is saved.

## What a machine is waiting on

- `waitingOn` in `src/ui/waiting.ts` puts it into words, for the label over the machine, its card, the job board and the Crew list. Anything new that shows a wait should use it too.
- If it's waiting on another machine (`Tractor.waitsOn`), it says what that one's doing, and follows on if that one's waiting as well: "Waiting for Goldie to fill up. Goldie: Stopped for the night." The card has a button to go and look at it.
- With no driver, it says who's in which seat (`Crew.whyNobody`).
- Stopped for someone in its way counts once it's more than 3 seconds (`Tractor.stoppedFor`).
- In the code, start a wait with `wait(text, on)`, so the machine it's on is never left out.

## The weather

`src/game/crops/weather.ts` has the rules and `src/view/sky/skies.ts` how it looks. A year's weather comes from the year's number alone, hour by hour, so the forecast is always right and nothing needs saving but weather you call up and whether it's switched off.
- **Ground:** rain soaks in and dries over a day or two, faster when it's warm and windy. Plowing, planting and harvest each have their own limit (`LIMIT`). A machine caught by rain finishes its row, waits with the engine off, and carries on by itself. Frozen ground carries the combine.
- **Corn:** summer rain moves the yield between 84% and 110%, best near 14 inches from June through August. Storms can lay ripe corn flat, never more than 15% of it in a year. The first week of a new farm is always dry.
- **Machines:** mud builds faster on wet ground, and paint fades faster in rain and snow. Sheds keep it off.
- **On screen:** the bar shows the sky now; click it (or press `V`) for five days ahead. The times on the job board already count waiting for dry ground.
- "Turn the weather off", in the forecast panel, makes it fair and dry for good.
- The tests in `tests/help/help.ts` switch the weather off, so they can count on dry ground. `weather.test.ts` and `weather.work.test.ts` test the weather itself.

## Sound

- You hear what's near the middle of the view: engines that rev up under load, rain, wind, thunder after the lightning, and the cattle. Zoom in to hear a machine up close; from high up they fade away.
- Calves have higher voices, and mothers and calves answer each other. They're quieter at night, and bawl more when the hay runs out.
- The **Menu** has a volume slider for everything and one each for engines, weather, cattle and jobs done. The browser remembers them (`src/sound/`).
- Sound starts with your first click or key press, and stops while the game is paused.

## Cattle

Eight cows and their calves to start with, in a fenced pasture west of the house. Cows calve each spring, calves grow, and you haul them to the sale barn down the road.

- **Rules:** `src/game/cattle/herd.ts`. Where they go and what they're doing: they graze by day, rest at midday, lie down at night, drink, and eat hay when the grass is dead.
- **Upkeep:** `Herd.newDay`. Green grass feeds 12 (`CATTLE.grass`), and the rest is hay, which is bought by the load and reorders itself unless turned off. Short of hay they lose weight and don't calve, but never die. Weights, prices and calving days are in `src/game/cattle/stock.ts`.
- **Hauling:** the `cattle` order. The stock trailer pulls up along the fence just past the gate (`Herd.stop`, `saleStop`), so nobody has to back up, and they walk on and off by themselves (`Herd.lead`, `walk`). Stopped halfway, whoever's aboard stays aboard, and going home lets them out first.
- **Pasture:** `openPasture` takes the first of `PLACES` with nothing standing or parked on it, or none. Machines route round it, and nothing can be built or parked there.
- **Breeds:** seven (`BREEDS`). The breed sets color and markings, and each cow's number sets the rest: shade, face, eye patches, spots, horns, build and curl. So she looks the same every time, and old saves get the variety too. Calves mostly take after their mothers (`calfOf`). It makes no difference to price or weight.
- **Looks:** `cowshape.ts` builds the body from soft lumps wrapped in one skin, `cow.ts` colors and poses it (hooves stay where they're planted), and `cattle.ts` draws the fence, gate, tank and hay.
- They move at their own pace however fast the clock runs (`Cattle.update`), and only cows near the view are posed.
- Tests: `cattle.test.ts`, `market.test.ts`.

## Homes

- The card has one line for each machine, the tractor and then the tool behind it: its name and where it lives, **Show home** (moves the view there) and **Park** (sends it there). **Park** is greyed out as **Parked** once it's home (`Hud.homeRow`).
- To give it a new home, click its name on that line (marked **Change**), then click a bay or open ground. Or click a shed or the barn and pick who lives in each bay. One owner per bay.
- **Park** on the tool's line (`H`) takes the tool to its home. **Park** on the tractor's line (`G`) empties the wagon, puts the tool away, then parks the machine. With several machines picked, these are the **Put away** and **Go home** buttons. **Leave it here** in the right-click menu drops a tool on the spot and doesn't change its home.
- If something is in the way, it parks close by and still remembers its home. Homes inside a shed move with the shed.

## Big machines

Bought from **Buy > Machines** and **Tools** (`WARES` in `config.ts`), up to `most` of each: the 380 Dually, the 640 Quad (it bends in the middle to steer, both halves swinging about the joint, and both axles leave one set of tracks), the 8-bottom plow, the 16-row planter, the 880 Harvester, and the tools below. `MAKES` holds what each machine can do. The models are in `bigrigs.ts`, `wide.ts` and `harvesters.ts`.

- Only the big tractors can pull the big plow and planter (`Tractor.pulls`). They can pull everything else too.
- Big tools fold for the road (`Tool.open`, `Tractor.fold`), standing still at the field to do it. They're too tall for a roof (`fits`), so they live outdoors, and so does the harvester.
- The big plow and planter swing on a pin behind the tractor. `Tool.frame` is where one really points, and it works the ground from there (`toolPose`), not from the tractor.
- A strip is four bottoms or rows. Big tools do two or four strips at once: `soil.passesFor` groups the ordinary strips, so big and little machines can share a field. Each four rows shut off on their own, and the harvester's end snouts reach out 30 cm, since a wide head sits skewed in a bend.
- `CombinePlan` in `combine.ts` is what sets one combine apart from another. Its corn head is a separate `Head`, with its own fold, and the grain header (`grainhead.ts`) goes on in its place.
- `Tractor.auger` is where the spout reaches. Everything about unloading works from it.
- Each tractor adds four lights to the scene, which every surface pays for. That's the reason for the limits; time panning before raising it.

## The rest of the line

`RIGS` in `config.ts` has every tool: what it does, its size, how it hitches and what its work takes. `MODELS` in `stage.ts` says which model draws it (`tillage.ts`, `sprayers.ts`, `spreaders.ts`, `haulers.ts`).

- **Disc:** a quicker way than plowing to get stubble ready. It leaves more weeds (`Soil.rough`). Clods and straw boil up off both ranks of blades as it works, and it leaves the ground in low ridges strewn with clods, with a bigger ridge and furrow where one gang ends.
- **Drills:** wheat needs one, corn needs a planter (`toolFor`). Every farm has an old drill; the air drill does four times as much.
- **Fertilizing:** corn wants 180 pounds of nitrogen an acre, wheat 110, and ground that's had none has 55 (`FEED` in `crop.ts`). A field left at 55 still makes about 76% of its corn, or 88% of its wheat. It goes on once the ground is worked up, or on a crop that's still short enough to drive over. Fed what it wants, a crop leaves the ground at 55 again; half of anything unused washes out over winter. Seed and fertilizer used to be one price, and still add up to the same. Crops that were up before there was fertilizer count as fed. Either spreader throws granules right across the width it works, 6.4 m or 12.8 m, and looks the same at any game speed.
- **Spraying:** weeds come up with every crop. They hardly matter early and take up to 20% of corn or 14% of wheat by the time the crop is tall, more on disced ground (`weedLoss` in `crop.ts`). There's a window: after the weeds are up, before the crop is too tall to drive over. It needs a dry, calm day. Crops that were up before there were weeds count as clean.
- `weeds.ts` draws the weeds near the camera, and `soilart.ts` tints the ground between the rows from afar. Sprayed strips turn yellow over a few days.
- **Grain cart:** 1,000 bushels with its own auger, behind a big tractor. **Gooseneck trailer:** 460 bushels at road speed, behind the pickup only (`truck`).
- **Pickup:** carries fuel to machines that run low in the field, by itself when it's idle (`Tractor.refill`). It's nobody's real model; keep it, and every machine, free of real names and badges.
- Shiny metal (roughness 0.2 or less) is left out of the worn-iron photo in `kit.ts`, so chrome and aluminum stay bright.

## The panels

- **The bar:** date (skip ahead), weather, speed, **Next day**, money, **Buy**, **Menu**. One panel opens at a time, under the bar, and `Esc` closes it.
- **Buy** has a tab each for buildings, machines, tools, cattle and the crew. **Menu** has saving, the list of keys (`HELP` in `hud.ts`: keep it true) and how the farm looks.
- **The card** (bottom left) is whatever's picked. It should always offer what you'd want to do next: a tank, wash pad or shop lists who needs it, and a field has its jobs.
- **A field's card** says how the crop, nitrogen, weeds and ground are doing, then lists its jobs. Clicking jobs opens the choice of tractor, driver and tools (combine and wagons for a harvest), with the best free pair already picked. The numbers behind it all come after.
- **History**, under it, has what's been done this season (`soil.when`) and up to 12 past seasons (`soil.past`), with yield, profit, and what held it back.
- Say only what's true today: a crop that isn't ripe is "on course for" its bushels.
- The bar is close to its limit. After adding to it, check it against the job board at every width in the `@media` rules.

## Saving

- The farm saves itself every half minute, after days are skipped, and when the page is closed or hidden. **Menu** has "Save now" and "Start a new farm".
- Saves live in the browser you play in, one farm each. `src/ui/store.ts` writes them. Regular saves use the browser's database, which can't finish while a page closes, so the closing save goes in localStorage (`flat.ts` squeezes it to fit); `Farm.pack()` and `Farm.unpack()` decide what's in them.
- Everything comes back, half-done jobs included. If the shape of a save ever changes, raise `VERSION` in `farm.ts` and say how to read the old one, or old farms won't open (they are set aside, not deleted).
- Add `?farm=test` to the address to play a separate farm. Use it for testing, so nobody's real farm gets touched.

## Frame rate

The counter in the top right corner shows frames a second, updated twice a second. It turns red when the game falls more than 5% behind your screen.

## Testing tools

The **Testing** button (or `Y`), on your own computer and on the website alike: jump to any day or hour, season buttons, **Finish every job now**, **Add $100,000**, and buttons that bring on any weather. Jumping changes only the date (`Farm.jump`): no wear, and corn looks as it would that day. The menu also shows how fast the game is running, and **Run speed test** flies over the farm at every height and says where it's slow.
