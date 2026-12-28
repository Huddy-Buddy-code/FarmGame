# Farm Sim 2.0: instructions for Claude

A 2.5D farm you run like a strategy game, on real land at true size. Start with
`README.md`; the detail is in `docs/how-it-plays.md` and `docs/how-its-built.md`.
Keep those two up to date as part of any change they describe.

## Checking work

- Run `npm run typecheck` and `npm test` first: they're cheap and catch most things.
- Then look at anything visual in Browser Preview (`farm-sim-2` in
  `.claude/launch.json`, port 5180) rather than asking Hudson to check it.
- If the preview truly hangs, say what set it off and fall back to typecheck and
  tests. Don't keep retrying, and don't ban the preview: that's Hudson's call.
- Hudson's own farm is saved at `localhost:5180`. Test on a separate one by adding
  `?farm=test` to the address.
- Hudson is often playing while you work, and every edit to `src/` reloads the
  game. Do bigger changes in a copy of the folder on another port, then bring the
  finished files over in one go. Never stash or check out old code here.

## Editing

- **Never edit source files with PowerShell** (`Set-Content`, `Out-File`, `>`).
  Windows PowerShell 5.1 re-encodes the file and garbles every special character.
- Check `git diff --stat` before committing. Far more lines than you changed means
  something re-encoded a file: undo it and start again.
- Moving the view must stay smooth. Time any visual change as the Speed section of
  `docs/how-its-built.md` says.
- Old saves must keep opening. New saved data has to be optional, or raise `VERSION`.

## Commits

- One local commit per finished round, once typecheck and all tests pass, with a
  plain-words message about what changed for the player.
- Push only when Hudson asks. A push to `master` also publishes the website.
