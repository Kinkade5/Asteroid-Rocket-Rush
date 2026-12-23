// Does Classic still play exactly as it does on main? The same bot flies the
// same random asteroids in this copy of index.html and in main's, and every
// frame has to match.
//
//   node .tests/compare-classic.js [git ref]     default: origin/main
//
// This is information, not a pass/fail check: a balance change is supposed to
// show up here. What it catches is a change that was not supposed to touch
// Classic and did.
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const h = require('./lib/harness');

const ref = process.argv[2] || process.env.RR_COMPARE_REF || 'origin/main';
const ROOT = path.join(__dirname, '..');
const normalize = s => s.replace(/\r\n/g, '\n');

const FLIGHTS = `(() => {
  const flights = [];
  for (const tier of ['beginner', 'intermediate', 'expert', 'master']) for (const upgraded of [0, 1]) {
    let seed = 12345;
    Math.random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    currentDifficultyId = tier; state = STATE.READY; reset(); state = STATE.PLAY; rocket.vy = -2.5;
    upgrades.double.platinum = upgraded * 3; upgrades.hyperfocus.guidance = upgraded * 3; upgrades.shield.reactive = upgraded * 3;
    let fingerprint = 0, hits = 0;
    for (let f = 0; f < 20000; f++) {
      shieldCharges = 2; phoenixFloorGraceMs = 1e9;
      let aim = 300, edge = 1e9;
      for (const a of asteroids) if (a.top && a.x + a.w > rocket.x - 14 && a.x < edge) {
        const b = asteroids.find(q => !q.top && q.x === a.x);
        if (b) { edge = a.x; aim = (a.h + b.y) / 2; }
      }
      thrusting = rocket.y + rocket.vy * 5 > aim + 2;
      const before = shieldCharges;
      update(1);
      if (shieldCharges < before) hits++;
      fingerprint = (fingerprint * 31 + Math.round(rocket.y * 1000) + score * 7 + coins.length * 13 + powerups.length * 17 + asteroids.length) % 1000000007;
    }
    flights.push({ flight: tier + (upgraded ? ' + upgrades' : ''), pairs: pairsPassed, score, coins: runCoins, hits, fingerprint });
  }
  return flights;
})()`;

const flyAll = async page => {
  await h.load({ page, seed: { rocketRushTutorialRewarded: '1', rocketRushMasterUnlocked: '1' } });
  await h.js(`window.__live = false; navigator.vibrate = () => 1; E('for (const k in Audio.play) Audio.play[k] = () => {}; Audio.startThrust = () => {}; Audio.stopThrust = () => {}'); 1`);
  return h.game(FLIGHTS);
};

let theirs;
try {
  theirs = execFileSync('git', ['show', ref + ':index.html'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
} catch {
  console.log(`Classic: not compared (git has no ${ref} here; try: git fetch origin main).`);
  process.exit(0);
}
if (normalize(theirs) === normalize(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'))) {
  console.log(`Classic: index.html is identical to ${ref}, nothing to compare.`);
  process.exit(0);
}

h.run(async () => {
  let before;
  try {
    h.addPage('compare.html', theirs);
    before = await flyAll('compare.html');
  } catch (error) {
    console.log(`Classic: not compared (couldn't fly ${ref}: ${error.message.slice(0, 200)})`);
    return;
  }
  const after = await flyAll('game.html');
  const different = after.filter((a, i) => a.fingerprint !== before[i].fingerprint);
  if (!different.length) return console.log(`Classic: plays identically to ${ref} (${after.length} seeded flights).`);
  console.log(`Classic: PLAYS DIFFERENTLY from ${ref} in ${different.length} of ${after.length} seeded flights. Expected if this change meant to alter Classic.`);
  const describe = f => `${f.pairs} pairs, score ${f.score}, coins ${f.coins}, hits ${f.hits}`;
  for (const a of different) {
    const b = before.find(x => x.flight === a.flight);
    console.log(`  ${a.flight.padEnd(24)} ${ref}: ${describe(b)}\n  ${''.padEnd(24)} here: ${describe(a)}`);
  }
});
