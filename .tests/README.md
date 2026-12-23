# Tests

These play the real game in an invisible copy of Chrome and check about 1,100
things: that menus fit on every screen size, that runs land on the right
leaderboard, that Realms gates are always passable, and so on.

## Running them

You need [Node](https://nodejs.org) 22 or newer and Google Chrome. There is
nothing to install.

```
npm test
```

It takes several minutes and ends with either `All … checks passed` or the
name of what failed. Useful variations:

| Command | What it does |
|---|---|
| `npm test -- realms` | only the suites with "realms" in their name |
| `npm test -- --screenshots` | also saves pictures to `.tests/screenshots/` (not committed) |
| `npm test -- --jobs 1` | one browser at a time instead of two, for a slow or busy computer |
| `node .tests/check-source.js` | only the instant checks: syntax, version strings and the publish list |
| `node .tests/suites/realms-mode.js` | one suite directly, with everything it prints |

If Chrome isn't found, set `CHROME_PATH` to where it is.

They also run by themselves on every pull request
(`.github/workflows/tests.yml`). The result shows at the bottom of the pull
request; the **Details** link has the full output.

## When something fails

`FAIL close reachable 915x412` names the check; search for those words in
`.tests/suites/` to find it. Either the game broke, or the game changed on
purpose and the check needs updating to match.

The tests wait on real time (countdowns, menus sliding in), so a very busy
computer can make one miss its moment. A failed suite is therefore run once
more on its own at the end. A real bug fails both times. "Passed on the second
try" is always reported: once is a busy computer, repeatedly is worth a look.
For the same reason, don't raise `--jobs` above 2.

## What's here

| File | What it covers |
|---|---|
| `run-all.js` | runs everything below |
| `check-source.js` | the game's script and `sw.js` have no syntax errors; the three version strings agree; every file the game uses is on the publish list |
| `compare-classic.js` | whether Classic plays exactly as it does on `main` |
| `suites/layout-and-pause.js` | game box, FILL SCREEN, notches, settings, pause button |
| `suites/ground-on-every-screen.js` | the ground and score on 15 screen sizes |
| `suites/menus-on-short-screens.js` | leaderboard, shop and results on 16 screen sizes |
| `suites/continue-and-casual-board.js` | watch-an-ad-to-continue and the casual leaderboard |
| `suites/coin-doubler.js` | 2× coins runs: which board, which wallet, network failures |
| `suites/realms-mode.js` | Realms: menu switch, leaderboard, portals, passing scenery |
| `suites/realms-regressions.js` | bugs found while reviewing v0.48.0 |
| `suites/bot-flights.js` | a bot flies every tier and world, checking each gate is fair |
| `lib/` | starts Chrome and a private server, and wires the tests into the game |

`compare-classic.js` never fails the run. A balance change is *supposed* to
make Classic play differently; the point is to notice when a change that
wasn't meant to touch Classic did.

## Safety

The tests never touch the live site or its leaderboard. The game is served from
this computer, the leaderboard is the real function running over a list in
memory, and Chrome is started unable to look up any outside address. Any
attempt to reach one fails the suite.

These files aren't on the public site: Netlify publishes only the files listed
in `netlify/build-site.js`. (The dot in the folder's name dates from when it
published the whole repo and skipped only names starting with a dot.)

## Adding a check

Add it to the suite it belongs with, or create a new file in `suites/`; it is
picked up automatically. `game('score')` reads or runs anything inside the
game, `load({ w, h, seed })` opens it on a given screen with a given save, and
`check(condition, 'name', detail)` records the result.

The tests rely on the game's internal names. If one is renamed, the suite stops
with an error naming it. If `lib/instrument.js` says it can't find something,
the start or end of the game's script changed.
