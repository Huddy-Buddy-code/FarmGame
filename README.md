# Farm Sim 2.0

A 2.5D farm you run like a strategy game, on real land at true size. Fixed camera angle, real 3D machines. Pick tractors, right-click to send them, queue up jobs, and place buildings. Take the wheel when you feel like it. Services happen on their own once a tractor arrives; you wait, you don't hold a button.

**Play:** double-click `start-game.bat`. It opens the game in your browser at http://localhost:5180.

## What's in it so far

A yard and four real fields (about 58 acres). Two tractors, a combine, two plows, a planter, a drill, a sprayer and two grain wagons, with bigger ones and a pickup to buy. Two crops, corn and spring wheat, each through a full year: plow or disc, plant, spray, watch it grow, harvest with wagons hauling, then store or sell. Every machine and tool has a home to go back to, in the yard or in a shed or barn bay. Orders and queues, fuel, washing, repairs, paint, a logbook, and sheds, grain bins, fuel tanks and wash pads you can place, turn, move and sell.
The farm saves itself. There's a beef herd to feed, grow, buy and sell. You can hear the engines, the weather and the cattle, with volume sliders in the Menu. Every machine needs a driver: you, Dale, or people you hire, each with their own skills, wage and habits, and work in the fields stops at dark. Not yet: selling or trading in machines.

## Controls

- **Left click** picks; drag a box for several. **Right click** sends them: ground, station, shed or plow. On a field it opens a menu that follows the crop: plow, plant, harvest, haul. **Shift** adds to the list; Shift + right click on a field skips the menu and drops a waypoint.
- Clicking a **To do** card gives the job to whoever would finish it first, and never drops what a busy machine is on. Refuel, wash and repair go to the front of the list, then the machine goes back to work.
- The **Jobs** panel shows what each tractor is doing now in full, then its waiting jobs on one line each, with fuel and money for the whole list below. Hover a waiting job for the × to remove it. Keep both panels to one line a row; the full text goes in the tooltip.
- **Right-drag, WASD** slide the view; **wheel** zooms; **1-9** pick a tractor (again to go to it).
- **P** work a field, **U** unload grain, **R** refuel, **C** wash, **T** repair, **G** go home, **H** hitch or put away, **X** stop, **F** take the wheel.
- **B** build; **R** / **Shift R** turn a building; **Esc** backs out. **Space** pauses, **M** opens the menu, **L** changes the light, **J** opens the calendar, **V** the forecast, **K** the crew.

## The folders

| | |
|---|---|
| `src/game/` | The rules of the farm |
| `src/view/` | How it's drawn |
| `src/ui/` | Panels and controls |
| `src/sound/` | What you hear, and the recordings |
| `tests/` | Automatic checks that the rules still work |
| `docs/` | [How it plays](docs/how-it-plays.md) and [how it's built](docs/how-its-built.md) |

Two more stay on your own computer and never go to GitHub: `Archive-gitignore/` for things kept just in case, and `Temp-gitignore/` for screenshots, demos and scraps, which you can empty at any time.

## For working on it

- `npm run dev` runs the game, `npm run typecheck` and `npm test` check it, `npm run build` makes the website.
- Aerial photos: USDA and USGS, public domain. Photo textures: Poly Haven, free for any use (`src/view/photos/README.md`). Sound recordings: public domain (`src/sound/files/README.md`).
