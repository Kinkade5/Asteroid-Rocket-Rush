# Rocket Rush

Flappy-style web game: dodge asteroid pairs, collect coins, grab powerups.
Mobile-first, PWA-enabled. Currently at v0.48.0.
Shipping on Google Play as a TWA (`com.astralgamer.rocketrush`) — in closed testing.

Architecture note (v0.24.0): no longer purely single-file — the global
leaderboard added `netlify/functions/leaderboard.js` (Netlify Blobs store,
per-tier Top 100, name charset allowlist + normalized profanity blocklist),
plus `package.json` (@netlify/blobs) and `netlify.toml`. The game itself
(index.html) is still build-free. Leaderboard fails soft offline. Spec:
`leaderboard-design.md`. Function can't run under plain http-server — test
via Netlify deploy previews (branch PRs) or `netlify dev`.

Live: https://asteroidrocketrush.netlify.app

## Architecture

Single-file game. No build step, no framework.

- **`index.html`** — HTML + `<style>` + `<script>` all inline. ~11,000 lines. The entire game.
- **`sw.js`** — Service worker. `CACHE_NAME` must bump on every release.
- **`manifest.json`** — PWA manifest. Rarely changes.

Deploys via GitHub → Netlify on push to main. **Only the files listed in
`netlify/build-site.js` are published** (copied to `dist/`). A new image, sound
or page the game uses must be added there. The deploy and `npm test` both fail
if they spot one missing, but can't see names put together in code
(`'sounds/' + name`), srcset lists or names with spaces. The repo itself is
still public on GitHub.

## Conventions

- **Comments explain the *why*** — balance reasoning, migration notes, version history. Don't strip them. When changing a block, add a version-tagged comment describing the reason.
- **Shape-preserving save migrations** — `loadUpgrades()` merges defaults with stored data. Adding a new upgrade = new key in `DEFAULT_UPGRADES`, existing saves auto-adopt tier 0. When *renaming* a key, add targeted migration to copy old → new and delete old.
- **Named tier progressions** — upgrade labels like "Stock → Turbo Injectors → Afterburners → Overdrive Reactor" instead of "T0/T1/T2/T3".
- **Hidden-via-flag for dormant features** — `MASTER_SHOP_AVAILABLE = false` keeps Phase 4 scaffolding in main codebase without exposing it to players.

## Release checklist

For every version bump X.Y.Z:

1. Bump 3 version strings:
   - `<div class="version-badge" id="versionBadge">vX.Y.Z</div>` in HTML
   - `const GAME_VERSION = 'vX.Y.Z';` in JS
   - `const CACHE_NAME = 'rocket-rush-vX.Y.Z';` in sw.js
2. Make code changes.
3. Run `npm test` (needs Chrome; several minutes). It includes the syntax
   check and fails if the three version strings disagree. It also says whether
   Classic plays differently from `main`: make sure that matches what the
   release meant to do.
4. Grep for stale version strings before shipping (comments, docs).
5. Add a version-tagged comment on any block you modified explaining the change.

## Tests

`.tests/` plays the real `index.html` in headless Chrome, about 1,100 checks. Same
run on every pull request (`.github/workflows/tests.yml`). How to run, read and
extend them: `.tests/README.md`.

- **Add checks with the feature**, in the suite it belongs to. The suites use the
  game's internal names, so renaming a variable or an element id can mean
  updating a suite in the same PR.
- **No dependencies.** Plain Node + installed Chrome. Don't add any to
  `package.json`: Netlify installs those on every deploy.
- **Never against the live site.** The suites run the real leaderboard function
  over an in-memory store, and Chrome is started unable to reach other hosts.
- **Keep things off the public site with the list in `netlify/build-site.js`,
  not with 404 rules.** A `/tests/*` rule was tried and leaked: rules are
  case-sensitive, file lookup isn't, so `/Tests/README.md` was still served.
- Two browsers at once is the limit; four caused false failures. A failed suite
  is retried once alone, and a pass on the second try is reported as such.
- **Not covered**: a real phone, the Play Store app, audio, and the service
  worker (replaced by a no-op in the tests).

## Key structures

Inside `index.html`:

- `DIFFICULTIES` — Beginner, Intermediate, Expert, Master (last is locked).
- `UPGRADE_DEFS` + `TIER_VALUES` — 14 shop upgrades, 5 categories (Shield / Magnet / Multiplier / Hangar / Hyperfocus). Max tier 3.
- `MASTER_UPGRADE_DEFS` — NG+ capstones (Stars currency). Gated behind `MASTER_SHOP_AVAILABLE = false` until Phase 4.
- `Audio` module (IIFE) — localStorage-backed. Exposes `Audio.play.coinGold()` etc.
- `Accessibility` module (IIFE) — Reduce Motion. Exposes `shakeScale()`, `flashScale()`, `particleScale()`, `sweepScale()`.
- `REALMS` (rules) + `REALM_LOOKS` / `BACKDROPS` / `GATE_ART` (art) — Realms mode worlds. Adding one = an entry in each.
- `SKY_ART` / `GROUND_ART` — passing scenery ("sightings"), listed per world in `REALM_LOOKS`.
- Game loop — `update(dt)` for logic, `render(dt)` for canvas draws. Separate raw dt (rocket physics) from `sdt` (world scroll, which Hyperfocus scales).

## Save data (localStorage)

| Key | Type |
|---|---|
| `rocketRushUpgrades` | Upgrade tiers object |
| `rocketRushMasterUpgrades` | NG+ capstone booleans |
| `rocketRushBankedCoins` | Integer wallet |
| `rocketRushStars` | Integer Stars (note: NOT `rocketRushBankedStars` — this table said so until v0.35.0 and it was wrong) |
| `rocketRushLifetimeCoins` | Monotonic total |
| `rocketRushDifficulty` | Selected tier id |
| `rocketRushAudio` | Music/SFX flags (this table said `rocketRushAudioSettings` until v0.45.0 — wrong) |
| `rocketRushAccessibility` | Reduce Motion flag |
| `rocketRushShopMaxedSeen` | One-shot celebration flag |
| `rocketRushUpgradeAffordableSeen` | Per-upgrade NEW! badge state |
| `rocketRushMasterUnlockSeen` | Master difficulty unlock toast flag |
| `rocketRushMasterEnabled` | v0.30.0 — per-capstone on/off (owned ≠ active) |
| `rocketRushPowerupFilters` | v0.30.0 — per-type powerup spawn allowlist |
| `rocketRushFilterUnlocked` | v0.32.0 — per-type filter switch bought with ✦ |
| `rocketRushMasterMilestoneIdx` | v0.33.0 — highest Master ✦ milestone already paid |
| `rocketRushMasterUpgrades.master_assist` | v0.35.0 — Master Assist tier 0-3 (integer, unlike the sibling capstone booleans) |
| `rocketRushTutorialRewarded` | v0.36.0 — one-shot flag; tutorial completion bonus pays once ever |
| `rocketRushCoinDoubler` | v0.38.0 — `{runs, day, grants}` for the dormant rewarded-ad coin doubler |
| `rocketRushSkillTreeGrandfatheredLive` | v0.46.0 — lines exempt from tree edges; written only when `SKILL_TREE_ENABLED` is true (renamed from `rocketRushSkillTreeGrandfathered`, which playtest loads used to write and is now deleted on sight) |
| `rocketRushDisplay` | v0.47.0 — `{fillScreen}`; absent until the player touches the switch (default follows orientation) |
| `rocketRushCasualRecords` | v0.47.0 — `{score, asteroids, submitted}` per tier, for runs that used an ad (continued, or since v0.47.1 flown with 2× coins) |
| `rocketRushMode` | v0.48.0 — `classic` / `realms`; absent until the player touches the switch (drives the NEW tag) |
| `rocketRushRealmsRecords` | v0.48.0 — `{score, asteroids, submitted}` per tier, for Realms runs |

## Recent history (v0.18.0 → v0.48.0)

1. **v0.18.0**: Rebuilt "Deflection Field" (repulsion) into "Guidance System" (gap centering).
2. **v0.19.0**: Added velocity damping to fix oscillation.
3. **v0.20.0**: Tuning pass + Full Autopilot capstone in Master Shop (dormant until Phase 4).
4. **v0.20.1**: Guidance damping + deadzone tuning ("erratic feel" fix).
5. **v0.21.0**: Silver coins middle tier (bronze/silver/gold economy) + Guidance strength tap-down.
6. **v0.21.1**: Pre-launch 3-2-1-GO countdown on every run start and retry (`STATE.COUNTDOWN`).
7. **v0.22.0–v0.25.0**: Phase 4 (NG+) — see the Phase 4 section above.
8. **v0.25.1**: Leaderboard — mobile Enter-key submission.
9. **v0.25.2**: Leaderboard root-cause fix — submissions were gated on all-time
   local best instead of best-*submitted* (`rocketRushBestSubmittedByTier`).
   Unlocking Master requires a 5000+ Expert score, so every progressed player
   had an Expert local best their normal runs couldn't beat — silently blocking
   the entire Expert board.
10. **v0.26.0–v0.28.0**: Play Store Phases A–C — see the TWA section above.
11. **v0.28.1**: Background-audio fix (first closed-testing bug report) — music
    kept playing after the app was backgrounded or closed. Nothing touched the
    audio graph on hide: the sequencer kept queueing beats, ~500ms of notes were
    already scheduled on the audio clock, and the persistent thrust oscillator
    is stopped by `syncThrustSound()` from the update loop, which is frozen
    while hidden. Fix is `Audio.suspendAll()` / `Audio.wake()` on
    `visibilitychange` + `pagehide`/`pageshow` — suspending the AudioContext is
    the only thing that silences already-queued notes. Deliberately
    state-independent: the old auto-pause only fired from `STATE.PLAY`, so
    backgrounding from the menu left music running.
12. **v0.28.2**: Eager music start (second closed-testing report — "music
    doesn't start until the screen is touched"). Chrome's autoplay policy
    exempts *installed* web apps (TWA/home-screen PWA) but the game never
    tried: `Audio.init()` only ran inside input handlers. Now attempts init on
    `load`; if the context comes up `running` (exemption applies) music starts
    immediately, if `suspended` (plain tab) the old first-gesture path takes
    over unchanged. Companion hardening: `tone()`/`noise()` bail while the
    clock is halted so pre-gesture/backgrounded SFX can't pile up and fire
    stale on resume — except when a `resume()` is in flight (`resumePending`),
    which keeps the first tap's own click SFX audible.
13. **v0.28.3**: Eager start, second attempt — tester still silent on launch.
    v0.28.2's probe was wrong: Chrome can create the context **suspended at
    load even where autoplay is permitted**, so state-at-creation proves
    nothing. `Audio.eagerStart()` calls `ctx.resume()` regardless: permitted →
    resolves immediately, music with no gesture; blocked → Chrome parks the
    promise until the first gesture, making it equivalent to the old
    behavior (`!musicRunning` prevents a double-start next to `wake()`).
    The parked resume deliberately does NOT set `resumePending`, and
    `begin()` re-checks `document.hidden` at resolve time so a late
    resolution can't start music over the launcher.
14. **v0.28.4**: TEMPORARY diagnostic (tester still silent after v0.28.3) —
    the version badge ticks `Audio.debugState()` every 500ms:
    `none|suspended|running` + `♪` when the sequencer is live. Answers, on
    real hardware, (a) is the update actually installed and (b) what Chrome
    decided about autoplay. Remove `debugState()` + the badge ticker once
    the launch-music mystery is closed.
15. **v0.28.5**: Global first-gesture audio unlock. The v0.28.4 badge gave
    the verdict: `suspended` at launch — Chrome genuinely blocks autoplay in
    the TWA on real hardware, so **launch music is a platform impossibility;
    music-on-first-touch is the design target.** But Brent observed the
    first tap NOT unlocking (needed a second tap on a specific control):
    `ensureAudio()` was wired per-widget (~14 call sites), a
    somebody-always-gets-missed pattern. Fix: document-level
    pointerdown/keydown listeners (capture phase — several buttons
    `stopPropagation()`) make every first gesture an audio unlock.
16. **v0.28.6**: Root cause of the two-tap bug — a **parked `resume()`** left
    over from a cold start consumed the first gesture without transitioning
    the context; only the second tap's fresh resume() actually unlocked.
    TWO eager-resume sources, both killed: (a) `eagerStart()` called
    `ctx.resume()` when suspended — now it only starts music if the context
    comes up already `running`; (b) — the sneaky one — the v0.28.1 `pageshow`
    handler called `wake()` (→ resume) on **every cold load**, because
    `pageshow` fires on first load too, not just bfcache restores. Now gated
    on `e.persisted`. Rule: **never call `resume()` outside a user gesture** —
    a parked resume is worse than no resume. Verified by counting `resume()`
    calls: 0 at load, exactly 1 on the first tap. Diagnostic badge still
    present; strip it + `debugState()` once Brent confirms one-tap on device.
17. **v0.28.7**: Removed the v0.28.4 diagnostic badge ticker + `debugState()`
    — device still needed two taps, so **the two-tap-to-start audio is
    accepted as a minor known issue** (music comes up on first interaction
    regardless; not worth more churn during the 14-day tester window). Kept
    all the substantive audio fixes underneath (v0.28.1 background suspend,
    v0.28.6 no-parked-resume hygiene). Badge back to a static version string.
    **If ever revisited**: the residual two-tap is a real-device Chrome
    resume() timing quirk that does NOT reproduce headless — the parked-resume
    theory (v0.28.6) was correct hygiene but didn't fully clear it on device;
    a genuine fix would need on-device debugging (re-add a state readout),
    not more armchair guessing.
18. **v0.29.0**: Respec — every upgrade card above Tier 0 grows a muted
    full-width `↩ REFUND +N` bar (N = 50% of all coins spent on that line,
    floored, per the line's own cost table). Two-step confirm: first tap
    arms it amber ("SURE? RESETS TO TIER 0") for 2.5s, second tap resets
    the line to T0 and banks the refund. Deliberately untouched:
    `lifetimeCoins` (monotonic), NEW!-badge seen state (monotonic max — no
    badge spam on rebuy), `shopMaxedSeen` (one-shot celebration stays
    consumed). Refunding Guidance below T3 leaves an owned Full Autopilot
    inert (strength multiplies a 0), not revoked. First of the three-part
    feature batch (respec → Master-shop toggles → platinum coins).
19. **v0.30.0**: Master-shop toggles, part 2 of the batch. Two independent
    switch systems, both defaulting ON so existing saves are unchanged:
    - **ACTIVE** section — per-capstone on/off for OWNED capstones
      (`rocketRushMasterEnabled`). Ownership is never revoked; this only
      gates the effect. All three effect sites now go through
      `isCapstoneActive(id)` (owned && enabled) instead of bare
      `masterUpgrades.x === true`, so a site can't miss the switch. Section
      is hidden until at least one capstone is owned.
    - **POWERUP SPAWNS** section — per-type spawn filters
      (`rocketRushPowerupFilters`). `spawnPowerup()`'s three inline
      threshold chains became explicit weight tables; filtered types drop to
      weight 0 and the survivors renormalize (relative ratios preserved).
      Spawns nothing when no type is eligible — including the subtle case of
      "only shield enabled while shield-capped" (weight 0). Filters do NOT
      disable the underlying shop upgrades.
    Verified with a parity harness that extracts both the old (git
    `origin/main`) and new `spawnPowerup` and samples 40k spawns each: with
    all filters on, distributions match within 0.5pp across all three shield
    states. Note the pre-existing single "variety reroll" flattens observed
    frequencies away from the raw weights — expected, unchanged.
20. **v0.31.0**: Platinum coins, part 3 of 3. A fourth coin tier (bronze <
    silver < gold < platinum) worth **2× gold**, unlocked by a new
    **Platinum Extraction** upgrade (`double.platinum`, MULTIPLIER
    category, own premium curve `PLATINUM_COSTS = [0,900,4000,14000]`).
    Tiers raise the per-pair spawn chance (`platinumChance
    [0,0.10,0.20,0.32]`), never the value — the payout stays a known
    quantity so the risk read at the moment of the dive doesn't shift.
    **Placement is the feature**: rolled independently of the in-gap coin,
    platinum spawns in the open corridor AFTER the pair (`x + width + 42`,
    mid-corridor even at the 140px minimum spacing) pinned to the top
    (y 34-54) or bottom (y 532-550) edge — never in the opening. The player
    must leave the safe gap-to-gap line and recover before the next pair;
    the bottom band is the greedy one since the floor kills outright.
    Widest glow (3.4×) + blue-white face + a 5-layer rising chime so the
    rarest coin reads and sounds distinct at the screen edge.
    Verified by extracting the real `spawnAsteroidPair`/`makeCoin` and
    simulating 6,000 pairs: T0 spawns zero, T3 measures 31.8% vs the 32%
    table, and platinum never lands inside its own or the next asteroid
    column, never in the mid-screen band, always clear of the floor.
21. **v0.32.0**: Powerup filters became a **paid** feature. They shipped free
    in v0.30.0, but they're stronger than they look: `spawnPowerup()`
    renormalizes after removing a type, so switching three off concentrates
    ~100% of spawns onto the fourth ("disable all but 2×" is a permanent
    buff). Two-stage economy per type — `FILTER_UNLOCK_STARS` (1✦, once,
    `rocketRushFilterUnlocked`) buys that type's switch, then
    `FILTER_TOGGLE_COST` (5,000 coins) is charged on **every** flip, both
    directions. Symmetric on purpose: free re-enabling would make it a
    rental and let players re-tune the spawn table between every run for
    nothing. Cards render two states (✦ buy button when locked → switch +
    running price line when unlocked), and the switch dims with an amber
    price when the wallet can't cover a flip, so a dead switch always
    explains itself. Capstone ACTIVE toggles stay free — those only gate
    something already paid for in ✦.
22. **v0.33.0**: Balance pass — one real bug plus two tuning changes.
    - **Master ✦ farm closed (the bug)**. `grantMasterMilestoneStars()` had
      no ledger, so *every* Master run ≥2,500 paid out again — 50 routine
      6,000-point runs granted **100✦** (measured against v0.32.0). That
      made every price in the Master shop meaningless. Milestones now pay
      **once ever**, tracked by `rocketRushMasterMilestoneIdx` (an index,
      not a set — milestones ascend, so clearing a high one implies the
      lower ones and a single int can't desync). Ladder deepened to
      `[2500, 5000, 10000, 20000, 35000, 50000, 75000]` = 7✦ lifetime, so
      Master stays the primary ✦ path per the NG+ design intent. Migration
      seeds the ledger from the player's best Master score: no clawback of
      banked ✦, but no retroactive windfall for milestones already paid.
      Note the v0.23.0 spec explicitly said "earned per run / no
      persistence needed" — **the spec was the bug**, not the code.
    - **Phoenix Cell no longer bounces**. It applied `vy = -4.5` (launch is
      only -2.5), punting the player upward — often straight into the
      asteroid above, i.e. a save that could immediately kill you. Now it
      zeroes velocity (a *catch*). Floor deaths can't use a positional lift
      alone: at `BASE_GRAVITY` 0.52 px/frame² a 30px lift is worth ~180ms
      (measured 176ms) and a usable 0.8s would need a ~600px drop, taller
      than the play area. So floor saves get `PHOENIX_FLOOR_GRACE_MS` (900ms)
      during which the floor is non-lethal — a Phoenix-only timer, NOT
      `shieldIFrameUntil`, since the floor is meant to kill through shields.
      Verified behaviorally: +913ms survival vs. +176ms before the fix.
    - **Platinum Extraction gated behind Multiplier T2** via a new generic
      `prereq` field on `UPGRADE_DEFS` + `upgradePrereqMet()` (mirrors
      `masterPrereqMet`). Inert for the other 13 lines. Gates *purchase*
      only — refunding the prereq later leaves an owned platinum working,
      matching how the Master-shop gate behaves.
    Held for after launch: **skill tree** (restructures the whole shop and
    every save's upgrade layout — wrong thing to ship mid-closed-test),
    plus tap-to-start and a Master assist upgrade.
23. **v0.34.0**: **Tap-to-start** — pulled off the held list above ahead of
    the skill tree, because it doesn't share that feature's reason for
    being held: no save migration, no economy change, no shop
    restructuring, so it's safe to ship mid-closed-test.
    - New `STATE.READY` sits between MENU/DEAD and COUNTDOWN. `startGame()`
      now lands there and stops; the player's own tap calls the new
      `beginCountdown()`, which holds everything from the 3-2-1 beat onward
      (including the launch burst). Why: LAUNCH and RETRY are *menu
      buttons*, so the countdown used to start while the finger was still
      travelling back to the play area — the beat was partly spent
      repositioning rather than preparing.
    - READY behaves as COUNTDOWN everywhere else. loop()'s trailing `else`
      already covers it (idle float, no physics/spawning), and it was added
      to `renderPowerupBadges` and `handleBackPress` alongside COUNTDOWN.
    - **Three input paths, not one.** `handlePointerDown` is not enough:
      `touchstart` fires ~50-100ms earlier on mobile and sets `touchHandled`,
      which makes the synthetic pointerdown bail — so on the game's primary
      platform `touchstart` is the *only* handler that sees the starting
      tap. Keyboard is the third. Missing the touch path would have shipped
      a gate that silently never opens on Android.
    - The start tap deliberately falls through to `thrusting = true` rather
      than returning, preserving the existing contract that holding through
      the countdown means thrust is live the instant PLAY begins.
    - `inputLockUntil` gets a 140ms bump on entering READY so the gesture
      that pressed LAUNCH/RETRY can't also satisfy the gate it just opened.
      Reuses the existing post-death lock both input paths already respect.
    - **Esc now abandons from READY/COUNTDOWN.** Esc claimed to "mirror the
      Android back button" but only handled PLAY/PAUSED. That was harmless
      while COUNTDOWN was transient (~2.2s); READY waits indefinitely, so a
      desktop player who pressed LAUNCH by mistake had no keyboard way out.
      `handleBackPress()` already did this — this makes Esc's claim true.
    - Verified in a real browser: gate holds in READY, the same-tick tap is
      swallowed by the input lock, a later tap runs 3→2→GO→PLAY, the
      `touchstart` path advances the gate, Esc abandons cleanly (prompt
      cleared, HUD hidden, menu restored) and the run is relaunchable.
      RETRY shares `startGame()` via `bindStart`, so it's covered by
      construction.
    - **Note for future local testing**: `sw.js` is cache-first and only
      invalidates on `CACHE_NAME`. Editing index.html without bumping it
      leaves the service worker serving the *old* file — this cost real
      debugging time here (a stale page made the gate look bypassed). Clear
      it with `navigator.serviceWorker.getRegistrations()` +
      `caches.keys()` deletes, or bump `CACHE_NAME` between test builds.
24. **v0.35.0**: **Master Assist** — the last item off the v0.33.0 held
    list. Shipped live (unlike the skill tree, which stays flag-off).
    - **The only tiered line in the Master shop.** Its siblings are
      single-purchase booleans; this is an integer 0-3 with an escalating
      ✦ price (`MASTER_ASSIST_COSTS = [0,2,4,7]`, 13✦ for the full line).
      That meant a second purchase handler
      (`attemptMasterAssistPurchase`), its own card builder borrowing the
      *coin* shop's pip + "current → next" vocabulary, and its own
      section label — grouping it under CAPSTONES would imply
      single-purchase.
    - **Cumulative stages**, each softening a different edge of Master:
      `Stabilizers` (gap ramp 2.0 → 1.55), `Bulwark Plating` (+1 starting
      shield, additive on top of Reinforced Hull), `Resupply Line`
      (powerups every 9 pairs instead of 13, matching Expert). `gapMin`
      is deliberately untouched — Assist buys time to reach the 85px
      wall, it never moves the wall.
    - **Why it exists**: Master is the primary ✦ income path but also the
      only tier starting at *zero* shields with the tightest gaps and
      sparsest powerups. The tier you must survive to afford capstones
      was the one giving no margin.
    - **`masterAssistTier()` is the single chokepoint** for the
      Master-tier-only rule, and every effect getter reads through it. A
      future effect site structurally *cannot* forget the check — the
      lesson from v0.30.0, where each capstone site had to remember the
      enabled-toggle until `isCapstoneActive()` centralised it.
    - **Cannot reopen the v0.33.0 ✦ farm**: milestones pay once ever, so
      an easier Master lets a player *reach* higher milestones, never
      re-earn old ones. Lifetime milestone ✦ stays 7.
    - Verified by a harness extracting the real `DIFFICULTIES`, tuning
      tables and accessors: 29 checks — cumulative tier effects, zero
      leakage into the other three tiers at any tier, the ACTIVE toggle
      restoring byte-identical unassisted Master, stacking with
      Reinforced Hull, legacy saves adopting tier 0 unchanged, and
      escalating costs. Plus a separate invariant check that starting
      shields never exceed max across all 64 tier × hull × assist
      combinations. Browser-verified: 20✦ → 18 → 14 → 7 through all three
      tiers, pips filling, MAXED at T3, ACTIVE toggle appearing on first
      purchase and persisting both ways.
    - **Doc bug found and fixed**: the save-data table above listed the ✦
      balance key as `rocketRushBankedStars`. The code has always used
      `rocketRushStars` — the playtest recipe further down had it right,
      the table did not.
    - Remaining from the held list: only the **skill tree** (PR #28,
      flag-off — now needs renumbering to v0.37.0).
25. **v0.36.0**: **Tutorial** — menu-only, replayable, scripted.
    - **A real `DIFFICULTIES` entry** (`tutorial`) deliberately absent from
      `DIFFICULTY_ORDER`. That array is the *only* thing the difficulty
      selector and the leaderboard tier list iterate, so the tier is
      invisible in both without either needing a special case. Gap is
      300px of a 600px field with `gapRamp: 0` — it never tightens,
      because a tutorial that gets harder while you read a card would be
      self-defeating.
    - **The run is otherwise real.** Ordinary `STATE.PLAY`, real physics,
      collision, coins and rendering — what you learn has to transfer.
      Only three things differ: scripted spawns, the lesson freeze, and
      the fact that nothing is banked.
    - **`STATE.TUTORIAL_INFO`** shares loop()'s frozen branch with PAUSED.
      That's not just tidiness: powerup timers are frame-driven (`ms
      left`, decremented inside `update`), so *not calling update* is
      exactly what stops a lesson card from burning down the buff it is
      describing. A wall-clock timer would have leaked.
    - **Missed pickups re-queue.** The type stays at the head of
      `tutorialQueue` and respawns a few pairs later, so fumbling the
      magnet doesn't mean never being taught the magnet. Out-of-order
      pickups are ignored rather than consuming the wrong lesson.
    - **`goToMenu()` is the single teardown chokepoint** — it restores the
      player's real difficulty and clears the card. Every exit (QUIT, back,
      Esc, death, completion) funnels through it, so no route can strand
      `tutorial` as the active tier. `startTutorial()` deliberately does
      NOT use `setDifficulty()`, which would persist `tutorial` to
      localStorage if the app were killed mid-lesson.
    - **`gameOver()` bails before any persistence** when the tutorial is
      live — one early return covering bests, wallet, lifetime coins, ✦
      meter, Master milestones and leaderboard submission, rather than
      sprinkling guards through each and eventually missing one. It
      deliberately does *not* call `endTutorialMode()` there: the death
      animation is still reading `getDifficulty()`.
    - **Reward**: 500 coins, once ever (`rocketRushTutorialRewarded`),
      credited to `bankedCoins` but **not** `lifetimeCoins` — lifetime
      drives the NG+ reveal and ✦ meter and should only count coins picked
      up in a scored run. Same reasoning v0.29.0's respec used.
    - Verified by a harness driving the real state machine: 50 checks
      covering lesson order, missed-pickup re-queue, out-of-order pickups,
      no double-spawn, outro pacing, both hooks being no-ops outside the
      tutorial, and a source-level assertion that `gameOver` bails ahead of
      every persistence path. Browser-verified through to the WELCOME card;
      the full run couldn't be driven headlessly because a hidden Browser
      pane throttles `requestAnimationFrame` and freezes the game loop.
    - **Not playtested for feel** — pacing of the lessons and the card copy
      are unreviewed.
26. **v0.37.0**: Three fixes from Brent's first play of the tutorial.
    - **Lesson cards enforce a 3s read time** (`TUTORIAL_CARD_MIN_MS`).
      Players tap reflexively to un-freeze a stopped game, so the first tap
      after a card appeared was dismissing it unread — the lesson landed on
      nobody. `dismissTutorialCard()` now refuses input until the timer
      expires, which covers *every* route (scrim tap, Esc, Android back)
      because they all funnel through it. The continue hint counts the
      seconds down as a large dimmed numeral and deliberately does **not**
      pulse while waiting — pulsing invites the tap being refused. A
      generation counter (same idea as `countdownGen`) kills a stale ticker
      when cards change faster than the interval.
    - **Opening drop softened per tier** (`launchEaseMs` + `LAUNCH_EASE_MIN`).
      The rocket left the launch kick straight into full gravity, so every
      run began with a fast sink before the player had oriented — worst on
      the easy tiers, where the player being onboarded can least afford it.
      Gravity now starts at 0.25× and ramps linearly to full over a per-tier
      window: tutorial 1400ms, beginner 1100, intermediate 480, expert 250,
      **master 0 (untouched — its opening drop is part of the tier's
      identity)**. Measured softening of the first second's fall: 50 / 44 /
      26 / 15 / 0 %.
      A ramp rather than a stronger upward kick **on purpose**: a bigger
      kick would fling new players into the ceiling, trading one death for
      another. Only falling is softened — thrust, max velocities and gap
      geometry are untouched. Armed in `beginCountdown()` at the transition
      into PLAY, *not* in `resumeGame()`, so unpausing can't re-grant free
      sink-time. Frame-driven like the powerup timers, so a pause (or an
      open lesson card) holds the ramp instead of spending it.
    - **Tutorial button promoted.** As a muted third button it was
      invisible to the new players it exists for. It now has two
      presentations switched by `refreshTutorialCta()`, keyed on the
      completion flag: until you finish it, a taller mint CTA with a
      sub-label and a slow glow that sits **above LAUNCH**; afterwards, a
      plain secondary button back in its old slot. CSS `order` does the
      moving — no DOM surgery, no second copy of the button. Everything
      above the buttons keeps the default `order: 0`, so explicit orders of
      1-6 on the buttons alone reposition without disturbing the header.
      **Gotcha hit while building**: `#startScreen > #tutorialBtn` (two IDs)
      out-specifies `#tutorialBtn.tutorial-cta` (one ID + class), so the CTA
      rules must carry the parent selector too or `order` silently loses.
    - Verified by a new launch-ease harness (22 checks: per-tier windows,
      Master byte-identical, the ordering the brief asked for, and that the
      ramp is temporary rather than a permanent gravity nerf once terminal
      velocity is accounted for) plus browser checks of the CTA in both
      states and the read lock refusing five rapid taps then accepting one
      at 3.2s. Existing tutorial (50) and Master Assist (29) harnesses
      re-run clean.
    - **Tuning numbers are still guesses** — the ease windows and the 3s
      read time are all single-line edits.
27. **v0.38.0**: **Rewarded-ad coin doubler** — prototype, dormant behind
    `AD_REWARDS_ENABLED = false`. Watch a rewarded ad, bank 2× coins for
    your next 3 runs. Also introduces `TEST_PLAYTEST_MODE` (`?playtest=1`)
    to main — PR #28 declares an identical constant, so its rebase should
    resolve the duplicate down to this one.
    - **The constraint the whole design turns on**: coin pickups feed BOTH
      systems from one number —
      `const gained = addScore(c.value)` → score → **leaderboard**, and
      `runCoins += c.value` → wallet. So the obvious implementation
      (double the pickup) would have doubled the player's *ranked* score
      and made the global board watch-to-win. Instead the multiplier is
      applied **only at the banking step in `gameOver()`**, where `score`
      has already been finalised and is not referenced — the separation is
      structural, not a matter of remembering. The inverse already exists
      as precedent: the 2× powerup and Stellar Surplus both scale score
      while leaving the wallet untouched.
    - **`lifetimeCoins` is credited RAW, never doubled.** Lifetime drives
      the NG+ reveal and the ✦ meter, so doubling it would let ads buy
      Stars and therefore Master capstones — selling progression rather
      than convenience. Same rule as the respec refund (v0.29.0) and the
      tutorial bonus (v0.36.0).
    - **Daily cap** (`COIN_DOUBLER_MAX_DAILY = 3`, ledger keyed on the
      local calendar date) because v0.33.0 already proved this economy
      breaks when a reward loop has no ledger. Max 9 doubled runs/day.
    - Charges are consumed **in the banking path only**, so abandoned runs
      and tutorial runs (which never bank) can't burn a charge.
    - The ad itself is a **simulated panel** — no ad network is contacted.
      `grantCoinDoubler()` is deliberately free of ad-SDK detail so a real
      provider is a one-line call-site swap.
    - **TWA constraint worth remembering**: AdMob is a native Android SDK
      and a TWA has no native surface to host it. The realistic routes are
      H5 Games Ads (AdSense) for ads, and the **Digital Goods API +
      Payment Request** for IAP — the latter is Google's purpose-built
      path for TWAs, which makes IAP *easier* than ads here.
    - **Store listing currently contradicts this**: `play-store-phase-d.md`
      declares "Contains ads: No", and the description says "Free. No ads.
      No in-app purchases." Both need changing before any of this ships,
      and it should be decided *before* production release rather than
      after — users who install on that promise will review accordingly.
    - Verified by a harness: 29 checks covering grant/consume lifecycle,
      the daily cap and its date rollover, total inertness with the flag
      off (even with runs forced into the save), and source-level
      assertions that `coinBankMultiplier()` has exactly one call site,
      that it feeds `bankedCoins` and not `lifetimeCoins`, that
      `addScore()` references no doubler symbol, and that the coin pickup
      still banks/scores the same raw value. Browser-verified: grant,
      persistence, cancel-pays-nothing, cap disabling the button, and the
      button hidden entirely without `?playtest=1`.
28. **v0.39.0**: **Skill tree**, built dormant behind
    `SKILL_TREE_AVAILABLE = false` (the `MASTER_SHOP_AVAILABLE` pattern).
    The v0.33.0 hold above still stands for *shipping* it mid-closed-test;
    this lands the whole feature in main without exposing it, so going live
    post-launch is a one-line flip.
    - **What it is**: the UPGRADES tab becomes one scrolling tree — a branch
      per category, nodes chained by real prerequisite edges. Same 14
      upgrades, same tiers, same costs, same save shape. Cards are the
      existing `buildUpgradeCardHtml` output wrapped in `.skill-node`, so
      purchases, refunds, NEW! badges and prereq rows work unchanged; the
      tree is a *layout over the same cards*, not a parallel shop.
    - **Topology is data**: `SKILL_TREE_BRANCHES` (order + chains) and
      `SKILL_TREE_EDGES` (gates, keyed by dependent id). Retuning the tree
      is a single-array edit, and the drawn connectors can't disagree with
      the gating because both walk the same structure. Hangar folds in as a
      fifth branch and its standalone tab disappears (one route, not two);
      MASTER keeps its own tab — different currency, different card shape.
    - **Edge rule**: each branch's first node is ungated and every later
      node needs only a *shallow* stake in the one before (T1, except
      Reactive at T2). A guided ordering, not a toll road — verified that a
      full clear still costs exactly 106,300 coins, unchanged. Gating
      reorders purchases; it never taxes them.
    - **`double_platinum` is deliberately NOT in `SKILL_TREE_EDGES`** — it
      carries its own v0.33.0 `prereq`, which is live in the shipped game
      and must keep applying with the flag off. `effectivePrereq()` reads
      the edge table first, then falls through to `def.prereq`.
    - **Grandfathering** (`rocketRushSkillTreeGrandfathered`): the first
      time the tree is *actually live*, snapshot every line already above
      T0 and exempt those from their edges forever. Without it, a save
      sitting on Reactive T2 with Overcharge T0 would open the shop to a
      LOCKED card on an upgrade it already owns and couldn't finish the
      line — a wall dropped in front of a mid-progression player. Snapshot
      timing is the subtle part: it reads `{}` and writes nothing while the
      flag is false, because snapshotting at v0.39.0 *install* would leave
      every tier bought between now and the flip outside the exemption and
      re-create the exact wall. The honest grandfather point is when gating
      begins.
    - Verified by a harness that extracts the real `UPGRADE_DEFS`,
      `SKILL_TREE_*` tables and prereq functions out of index.html: 132
      checks covering topology integrity, edges pointing only *backward
      within a branch* (the property that guarantees the tree completes),
      exhaustive flag-off parity with v0.33.0 (only platinum ever gated),
      every edge releasing exactly on its tier, all 42 tiers reachable at
      unchanged cost, and grandfathering that exempts invested lines
      without leaking to untouched ones.
    - **Playtest via `?playtest=1`** — that param turns the tree on *and*
      lifts the NG+ gate on the MASTER tab, for that page load only. It's a
      param rather than a hardcoded `true` because (a) there's no DevTools
      on a phone and this is a mobile-first game, and (b) a temporary
      hardcoded flag is exactly how v0.28.4's diagnostic badge ended up
      needing v0.28.7 to remove it. Opt-in per load = safe to merge, no
      cleanup debt. It reveals a shop tab and grants no currency, so
      there's nothing to exploit if a player finds it.
      The MASTER lift matters because in tree mode HANGAR folds into the
      tree, so a save without NG+ sees a single tab — and
      `renderShopSegmentedControl` hides the control entirely at ≤1 tab,
      making the tab bar untestable otherwise.
      Post-launch the real switch is `SKILL_TREE_ENABLED` → `true`.
    - **Not yet playtested in a browser.**
29. **v0.40.0**: **Skin shapes** — skins can now be a different *object*,
    not just a repaint.
    - Until now `SKIN_PALETTES` supplied colours and nothing else, so every
      skin was the same rocket silhouette recoloured. `SKIN_SHAPES` adds an
      optional shape layer: SVG `d` strings → `Path2D` → filled on canvas.
      A skin with no entry draws the classic rocket exactly as before, so
      this is inert for comet/solar/void and for any future recolour.
    - **Vector, not sprites.** Path2D stays crisp at any DPI, inlines into
      the single file (no new assets, no `sw.js` cache entries), and is
      authored visually in Figma/Inkscape — hand-coding bezier curves for a
      character would be miserable, and PNGs would need @2x/@3x.
    - `fill` is either a palette slot (`hull`/`accent`/`window`) or a
      literal colour, so a shape inherits the existing flame, exhaust and
      launch plume for free and keeps working if its palette is retuned.
      `flameX` moves the thrust anchor (classic's tail is x -16).
    - `drawClassicRocketBody()` is the old body lifted out verbatim so the
      branch in `drawRocket()` reads as one line rather than wrapping 35
      lines in an `if`.
    - **Footprint is a fairness constraint, not taste.** The collision
      circle is a fixed r=14 whatever the art, so a skin much smaller than
      the classic 34×26 dies to hits that visibly missed. The demo saucer
      caught this twice in review: first pass measured 31×13.5, second
      17.3 tall, final 33.8×23.3 (within 1% / 10% of reference). Measure
      both axes, not just width.
    - Two SVG gotchas found while authoring: a circular arc (`A r r`) caps
      at a semicircle so it can't rise more than half its chord — vertical
      radius is what buys height; and a quadratic reaches only ~halfway to
      its control point, so control-point coordinates look exaggerated.
    - The `saucer` demo skin is **playtest-only** (`demo: true` → free to
      equip, never purchasable, absent without `?playtest=1`), so it has
      zero effect on the ✦ economy. It exists as a live template rather
      than dead reference code.
    - **No real art yet** — this is the pipeline, not the cosmetics.
30. **v0.41.0**: **First-upgrade coach** — the tutorial now continues past
    the run loop into the *progression* loop.
    - The tutorial taught how to fly but stopped before the thing that makes
      a player come back: earning coins and spending them. This walks them
      from "I have 500 coins" to "I own Reinforced Hull", triggered
      automatically 900ms after `completeTutorial()`.
    - **Shield chosen deliberately**: survivability is the upgrade a new
      player *feels* immediately, and the numbers already lined up — the
      tutorial's 500-coin reward comfortably covers its 200-coin first tier
      (`UPGRADE_COSTS[1]`), leaving change so the shop still feels open.
    - **Step completion is POLLED from real game state** (is the shop open?
      does `upgrades.shield.hull > 0`?) on a 180ms interval, rather than by
      intercepting taps. Consequences: the coach can't desync from reality,
      a player who navigates a different way still advances, a mis-tap
      simply doesn't advance instead of breaking the flow, and the same
      interval re-anchors the ring when the shop re-renders via innerHTML.
    - **The overlay is `pointer-events: none`** except SKIP. A cutout that
      swallows the very tap it's requesting is worse than no overlay, and
      polling means it never needs to capture anything.
    - **Works in BOTH shop layouts.** Grid mode drills SHOP → SHIELD → card
      (3 steps); skill-tree mode has no category level, so the SHIELD step
      is dropped (2 steps). Found the hard way — testing under
      `?playtest=1` turns the tree on, and the grid-only selector
      `#shopCategories [data-category="shield"]` stalled the flow. Without
      that fix the coach would have broken the day `SKILL_TREE_ENABLED`
      flipped.
    - **Degrades for repeat players.** The tutorial is replayable but its
      reward pays once ever, so a returning player may be unable to afford
      the upgrade or already own it. Both get a single honest card
      ("EARN SOME COINS" / "ALREADY MAXED") instead of a ring pointing at a
      button they can't press.
    - Always skippable, and cancelled by starting a run.
    - `window.rrStartUpgradeCoach()` is a **playtest-only** hook (absent
      without `?playtest=1`) so the coach can be re-triggered without
      sitting through a full tutorial run — useful for tuning copy on a
      real phone.
    - Browser-verified: full tree-mode flow (500 → 300 coins, hull T0 → T1,
      outro, DONE dismisses), all three grid-mode targets resolving, and
      both degradation paths.
    - **Copy is unreviewed for tone**, same caveat as the tutorial cards.
31. **v0.42.0**: Four fixes from Brent's phone playtest of the tutorial + coach.
    - **The continue tap now carries into thrust.** `showTutorialCard()`
      clears `thrusting` so the rocket doesn't drift while the card is read,
      and `dismissTutorialCard()`'s 140ms input lock then swallowed the very
      press that dismissed it. A player holding the screen got no thrust,
      had to lift and re-tap, and the rocket — already falling at full
      gravity the instant PLAY resumed — was well on its way to the floor.
      Now the dismiss starts thrust directly (the finger is demonstrably
      down; this runs from its pointerdown), zeroes `rocket.vy` as a catch,
      and re-arms the v0.37.0 gravity ramp so the world eases back in.
      The dismiss tap lands on the *scrim*, not the canvas, so the canvas's
      pointerup never fires for it — hence a **one-shot document-level
      release listener** (pointerup/touchend/pointercancel). Without it the
      thrust would stick on permanently, which is worse than the bug.
    - **Unlimited shields for the tutorial.** The pop still plays in full —
      that IS the lesson — but the charge isn't spent, so nobody strands
      themselves with nothing left and dies to the next rock mid-card.
    - **The floor is non-lethal for the tutorial.** It's the single most
      likely way a first-timer ends the run early, and ending the tutorial
      before its lessons are taught defeats the point. Checked *ahead* of
      the Phoenix path so a tutorial run can never consume the capstone;
      downward velocity is zeroed so the rocket lands rather than grinds.
    - **Coach ring coordinate-space bug.** `getBoundingClientRect()` is in
      VIEWPORT coordinates, but the ring is absolutely positioned inside
      `#wrap` — `min(100vw,480px) x min(100vh,800px)`, so letterboxed and
      *not* at 0,0 on a real phone. The ring was therefore offset by
      `#wrap`'s own origin. Fixed by subtracting the layer's rect;
      measured aligned to the exact 6px pad at a 400x100 letterbox offset.
      Two companion fixes: the 0.18s CSS transition was removed (it fought
      the 180ms reposition interval, so the ring permanently chased and
      still showed the *previous* step's box a second after advancing), and
      the target is `scrollIntoView`'d on step change since `#shopList`
      scrolls and the card can sit below the fold.
    - Harness grew to 59 checks with source-level assertions for all of the
      above, including that the dismiss no longer sets `inputLockUntil` and
      that it always registers a release listener.
32. **v0.43.0**: **Bug batch** — the eight bugs reproduced in the
    full-project review, fixed in one PR. Each was reproduced first in an
    instrumented copy of the game and re-run against the fix.
    - **Gameplay timers no longer run on the wall clock.** Shield iFrames,
      the Phoenix floor grace and the Nova coin homing window were
      `performance.now()` deadlines, so they kept expiring while the game
      was frozen. Pause mid-iFrame (or get auto-paused by a phone call, or
      have a tutorial card open) and the protection ran out behind the
      pause screen: the player resumed still overlapping the asteroid and
      lost a *second* shield to one collision (reproduced 2 → 1 → 0). All
      three are now "ms left" counters burned down in `update()`
      (`shieldIFrameMs`, `phoenixFloorGraceMs`, per-coin `homingMs`) — the
      convention the powerup timers already followed, where *not calling
      `update()`* is what holds a timer. iFrame and grace are decremented
      at the **top** of `update()`, ahead of the checks that read them, so
      a window armed in frame N is first charged frame N+1's time and the
      durations match the old deadlines (measured: 54 frames for 900ms).
      **Rule: no gameplay timer reads `performance.now()`.** What still
      does is input locks, the tutorial read-lock and render pulses.
    - **END RUN banks the run.** Quitting from the pause screen went
      straight to `abandonRunToMenu()` and silently discarded everything
      (reproduced: 1,234 coins in hand, 0 banked). It now settles through
      `gameOver({ quit: true })` — the *same* pipeline a crash uses (bests,
      Master unlock, wallet, lifetime, ✦, leaderboard, results screen)
      minus the explosion, with the title reading RUN ENDED. One pipeline
      on purpose: a second, quieter copy of the banking code would drift.
      State is still `DEAD` (the results screen, RETRY, back button and
      keyboard all key off it); `endedByQuit` only tells `render()` to keep
      drawing the rocket. Two cases still go straight to the menu: the
      tutorial (banks nothing by design) and a run with nothing in it yet
      (no score, coins or pairs) — nothing to settle, and settling would
      spend a coin-doubler charge on an empty run. The pause button is
      relabelled **QUIT → END RUN**, since it now lands on a screen that
      has its own QUIT. Android back from pause does the same, so the path
      is back → pause, back → results, back → menu. No economy change: a
      quit banks exactly what crashing at that moment would have.
    - **Thrust tracks what is held, not the last event.** Every release
      used to set `thrusting = false`, which is only right with one input
      at a time: with two thumbs down, lifting either cut thrust under the
      other, and nothing re-reads a finger that is already pressed. Now
      each source records its own hold (`heldPointers`, `activeTouches`,
      `keyHeld`, `cardDismissHold`) and a release calls
      `refreshThrustHold()`. Presses still set `thrusting` directly, so
      "hold through the countdown and thrust is live at GO" is unchanged.
      `activeTouches` is *read from* `targetTouches` on every touch event
      rather than counted, so it cannot drift; touch-type pointers are
      deliberately kept out of `heldPointers` wherever touch events exist,
      because a per-contact pointerId would sit there forever if its
      pointerup went missing. `clearThrustHolds()` replaces the scattered
      `thrusting = false; keyHeld = false` pairs (pause, lesson card,
      death, run start, menu, blur/hidden).
    - **Space/ArrowUp respect focus and overlays.** The key handler treated
      them as game input wherever focus was: typing a space into the
      leaderboard name box called `startGame()` and threw away the
      unsubmitted score (and `preventDefault()` ate the space). It also
      launched a run *underneath* an open shop, because the shop, settings
      and leaderboard are overlays on `STATE.MENU`, not states. Now text
      fields keep their keys (`isTypingTarget`) and MENU only launches when
      the start screen is frontmost (`startScreenIsFrontmost`).
    - **Only a press carries a dismissed lesson card into thrust.**
      v0.42.0 set `thrusting = true` on every dismissal and relied on a
      one-shot pointerup listener to clear it — but Esc and the Android
      back button also dismiss, and with no pointer down no release ever
      came: thrust stuck on. `dismissTutorialCard(fromPointer)` now only
      registers a hold for the scrim tap. **Supersedes v0.42.0's "always
      registers a release listener"** — that is now true only for a press.
    - **The coach derives its step instead of counting.** `coachIdx++`
      assumed the player only moves forward; and "found by querySelector"
      was taken to mean "on screen", though the shop hides panes with a
      class and leaves their markup in place. Together: browse Shield once
      before the tutorial and the coach skipped its SHIELD step and drew
      the ring around a `display:none` button (a 12px box in the corner).
      `isShown()` gates both step completion and the ring, and
      `coachStepIndex()` re-derives the step from game state every tick —
      the v0.41.0 "poll real state" idea applied to the flow position, so
      the coach follows the player backward too. The goal (hull tier above
      where they started — `hull > 0` wrongly congratulated returning T1/T2
      players on arrival) outranks the route and latches the outro. The
      900ms post-tutorial start is now a cancellable timer and refuses to
      fire outside MENU, so a quick LAUNCH can't end up with the coach
      pinned over the run.
    - **Powerup badges are rebuilt only when their structure changes.** The
      duration bar's `scaleX()` was baked into the HTML string, so the
      string differed every frame and the whole strip was re-created 60
      times a second — which also restarted the `.expiring` CSS animation
      each frame, so the "about to run out" blink never played at all. Bar
      widths are now written onto the surviving nodes.
    - **Storage that cannot throw.** With site data blocked, touching
      `window.localStorage` throws, and a few top-level reads were outside
      try/catch — one throw during init and the game never booted. The
      first statement in the IIFE now **shadows `localStorage`** with a shim
      that never throws, so all ~60 existing call sites (and future ones)
      are safe by construction rather than by remembering a try/catch.
      Refused writes land in an in-memory overlay, so a session still works
      end to end; `storagePersists` drives a one-line amber notice on the
      menu, because otherwise a player could grind a session of upgrades
      and lose them on the next launch without being told why.
    - Verified on the final build: 86 checks stepping the real game in an
      instrumented copy, 87 with touch events present, 7 with storage
      forced to throw, plus 19 Node checks running the real shim against
      hostile stores (blocked, null, read-only, failing mid-session), and a
      boot/launch smoke test of the unmodified file. Those harnesses
      lived outside the repo; tests and CI were added after v0.48.0 (see Tests).
    - **Not confirmed on a real phone.** The two-thumb fix was exercised
      with synthetic touch events in a desktop engine; the device check is
      Brent's.
    - Left for later, from the same review: the leaderboard name filter's
      false positives (TORPEDO, COCKPIT, NIGERIA… are rejected), locking
      `?playtest=1` out of production, the invisible kill floor on tall
      phones, and getting tests into the repo (done after v0.48.0).
33. **v0.44.0**: **SEND FEEDBACK button** in Settings — built for the
    production-access review, which was denied twice.
    - **Why it exists**: Google's application asks how tester feedback was
      collected and what changed because of it. Until now the honest answer
      was "testers texted Brent", and nothing inside the app invited a
      report at all. This is the in-app channel.
    - **A plain `mailto:` link, on purpose.** The game sends nothing itself:
      no form, no endpoint, no new Netlify function. The tester's own email
      app opens with a draft and *they* press send. That keeps
      `privacy.html` true as written ("no accounts, sign-ins, or contact
      details" collected by the game) and the Data Safety form unchanged —
      a feedback endpoint would have meant re-declaring both mid-review.
      Address is the one already published in the privacy policy.
    - **The draft is pre-filled** with `GAME_VERSION` and
      `navigator.userAgent`, built in JS from the single version constant
      so it can never go stale. Those two lines are what every bug report
      so far was missing ("which build?" was the whole point of the
      v0.28.4 diagnostic badge). The tester sees them and can delete them.
      The static `href` in the markup is only the no-JS fallback.
    - Sits above the privacy link and is styled as a real button, unlike
      that link — the privacy link is deliberately quiet, this is a call to
      action.
    - Browser-verified: renders in Settings, `href` decodes to the expected
      subject/body, no console errors. **Not confirmed on a phone** — in
      the TWA the link has to hand off from the custom tab to an email app,
      which is the one step a desktop engine can't show.
    - Its companion doc, a draft of the production application, was deleted
      from the repo on 2026-12-23.
34. **v0.45.0**: **Bug batch from the full-codebase review** (10 reviewers,
    every finding then adversarially re-checked; no high-severity bugs).
    - **Safe-area layout**: the inset padding sat on `html, body` together,
      so with border-box it was subtracted twice, and `#wrap` was sized from
      `100vw/100vh`, which ignores padding. On a phone with insets the game
      box overflowed the bottom of the screen. Padding is now on `body`
      only and `#wrap` is `min(100%, 480px) x min(100%, 800px)`.
    - **Phoenix floor grace actually lasts 900ms.** vy kept building to
      terminal (11) while the rocket rested on the floor, and thrust had to
      cancel all of it first — measured, the window was worth ~550ms and a
      press at 600ms+ never lifted off. The floor block now zeroes downward
      vy during the grace window, as it already did for the tutorial.
    - **Countdowns pause on background.** Auto-pause only fired from PLAY,
      so hiding the app mid 3-2-1 let the (throttled, not stopped) timer
      chain reach GO behind the launcher. Launch countdown → back to READY;
      resume countdown → back to the pause screen.
    - **The overlay lock no longer re-enables buttons disabled on purpose.**
      `setButtonsEnabled(true)` set `disabled = false` on every button,
      undoing the capped ad button and shop MAXED/LOCKED/can't-afford
      states. Hiding now marks only buttons it disabled itself
      (`data-ovl-lock`) and showing releases only those. A button's own
      logic must use `setButtonDisabled()` — **rule for new code**: never
      write `.disabled = false` directly on an overlay button. Companion:
      `hideOverlay` clears an earlier pending `gone` timer.
    - **Space/ArrowUp can't restart from DEAD before the results screen is
      up** (500ms input lock vs 700ms screen delay).
    - **Every return to the menu refreshes the wallet** (`goToMenu`), so the
      tutorial's 500-coin reward shows immediately.
    - Small ones: platinum pickups get their own burst/haptic (fell through
      to bronze); Esc ignores key-repeat (holding it paused then resumed);
      the "press back again to exit" window now closes with its hint (it
      stayed open indefinitely); integer save keys load through
      `loadSaveInt()` (NaN was sticky, and a NaN ✦ wallet passed every
      `stars < cost` check); leaderboard requests time out after 8s,
      rejected submissions say "Score not accepted" instead of "submitted"
      (and no longer `markSubmitted`), and generation tokens stop a slow
      response overwriting a newer tier list or a newer run's result line.
    - **Still open from the review** (all low): three hide/show audio races
      in `wake()`/`suspendAll()` (one is a non-gesture `resume()` on return
      before the first tap — possibly part of the two-tap issue), menu
      starfield double-speed scroll, Hyperfocus bar not resetting between
      activations, tutorial intro card lost if paused within 260ms of GO,
      post-game-over toasts firing over the next run, dormant coin-doubler
      edge cases, two-tab save clobbering, leaderboard Blobs eventual
      consistency (`consistency: 'strong'`), playtest writing the
      grandfather snapshot, keyboard/TalkBack activation (pointerdown-only),
      `loop()` not surviving an exception, 120Hz double particle emission,
      network-first service worker for navigations. **All fixed in v0.46.0.**
35. **v0.46.0**: **The remaining low-severity items from the v0.45.0 review.**
    - **Audio lifecycle tracks intent, not `ctx.state`.** `suspend()` and
      `resume()` are async and `ctx.state` only changes when they settle,
      so quick hide/show flicks raced: hide during an in-flight resume
      played music over the launcher; show during an in-flight suspend left
      the game silent. Now `wantSuspended` records the latest request and
      every settle re-checks it. **New rule on top of v0.28.6's**: a
      non-gesture path (`visibilitychange`, `pageshow`) may only resume a
      context that `suspendAll()` itself parked (`suspendedByUs`);
      `ensureAudio()` calls `wake(true)` because it IS a gesture. Before
      this, returning to the app before the first tap issued exactly the
      non-gesture `resume()` v0.28.6 banned.
      **Every gesture issues a fresh `resume()`**, even if one looks
      pending: Chrome does not always settle a resume promise (one issued
      before activation parks; one followed by `suspend()` is dropped), and
      only a new resume made with activation recovers. "Pending" is bounded
      (`resumeInFlight()`, 1s) and only the newest resume's `.then()` acts
      (`resumeGen`). The first draft skipped the resume while one was
      pending and could go silent for the whole session — caught in
      verification against real Chrome.
      Music scheduler skips beats already in the past after a stall
      instead of firing them all at once.
    - **Two-tap audio — root cause found and fixed (supersedes v0.28.7's
      "accepted known issue").** On a touchscreen, `pointerdown` and
      `touchstart` are NOT activation-triggering in Chrome; activation is
      granted on the release (`pointerup`/`touchend`). The first tap's
      `resume()` was issued on press, before activation, so it always
      parked, and nothing issued another until the second tap's press.
      That's why it never reproduced with a desktop mouse (a mouse
      pointerdown IS activation-triggering) and why v0.28.x's armchair fixes
      never landed. Reproduced headless with real CDP touch events.
      `ensureAudio()` now also runs from capture-phase `pointerup`
      (non-mouse) and `touchend`. **Needs the on-device confirmation.**
    - **`loop()` survives exceptions** (re-queue in `finally`); the first
      error is logged once and added to the SEND FEEDBACK draft.
    - **Two tabs can't clobber the save.** A `storage` event (only fired
      for OTHER tabs' writes) sets `saveOwnershipLost`: this tab's writes
      stay in the shim's in-memory overlay from then on. On the menu it just
      reloads; mid-run it shows a banner and reloads at the next
      `goToMenu()` (that run is not banked — a stale tab can't bank
      safely). The shim also flips `storagePersists` and shows the amber
      notice if writes start failing mid-session.
    - **Keyboard / TalkBack activation.** All controls bind `pointerdown`
      only; Enter and TalkBack's double-tap send a bare `click`. A single
      document bridge re-dispatches a click that had no real pointer
      press/release just before it as a `pointerdown` on the control, so
      every existing handler works unchanged. Excluded: the canvas and the
      lesson-card scrim, which treat pointerdown as the start of a HELD
      press. Settings switches got `tabindex` + `aria-labelledby`, and the
      grid shop's category tiles got `role="button"` + `tabindex` (without
      them no upgrade was reachable at all). Space on a focused `<button>`
      still goes to the game's thrust/launch handler (pre-existing); Enter
      works everywhere.
    - **Service worker: page loads are network-first** (3s timeout, cached
      fallback with `ignoreSearch`; a server 5xx also falls back to the
      cached game), so a deploy shows on the next launch rather than the
      one after. Takes effect from the launch after v0.46.0
      installs. Assets stay cache-first.
    - **Leaderboard Blobs store uses `consistency: 'strong'`** (the POST is
      a read-modify-write; a stale read dropped entries).
    - Celebration toasts (Master unlock, NG+ reveal) are cancelled when a
      run starts; an NG+ reveal that never got shown is re-offered on the
      menu (`scheduleNgPlusReveal`, idempotent).
    - Tutorial controls card is owed until shown (`tutorialIntroPending`);
      `resumeGame()` retries it.
    - Backdrop freezes in PAUSED/TUTORIAL_INFO and scrolls once per frame
      everywhere (the menu was 2×). Nebula gradient built once.
    - `focusTimeMax` resets per Hyperfocus pickup (bar and sweep).
    - Particle emission chance scales with dt (120Hz phones spawned 2×).
    - Coin doubler: one ceiling `COIN_DOUBLER_MAX_BANKED` enforced at grant
      time and on load (the load clamp used to delete charges carried over
      midnight); an empty run neither doubles nor spends a charge.
    - Skill-tree grandfather snapshot persisted only by the real
      `SKILL_TREE_ENABLED` flip, under a new key.
    - Powerup filters: a type whose switch isn't bought always spawns (the
      free v0.30.0 window left some saves with types off for 0✦).
    - Android back inside a shop category steps up one level (shared
      `shopStepBack()` / `closeShop()` with the on-screen buttons).
    - **Deliberately not done**: routing Esc through `handleBackPress()`
      (they intentionally differ in PAUSED), pausing on window `blur` (needs
      an on-device check of what the notification shade fires), a mid-run
      checkpoint for when Android kills a paused TWA, and leaderboard rate
      limiting (the design doc keeps anti-cheat intentionally light).
36. **v0.47.0**: **Pause button, fill screen, ad-continue + casual board.**
    - **On-screen pause button** (top-right). Visible whenever pressing it
      does something: live play, the launch 3-2-1 (→ READY), and the 3-2-1
      after RESUME (→ pause screen). Visibility is derived from state each
      frame (`syncPauseButton()`), and `pauseNow()` is shared with the
      backgrounding handler. Powerup badges moved down to y 58.
    - **FILL SCREEN** (Settings). `#wrap` was capped at 480×800, leaving
      bars on big phones (reported on an S24 Ultra). Default ON in portrait,
      OFF in landscape, until the player chooses. **Only the box grows — the
      field is still 360×600 units**, so difficulty and leaderboard scores
      stay comparable across phones. Never stretch the field to fill.
    - **The ground** (`drawGround()`): the strip below `BASE_H` is now a
      solid scrolling surface whose lit edge is the kill line. Previously
      blank, so players died to an invisible floor. The score sits in it
      when it fits (`--hud-bottom`, set by `resize()`).
    - `#wrap` width is also capped at 60% of its height: on short desktop
      windows the floor used to be below the visible area. Uses `cqh`
      against body's padded box, NOT `vh`, which ignores safe-area insets
      and hid the floor on tablets. A ResizeObserver re-measures when insets
      change without a resize event. Menu and Settings scroll if too tall.
    - **Watch an ad to continue** — dormant behind `AD_REWARDS_AVAILABLE`
      (`?playtest=1` shows it with the simulated ad). New
      `STATE.CONTINUE` sits between the crash and the settlement; nothing
      is banked until the player answers. Once per run, not under 5 pairs,
      not in the tutorial, not on END RUN. `continuedFrom` holds the
      totals at the crash and marks the run casual. Settlement in
      `gameOver()`: the TOTAL feeds the casual board, casual bests and
      wallet; only the pre-ad part (`earned`) feeds competitive bests, the
      Master unlock, ✦ milestones and `lifetimeCoins`. Nothing from a
      continued run reaches the competitive board; the offer warns when that
      costs the player a new competitive score.
    - **Casual leaderboard**: `board=casual` on the function, stored under
      `casual-<tier>`. Competitive keys and requests are unchanged. The
      COMPETITIVE / CASUAL switch shows only where ad-continue is available.
    - **Before `AD_REWARDS_ENABLED` can flip**: a real ad provider in place
      of `playSimulatedAd()`, the store description's "No ads" and the
      Play "Contains ads" declaration, Data Safety, and `privacy.html`. Also
      code: a run is unbanked while its ad plays, so being killed mid-ad loses
      it — store a pending settlement and settle it on next load. (Hiding the
      app on the unanswered offer already settles it.)
    - Bug caught in testing: the tap that opens the simulated ad also clicked
      its CANCEL button (same spot), closing it instantly. CANCEL now ignores
      its first 400ms.
    - Verified in headless Chrome with real touch events and the real
      leaderboard function over an in-memory store: 158 layout/pause checks
      (9 viewports × 3 fill settings, plus insets), 57 continue/casual checks, plus a
      v0.46.0-vs-v0.47.0 behaviour comparison with no differences beyond
      random sampling. **Not confirmed on a phone.**
37. **v0.47.1**: **2× coins runs count on the casual board + the ground
    always shows.**
    - A run flown with the 2× coin doubler is now submitted to the casual
      board **as well as** competitive (it was competitive only). It stays
      competitive because the doubler pays the wallet and never the score. A
      *continued* run is still casual only. Submitting works on a list of
      boards (`submitToBoards()`); each keeps its own only-if-it-improves
      gate and its own accepted/failed line on the results screen. Counted by
      `coinDoublerActive()`, so it is inert while ads are dormant.
    - **Ground missing in browsers** (reported as "the playtest is missing
      the ground"). Not a playtest difference: `?playtest=1` serves the same
      file. The ground is drawn in the space left under the field, and the
      v0.47.0 width cap of 60% of the height left none wherever it applied —
      every desktop window, and phone browsers whose toolbars shorten the
      page (S24 Ultra-sized: 184px in the app, 59px in Chrome, 0 below
      ~640px of height). Cap is now 56% (`56cqh`, 448px × 800px when not
      filling), which reserves ~43 units. The installed app is width-limited
      and unchanged. In a shallow strip the score drops its label and shrinks
      to fit instead of straddling the kill line (`#hud.hud-compact`). The
      canvas is also capped by height on its own, for pages under ~571px
      where the menus' 320px minimum width wins.
    - The narrower box squeezed menus on short pages, so these got tighter
      fixed spacing: leaderboard columns (names were down to one letter),
      shop tiles and tabs, the results numbers. **Rule: check menus at
      360x560 and 1280x600 after any change to `#wrap`.**
    - **What `?playtest=1` still changes, on purpose**: simulated ads (2×
      coins, continue, the casual tab), the skill-tree shop layout, the MASTER
      tab without NG+, the demo saucer skin, and `rrStartUpgradeCoach()`.
      Everything else is the same code; there is no separate playtest build
      to merge.
    - Verified in headless Chrome: 582 new checks (board routing, partial
      failures, late and stalled results, ground and menus across 15-16 screen
      sizes on main and playtest), plus the v0.47.0 suites (158 + 57). **Not confirmed on a
      phone.**
38. **v0.48.0**: **Sightings + Realms mode.**
    - **Sightings**: a rover, a waving alien, a moon-walker, a base or a flag
      on the ground; a saucer (sometimes with a cow in its beam), satellite,
      drifting astronaut, shooting star or — rarely — a teapot in the sky.
      All modes and the menu, not the tutorial. Scenery only: sky ones are
      dim and behind everything playable, **ground ones never rise above the
      kill line**, one of each at a time, seconds apart.
    - **Realms mode** (CLASSIC / REALMS switch on the menu). Every 10 gates
      two portals fill the screen, upper and lower; the half the rocket is in
      picks the next world, so a portal can be chosen but not missed. Five
      worlds, each with its own backdrop, ground and kind of gate: Deep Space
      (still, the Classic rock), Crystal Caverns (halves offset sideways),
      Neon Grid (opening glides), Cosmic Reef (opening breathes), Ember World
      (two openings). Unvisited worlds are offered first.
    - **Gates are ordinary `asteroids` pieces** with a `gate` reference, so
      collision, shields and Reactive blasts needed no changes. What did:
      anything that found a pair's other half by equal `x` now calls
      `openingOf()`, and anything asking whether a pair is behind the rocket
      (Guidance, scoring) calls `pairRight()`. **Never read a pair's extent
      off its top piece**: Crystal's lower spire can trail it by 30 units, and
      Full Autopilot pulled rockets into that spire until review caught it.
    - Coins and powerups in an opening carry `.gate` and ride it.
      `spawnGapCoins()` was lifted out of `spawnAsteroidPair()` unchanged, so
      both modes pay coins on the same terms.
    - **Own leaderboard and bests** (`board=realms`, stored as
      `realms-<tier>`): different obstacles, scores not comparable. Coins,
      lifetime, the Master unlock and ✦ milestones count as on any run of
      that tier. A 2×-coins Realms run goes to the Realms board only, and
      ad-continue isn't offered in Realms. The board tab formerly labelled
      COMPETITIVE reads CLASSIC (its id is still `competitive`), and the tab
      row is now always visible.
    - The wipe into a new world is skipped under Reduce Motion, and so are
      shooting stars.
    - Verified in headless Chrome: a seeded Classic run plays out identically
      to v0.47.1, and a bot hit fewer things in Realms than in Classic on
      every tier above Beginner (Ember is the easiest world by far, at half
      the coins; moving openings may feel harder to a person than to a bot).
      **Not confirmed on a phone.**

Guidance tuning knobs in one block, all single-line edits:

```js
const GUIDANCE_STRENGTH = [0, 0.25, 0.45, 0.65];
const GUIDANCE_DAMPING  = [0, 0.12, 0.18, 0.24];
const GUIDANCE_RANGE    = [0, 100,  140,  180];
const GUIDANCE_DEADZONE = [0, 40,   30,   25];
const AUTOPILOT_STRENGTH_MULT = 2.0;
const AUTOPILOT_DAMPING_MULT  = 1.15;
```

## Phase 4 (NG+) progress

Broken into three shippable releases. Full spec: `ngplus-design.md`.

- **4A (v0.22.0) ✅** — Phoenix Cell + Stellar Surplus mechanics wired dormant + 5×/10× multiplier popup.
- **4B (v0.23.0) ✅** — flipped `MASTER_SHOP_AVAILABLE = true`; NG+ reveal at 100k lifetime (Signal Decoded toast + scoreboard → ✦ Star meter); Star economy (Master milestones `MASTER_STAR_MILESTONES = [2500,5000,10000]` + idempotent 1✦-per-100k meter via `rocketRushMeterStarsGranted`, retroactive grant on load); MASTER shop tab (violet, ✦ balance, buy via `attemptMasterPurchase`). Full Autopilot purchase blocked until Guidance T3 (`masterPrereqMet`). Gate is `MASTER_SHOP_AVAILABLE && ngPlusUnlocked()`.
- **4C (v0.25.0) ✅** — rocket skins (`SKIN_PALETTES` refactor of `drawRocket()`, shop rows, equip UI) + meter retune (reveal dropped 100k → 25k, `METER_STEP` 50k).

Phase 4 is fully shipped. The global leaderboard landed alongside it in
v0.24.0 (see `leaderboard-design.md`).

## TWA / Google Play (Phases A–D complete; in closed testing)

- **Phase A (v0.26.0) — PWA/mobile hardening**: manifest `id`/lang/categories,
  safe-area left/right insets, pause system (`STATE.PAUSED`, frozen loop branch,
  resume re-runs countdown without launch burst), Android back-button handling
  (history sentinel trap: back closes overlays / pauses runs / double-back-to-exit
  hint at menu; countdown + game-over timers made cancellation-safe). Esc mirrors
  back on desktop; tab-hide auto-pauses.
- **Phase B (v0.27.0) — privacy policy** page (required: leaderboard collects
  name+scores). Brent must review before ship.
- **Phase C (v0.28.0) ✅ — TWA packaging**: PWABuilder wrapper, package
  `com.astralgamer.rocketrush`, `.well-known/assetlinks.json` with the Play App
  Signing SHA-256 fingerprint. Verified against Google's Digital Asset Links API.
- **Phase D ✅ — store listing**: Data Safety, IARC rating, ad-ID declaration
  (No), listing copy + assets, closed testing track live in 177 countries.
  Answer keys and copy: `play-store-phase-d.md`. Assets: `store-assets/`.

**Current gate**: 12+ testers must opt in via the Google Group
(`rocket-rush-testers@googlegroups.com`, attached to the Closed testing track)
and stay enrolled 14 continuous days before production access can be requested.
Tester chain is group membership → opt-in link → install link; all three need
the *same* Google account, which is the usual failure point.

## Playtest testing NG+ / Master Shop (v0.23.0, live in-game)

The Master Shop is now real. To jump straight to a testable NG+ state via DevTools:

```js
localStorage.setItem('rocketRushLifetimeCoins', '100000'); // unlock NG+ (reveal is 25k as of v0.25.0)
localStorage.setItem('rocketRushStars', '20');             // ✦ to spend
localStorage.setItem('rocketRushMeterStarsGranted', '1');  // no surprise re-grant
localStorage.setItem('rocketRushMasterUpgrades', JSON.stringify({phoenix_cell:false, full_autopilot:false, stellar_surplus:false}));
localStorage.setItem('rocketRushMasterUnlocked', '1');     // play Master to earn milestone ✦
location.reload();
```

- **Reveal**: to see the "Signal Decoded" toast again, `localStorage.removeItem('rocketRushNgPlusRevealSeen')` and reload (fires on load since lifetime ≥ 100k).
- **Star meter**: menu tile shows `✦ N` + progress to next 100k meter star.
- **Master shop**: SHOP → MASTER ✦ tab. Buy capstones with ✦. Full Autopilot shows LOCKED until Guidance is T3 (`rocketRushUpgrades.hyperfocus.guidance = 3`).
- **Earning**: score 2,500 / 5,000 / 10,000 on **Master** in one run → 1/2/3 ✦ (game-over shows "+N ✦ earned").

### Capstone behavior reference (all now buyable via the Master Shop)

- **Phoenix Cell** (1✦): die with 0 shields (asteroid hit or floor) → orange/gold
  fire burst, rising "re-ignition" SFX, upward kick, 1 shield pip relights, run
  continues. Once per run; second death is final.
- **Stellar Surplus** (10✦): pass 10+ pairs → gold `✦ +5%` HUD badge, +5% per 10
  pairs (cap +50%). Scales **score only** — banked coin wallet is untouched.
- **Full Autopilot** (3✦): needs Guidance T3. Guide line tints **violet**, pull is
  ~2× stronger (`AUTOPILOT_STRENGTH_MULT`). Blocked in-shop until Guidance is maxed.
