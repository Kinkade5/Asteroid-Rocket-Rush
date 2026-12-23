// A simple autopilot flies thousands of gates through the real update(), on
// every tier, in Classic and in each Realms world, checking on every step that
// openings are fair and reachable. It also prints how often the bot was hit:
// not checked, but handy to compare before and after a balance change.
// (v0.48.0)
const h = require('../lib/harness');
const { js, check, load } = h;

const TIERS = ['beginner', 'intermediate', 'expert', 'master'];
const WORLDS = ['classic', 'space', 'crystal', 'neon', 'reef', 'ember'];

// Runs in the page. opts: dt (step size), upg (1 = platinum + guidance maxed,
// 2 = reactive shield too), ap (Full Autopilot with Hyperfocus held).
const FLY = `window.__fly = function (tier, mode, world, pairs, opts) {
  opts = opts || {};
  const wasLive = window.__live; window.__live = false;
  currentDifficultyId = tier; gameMode = mode; state = STATE.READY; tutorialActive = false;
  reset(); state = STATE.PLAY; rocket.vy = -2.5;
  if (opts.upg) { upgrades.double.platinum = 3; upgrades.hyperfocus.guidance = 3; upgrades.shield.reactive = opts.upg === 2 ? 3 : 0; }
  if (opts.ap) { upgrades.hyperfocus.guidance = 3; masterUpgrades.full_autopilot = true; }
  if (world) realm = REALMS[world];
  let hits = 0, frames = 0, portals = 0, floor = 0, powerupsSeen = 0, powerupsRiding = 0, lastPowerups = 0, longestEmpty = 0, empty = 0;
  const visits = {}, problems = [];
  const problem = m => { if (problems.length < 8 && !problems.includes(m)) problems.push(m); };
  const dt = opts.dt || 1;
  while (pairsPassed < pairs && frames < pairs * 400 / dt) {
    frames++;
    if (world) realmRound = Math.min(realmRound, 1); // stay in this world
    shieldCharges = opts.upg === 2 ? 2 : 99;
    phoenixFloorGraceMs = 1e9;
    if (opts.ap) focusTime = focusTimeMax = 300;

    // The bot: steer for the middle of the next opening.
    let aim = 300, edge = Infinity;
    for (const a of asteroids) if (a.top) {
      const right = a.gate ? a.gate.x + a.gate.right : a.x + a.w;
      if (right > rocket.x - 14 && right < edge) { const o = openingOf(a); if (o) { edge = right; aim = (o.top + o.bottom) / 2; } }
    }
    thrusting = rocket.y + rocket.vy * 5 > aim + 2;

    const shieldsBefore = shieldCharges, worldBefore = realm.id;
    update(dt);
    if (shieldCharges < shieldsBefore) hits++;
    if (rocket.y >= BASE_H - rocket.r - 0.01) floor++;
    if (realm.id !== worldBefore) { portals++; visits[realm.id] = (visits[realm.id] || 0) + 1; }
    if (state !== STATE.PLAY) { problem('state ' + state); break; }
    if (!isFinite(rocket.y) || !isFinite(score)) problem('NaN');
    if (powerups.length > lastPowerups) { powerupsSeen++; if (powerups[powerups.length - 1].gate) powerupsRiding++; }
    lastPowerups = powerups.length;
    empty = asteroids.length || portal ? 0 : empty + 1;
    longestEmpty = Math.max(longestEmpty, empty);

    if (mode === 'realms') {
      const smallest = getDifficulty().gapMin;
      for (const gate of gates) {
        if (!gate.parts.every(p => asteroids.includes(p))) continue;
        const promised = gate.kind === 'breathe' ? gate.lo : gate.size;
        for (const [top, bottom] of gate.open) {
          if (bottom - top < promised - 0.01) problem(gate.kind + ' opening too small');
          if (bottom - top < smallest - 0.01) problem(gate.kind + ' under gapMin');
          if (top < 39 || bottom > 561) problem(gate.kind + ' opening off field ' + top.toFixed(0) + ' ' + bottom.toFixed(0));
        }
        for (const p of gate.parts) if (p.h < 10 || p.y < -0.01 || p.y + p.h > 600.01) problem(gate.kind + ' piece bad');
      }
      if (magnetTime > 0) for (const c of coins) c.pulled = true; // the magnet may drag coins through walls
      for (const c of coins) if (c.gate && !c.pulled && !c.collected && !c.homing && !opts.upg && gates.includes(c.gate)) {
        if (!c.gate.open.some(([top, bottom]) => c.y - c.r >= top - 2 && c.y + c.r <= bottom + 2)) problem(c.gate.kind + ' coin in wall');
      }
      for (const p of powerups) if (p.gate && gates.includes(p.gate) && !p.gate.open.some(([top, bottom]) => p.y - 14 >= top && p.y + 14 <= bottom)) problem('powerup in wall ' + p.gate.kind);
    }
  }
  const result = {
    hits: +(100 * hits / pairsPassed).toFixed(1), floor, framesPerGate: Math.round(frames * dt / pairsPassed),
    coins: +(runCoins / getDifficulty().coinBronzeValue / pairsPassed).toFixed(2),
    portals, visits, powerupsSeen, powerupsRiding, longestEmpty, problems,
  };
  if (opts.upg) { upgrades.double.platinum = 0; upgrades.hyperfocus.guidance = 0; upgrades.shield.reactive = 0; }
  if (opts.ap) { upgrades.hyperfocus.guidance = 0; masterUpgrades.full_autopilot = false; focusTime = 0; }
  goToMenu(); window.__live = wasLive;
  return result;
}; 1`;

const fly = (...args) => js(`__fly(${args.map(a => JSON.stringify(a)).join(', ')})`);
const flyWorld = (tier, world, pairs, opts) => world === 'classic' ? fly(tier, 'classic', null, pairs, opts) : fly(tier, 'realms', world, pairs, opts);

h.run(async () => {
  await load({ seed: { rocketRushPlayerName: 'TESTER', rocketRushDifficulty: 'beginner', rocketRushTutorialRewarded: '1', rocketRushMasterUnlocked: '1' } });
  await h.game(FLY);
  await js(`navigator.vibrate = () => 1; E("for (const k in Audio.play) Audio.play[k] = () => {}; Audio.startThrust = () => {}; Audio.stopThrust = () => {}"); 1`);

  console.log('hits per 100 gates (bot, no powerup upgrades) / frames per gate / bronze coins per gate');
  for (const tier of TIERS) {
    const row = [];
    for (const world of WORLDS) {
      const o = await flyWorld(tier, world, 600);
      check(!o.problems.length, tier + ' ' + world, o.problems);
      row.push(`${world} ${o.hits}/${o.framesPerGate}/${o.coins}`);
    }
    console.log(tier.padEnd(13), row.join('  '));
    for (const opts of [{}, { upg: 1 }, { upg: 2 }, { dt: 0.5 }, { dt: 2.5 }]) {
      const o = await fly(tier, 'realms', null, 600, opts), where = tier + ' ' + JSON.stringify(opts);
      check(!o.problems.length, where + ' mixed worlds', o.problems);
      check(o.portals === 60 || o.portals === 59, where + ' portals every 10', o.portals);
      check(Object.keys(o.visits).length === 5 && Math.min(...Object.values(o.visits)) >= 6, where + ' all worlds visited', o.visits);
      check(o.powerupsRiding === o.powerupsSeen && o.powerupsSeen > 5, where + ' powerups spawn, riding', [o.powerupsSeen, o.powerupsRiding]);
      console.log('   mixed', JSON.stringify(opts), `hits ${o.hits}, on the floor ${o.floor}, powerups ${o.powerupsSeen}, longest empty stretch ${o.longestEmpty} frames`);
    }
  }
  console.log('with Full Autopilot and Hyperfocus held: hits per 100 gates');
  for (const tier of ['expert', 'master']) {
    const row = [];
    for (const world of WORLDS) {
      const o = await flyWorld(tier, world, 400, { ap: 1 });
      check(o.hits <= 1, 'autopilot ' + tier + ' ' + world, o.hits);
      check(!o.problems.length, 'autopilot fair ' + tier + ' ' + world, o.problems);
      row.push(world + ' ' + o.hits);
    }
    console.log(tier.padEnd(13), row.join('  '));
  }
});
