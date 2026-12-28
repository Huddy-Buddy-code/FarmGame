# Sound recordings

All are real recordings released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/): free for any use, no credit required. They come from the npm package [game-sound-effects](https://www.npmjs.com/package/game-sound-effects) 0.2.6, which took them from [Freesound](https://freesound.org) (through the FSD50K dataset) and [OpenGameArt](https://opengameart.org).

| File | Original | What was done to it |
|---|---|---|
| `engine` | `freesound/generator-1`, a six-cylinder diesel at about 1,530 rpm | deeper, evened out, made into a loop |
| `rain` | `opengameart/rain-2` | made into a loop |
| `wind` | `opengameart/wind-4` | made into a loop |
| `thunder` | `opengameart/thunder-1` | ends faded |
| `cow` | `opengameart/cow-1` | trimmed |

Each loop has 0.15 seconds of itself added to both ends, because browsers start an MP3 at slightly different points. Its true length is in `LOOPS` in `sound.ts`; change them together.
