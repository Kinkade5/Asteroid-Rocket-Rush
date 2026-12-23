// Bugs found and fixed while v0.48.0 was being reviewed, so they stay fixed.
const h = require('../lib/harness');
const { js, game, check, load, startPlaying, resultsReady, waitFor, screenshot, sleep } = h;

const seed = {
  rocketRushPlayerName: 'TESTER', rocketRushDifficulty: 'intermediate', rocketRushTutorialRewarded: '1',
  rocketRushMasterUnlocked: '1', rocketRushMode: 'realms',
};
// How far two elements overlap, in pixels. Zero or less means they don't.
const OVERLAP = `(a, b) => {
  const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
  return Math.min(Math.min(p.right, q.right) - Math.max(p.left, q.left), Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top));
}`;

const BADGE_OPACITY = `getComputedStyle(document.getElementById('tierBadge')).opacity`;

// These labels use the system's fixed-width font, and Android's (like Linux's)
// is about 9% wider than the one on Windows. So "INTERMEDIATE · REALMS" may
// wrap up to 360x640, and must fit on one line from 360x740 up.
async function tierBadgeClearOfPowerups() {
  for (const [w, hh] of [[320, 568], [360, 560], [375, 553], [360, 600], [360, 640], [360, 740], [412, 915], [1280, 600]]) {
    for (const tier of ['beginner', 'intermediate', 'expert', 'master']) {
      await load({ w, h: hh, mobile: w < 1000, seed: { ...seed, rocketRushDifficulty: tier, rocketRushUpgrades: JSON.stringify({ shield: { hull: 3 } }) } });
      await startPlaying();
      await game(`asteroids = []; gates = []; nextAsteroidX = 1e9; rocket.y = 300; rocket.vy = 0; shieldCharges = getMaxShields();
        doubleTime = magnetTime = focusTime = focusTimeMax = 1e6`);
      await sleep(90);
      const o = await js(`(() => {
        const overlap = ${OVERLAP}, badge = document.getElementById('tierBadge'), powerups = [...document.querySelectorAll('#powerups > *')];
        return { hit: powerups.some(e => overlap(badge, e) > 0), count: powerups.length, height: badge.offsetHeight, text: badge.textContent };
      })()`);
      check(!o.hit && o.count === 4, `badge clear ${w}x${hh} ${tier}`, o);
      check(hh <= 640 || o.height < 26, `one line when it fits ${w}x${hh} ${tier}`, o.height);
      if (w === 360 && hh === 560 && tier === 'intermediate') await screenshot('tier-badge-short-phone');
    }
  }
}

// At 360x560 the wider font makes the label reach 2.7px into the shield badge
// (measured on Linux). Its text starts 13px inside its border, so that hides
// nothing and 3px is allowed. With a narrow font like Windows' it must not touch
// at all: there, the bug this guards against (wider letter spacing) is only 2.9px.
async function resultsPillClearOfPowerups() {
  for (const [w, hh] of [[360, 560], [360, 592], [1280, 600], [412, 915]]) {
    for (const name of ['', 'TESTER']) { // with and without the name box
      await load({ w, h: hh, mobile: w < 1000, seed: { ...seed, rocketRushPlayerName: name, rocketRushDifficulty: 'master' } });
      await startPlaying();
      await game('score = 3000; pairsPassed = 30; runCoins = 50; asteroids = []; gates = []; gameOver()');
      await resultsReady();
      await waitFor(BADGE_OPACITY + ' < 0.1', 3000); // it fades out
      const o = await js(`(() => {
        const overlap = ${OVERLAP}, pill = document.getElementById('gameoverTier');
        const ruler = document.createElement('canvas').getContext('2d');
        ruler.font = '100px ' + getComputedStyle(pill).fontFamily; // a character is 55 wide on Windows, 60 on Android and Linux
        return {
          allowedPx: ruler.measureText('0').width > 57 ? 3 : 0,
          overlapPx: Math.max(0, ...[...document.querySelectorAll('#powerups > *')].filter(e => e.offsetParent).map(e => overlap(pill, e))),
          badge: getComputedStyle(document.getElementById('tierBadge')).opacity, text: pill.textContent,
        };
      })()`);
      check(o.overlapPx <= o.allowedPx && +o.badge < 0.1 && o.text === 'MASTER · REALMS', `pill clear ${w}x${hh} [${name}]`, o);
      if (w === 360 && hh === 560 && !name) await screenshot('results-pill-short-phone');
      await js(`window.__pnOff += 1000; E('startGame()'); 1`);
      check(await waitFor(BADGE_OPACITY + ' > 0.9', 3000), `badge back on retry ${w}x${hh} [${name}]`);
    }
  }
}

async function modeSwitchNeverMovesTheMenu() {
  for (const done of [0, 1]) { // before and after finishing the tutorial
    for (const [w, hh] of [[360, 560], [360, 592], [360, 640], [1366, 650], [1280, 600], [412, 915]]) {
      const s = { ...seed, rocketRushMode: 'classic' };
      if (!done) delete s.rocketRushTutorialRewarded;
      await load({ w, h: hh, mobile: w < 1000, seed: s });
      const o = await game(`(() => {
        const launchY = () => Math.round(document.getElementById('startBtn').getBoundingClientRect().top), subtitle = document.getElementById('menuSubtitle');
        const before = [launchY(), subtitle.offsetHeight];
        setGameMode('realms'); refreshModeUI();
        return { before, after: [launchY(), subtitle.offsetHeight] };
      })()`);
      check(o.before[0] === o.after[0] && o.before[1] === o.after[1], `switch doesn't move menu ${w}x${hh} done${done}`, o);
    }
  }
}

// From here the game loop is stopped and update() / render() are called by hand.
async function steppedByHand() {
  await load({ seed });
  await js('window.__live = false; navigator.vibrate = () => 1; 1');
  await sleep(40);
  const r = await game(`(() => {
    const out = {};
    gameMode = 'realms'; state = STATE.READY; reset(); state = STATE.PLAY;

    // Coins laid along a portal start off screen and clear of the world's name.
    let leftmost = Infinity, onLabel = 0;
    for (let k = 0; k < 200; k++) {
      coins = []; portal = null; realmRound = REALM_ROUNDS;
      spawnRealmStep(BASE_W + 30);
      const label = portal.x - 47;
      for (const c of coins) {
        leftmost = Math.min(leftmost, c.x - c.r);
        if (c.x + c.r > label - 9 && c.x - c.r < label + 9) onLabel++;
      }
      if (!portal || coins.length !== 3) out.badPortal = true;
    }
    out.leftmost = leftmost; out.onLabel = onLabel;

    // A Crystal gate counts as passed only once its trailing spire is behind the rocket.
    out.stillAhead = [];
    for (const lead of [0.1, 0.9]) {
      reset(); realm = REALMS.crystal; rocket.y = 300; coins = []; asteroids = [];
      const realRandom = Math.random;
      Math.random = () => lead; spawnRealmStep(390); Math.random = realRandom;
      const g = gates[0], pairsBefore = pairsPassed;
      nextAsteroidX = 1e9;
      for (let i = 0; i < 400 && pairsPassed === pairsBefore; i++) {
        rocket.y = (g.open[0][0] + g.open[0][1]) / 2; rocket.vy = 0; shieldCharges = 9; update(1);
      }
      const right = Math.max(...asteroids.filter(a => a.gate === g).map(a => a.x + a.w - 4));
      out.stillAhead.push(+(right - (rocket.x - rocket.r)).toFixed(1));
    }

    // Scenery stays with the old world until the wipe has covered it.
    reset(); asteroids = []; gates = [];
    skySight = { kind: 'ufo', t: 10, x: 200, y: 200, vx: -.8, vy: 0 };
    groundSight = { kind: 'base', t: 0, scale: 1, own: 0, x: 250, y: 30 };
    portal = { x: rocket.x + 1, to: ['reef', 'ember'], t: 0 }; nextAsteroidX = Infinity; rocket.y = 200;
    update(1);
    out.mid = [realm.id, !!skySight, !!groundSight, sightingRealm().id];
    skyWait = groundWait = 0;
    let spawned = 0;
    for (let i = 0; i < 60 && realmWipeMs > 0; i++) {
      const was = skySight;
      render(1);
      if (realmWipeMs > 0 && skySight !== was && skySight) spawned++;
    }
    out.after = [!!skySight, !!groundSight, spawned, sightingRealm().id];

    // Quitting mid-wipe leaves nothing from that world over the menu.
    reset(); asteroids = []; gates = []; realm = REALMS.ember;
    skySight = { kind: 'dragon', t: 10, x: 200, y: 200, vx: -.8, vy: 0 };
    portal = { x: rocket.x + 1, to: ['space', 'space'], t: 0 }; rocket.y = 200;
    update(1);
    const had = !!skySight;
    goToMenu();
    out.quit = [had, !!skySight];

    // A saucer beams a cow or zips about, never both.
    let ufos = 0, beams = 0, both = 0;
    for (let i = 0; i < 4000; i++) {
      skySight = null; skyWait = 0; lastSkyKind = 'x';
      updateSkySight(1);
      if (skySight.kind === 'ufo') { ufos++; if (skySight.beam) beams++; if (skySight.beam && skySight.zips) both++; }
    }
    out.saucer = { beamShare: beams / ufos, both };
    skySight = null;
    return out;
  })()`);
  check(!r.badPortal && r.leftmost >= 350, 'portal coins start off screen', r.leftmost);
  check(r.onLabel === 0, 'portal coins clear of the name', r.onLabel);
  check(r.stillAhead.every(x => x <= 12), 'crystal scored when clear', r.stillAhead);
  check(r.mid[0] === 'reef' && r.mid[1] && r.mid[2] && r.mid[3] === 'space', 'sightings stay in old world', r.mid);
  check(!r.after[0] && !r.after[1] && r.after[2] === 0 && r.after[3] === 'reef', 'gone once covered', r.after);
  check(r.quit[0] && !r.quit[1], 'no dragon over menu', r.quit);
  check(r.saucer.both === 0 && r.saucer.beamShare > .38 && r.saucer.beamShare < .52, 'beam share', r.saucer);

  // Things that move or fade must do it smoothly: count the pixels that change
  // from one frame to the next, and compare the worst frame with a typical one.
  const change = await game(`(() => {
    const out = {}, c = ctx.canvas, dpr = c.width / 360;
    state = STATE.DEAD; endedByQuit = false; particles = []; coins = []; shake = 0; stars = []; planets = [];
    realmsRun = false; realm = REALMS.space; skyWait = groundWait = 1e9;
    const film = (frames, step, x, y, w, h) => {
      const counts = [];
      let prev = null;
      for (let i = 0; i < frames; i++) {
        step(i); ctx.clearRect(0, 0, 360, H); bgScroll = 0; render(0);
        const now = ctx.getImageData(x * dpr, y * dpr, w * dpr, h * dpr).data;
        if (prev) {
          let n = 0;
          for (let j = 0; j < now.length; j += 4) if (Math.abs(now[j] - prev[j]) + Math.abs(now[j + 1] - prev[j + 1]) + Math.abs(now[j + 2] - prev[j + 2]) > 60) n++;
          counts.push(n);
        }
        prev = now;
      }
      counts.sort((a, b) => a - b);
      return { typical: counts[counts.length >> 1], worst: counts[counts.length - 1] };
    };
    const g = { kind: 'breathe', x: 150, right: 58, size: 200, lo: 170, hi: 270, mid: 300, t: 0, dy: 0, open: [], parts: [] };
    for (const top of [true, false]) g.parts.push({ x: 150, y: 0, w: 58, h: 0, top, seed: 333.3, gate: g, look: 'reef' });
    asteroids = g.parts;
    out.reef = film(REALM_CYCLE, i => { g.t = i; layoutGate(g); }, 140, 0, 80, 590);
    asteroids = [];
    out.cow = film(420, i => { skySight = { kind: 'ufo', t: i, x: 180, y: 200, vx: 0, vy: 0, beam: true }; }, 120, 150, 120, 120);
    skySight = null;
    out.base = film(200, i => { groundSight = i < 190 ? { kind: 'base', t: 1411 + i, scale: 1, own: 0, x: 180, y: 30 } : null; }, 140, 600, 80, 40);
    return out;
  })()`);
  check(change.reef.worst < change.reef.typical * 2.5 + 60, 'coral does not snap', change.reef);
  check(change.base.worst < 200, 'base fades', change.base);
  check(change.cow.worst < change.cow.typical * 3 + 80, 'cow does not jump', change.cow);
}

h.run(async () => {
  await tierBadgeClearOfPowerups();
  await resultsPillClearOfPowerups();
  await modeSwitchNeverMovesTheMenu();
  await steppedByHand();
});
