// Realms mode and the passing scenery: the menu switch, its own leaderboard,
// portals, pausing, and where scenery is allowed to appear. (v0.48.0)
const h = require('../lib/harness');
const { js, game, check, load, tap, stateName, waitFor, skipClock, startPlaying, skipCountdown, resultsReady, submitName, screenshot, sleep, saved, savedText, boards } = h;

const classic = { rocketRushPlayerName: 'TESTER', rocketRushDifficulty: 'expert', rocketRushTutorialRewarded: '1' };
const realms = { ...classic, rocketRushMode: 'realms' };
const doubler = { rocketRushCoinDoubler: JSON.stringify({ runs: 3, day: h.today(), grants: 1 }) };
const PLAYTEST = '?playtest=1';
const setRun = (score, pairs, coins) => game(`score = ${score}; pairsPassed = ${pairs}; runCoins = ${coins}; shieldCharges = 0; asteroids = []; gates = []; updateHud()`);
const endRun = async () => { await game('gameOver()'); await resultsReady(); };
const roundLabel = () => js(`document.querySelector('.round-label').textContent`);
const boardTabs = () => js(`document.querySelectorAll('#lbBoards button').length`);
// Clear the field and make a portal the next thing to arrive.
const CALL_PORTAL = 'asteroids = []; gates = []; coins = []; realmRound = 10; nextAsteroidX = 361';

async function menuSwitch() {
  await load({ seed: classic });
  check(await game('modeNewEl.offsetParent !== null'), 'NEW shown');
  check(await game('gameMode') === 'classic', 'default classic');
  await tap('[data-mode=realms]');
  check(await game('gameMode') === 'realms' && await savedText('rocketRushMode') === 'realms', 'tap selects+persists');
  check(await game('modeNewEl.offsetParent === null'), 'NEW gone');
  await sleep(1200);
  await js(`document.querySelector('[data-mode=classic]').click()`);
  check(await game('gameMode') === 'classic', 'keyboard/TalkBack click');
  check(await js(`(() => { const e = document.getElementById('menuSubtitle'); E('setGameMode("realms"); refreshModeUI()'); return e.getBoundingClientRect().height < 26; })()`), 'subtitle one line');
}

async function settlement() {
  // Classic is untouched by any of this.
  await load({ seed: classic });
  await startPlaying();
  check(await game('!realmsRun && realm.id === "space" && realmBannerMs === 0'), 'classic clean');
  check(await roundLabel() === 'ASTEROIDS', 'label');
  await setRun(900, 12, 30);
  await endRun();
  check(boards.get('expert').length === 1 && !boards.raw()['realms-expert'], 'classic -> classic');

  // A Realms run has its own board and bests, but ordinary coins and unlocks.
  boards.clear();
  await load({ seed: { ...realms, rocketRushBestScoreByTier: '{"expert":100}' } });
  await startPlaying();
  check(await game('realmsRun'), 'latched');
  check(await js(`document.getElementById('tierBadge').textContent.replace(/\\u00A0/g, ' ')`) === 'EXPERT · REALMS', 'badge');
  check(await roundLabel() === 'ROUND', 'round label');
  await setRun(5200, 31, 300);
  await endRun();
  const board = boards.get('realms-expert');
  check(!boards.raw().expert && board.length === 1 && board[0].score === 5200, 'realms board only', boards.raw());
  const rank = await game('lbResultRankEl.textContent');
  check(rank === '🏆 Rank #1 on Realms Expert!', 'text', rank);
  await screenshot('realms-results');
  check((await saved('rocketRushBestScoreByTier')).expert === 100, 'classic best untouched');
  const records = await saved('rocketRushRealmsRecords');
  check(records.score.expert === 5200 && records.asteroids.expert === 31 && records.submitted.expert === 5200, 'realms rec', records);
  check(await saved('rocketRushBankedCoins') === 300 && await saved('rocketRushLifetimeCoins') === 300, 'coins');
  check(await saved('rocketRushMasterUnlocked') === 1, 'master unlock counts');
  check(await saved('rocketRushBestSubmittedByTier') === null, 'classic submitted untouched');
  check(await js(`document.getElementById('bestScore').textContent`) === '5,200', 'shows realms best');

  await skipClock(1000);
  await game('realm = REALMS.neon');
  await tap('#restartBtn');
  check(await stateName() === 'READY' && await game('realm.id === "space" && realmsRun'), 'retry -> deep space');
  await skipCountdown();
  await setRun(400, 12, 5);
  await endRun();
  check(boards.get('realms-expert').length === 1, 'worse run not sent');
}

async function leaderboardTabs() {
  await skipClock(1000);
  await game('goToMenu()');
  await sleep(350);
  await tap('#leaderboardBtn');
  check(await waitFor(`lbCurrentBoard === 'realms' && lbListEl.textContent.includes('5,200')`), 'opens on realms');
  await sleep(300);
  check(await boardTabs() === 2, 'two tabs live');
  await screenshot('realms-board');
  await tap('[data-lbboard=competitive]');
  check(await waitFor(`lbCurrentBoard === 'competitive' && !lbListEl.textContent.includes('5,200')`), 'classic tab separate');
  await load({ w: 360, h: 560, seed: realms, query: PLAYTEST });
  await game('openLeaderboard()');
  await sleep(350);
  check(await boardTabs() === 3 && await js(`[...document.querySelectorAll('#lbBoards button')].every(b => b.scrollWidth <= b.clientWidth + 1 && b.offsetHeight < 40)`), 'three tabs fit');
}

async function alongsideTheAdFeatures() {
  boards.clear();
  await load({ seed: { ...realms, ...doubler }, query: PLAYTEST });
  await startPlaying();
  await setRun(800, 20, 50);
  await endRun();
  check(await stateName() === 'DEAD', 'no continue offer in realms', await stateName());
  check(boards.get('realms-expert').length === 1 && !boards.raw()['casual-expert'] && !boards.raw().expert, '2x realms -> realms only', boards.raw());
  check(await saved('rocketRushBankedCoins') === 100, '2x banked');
  check(await saved('rocketRushCasualRecords') === null, 'casual rec untouched');

  boards.clear();
  await load({ seed: { ...classic, ...doubler }, query: PLAYTEST });
  await startPlaying();
  await setRun(800, 20, 50);
  await game('gameOver()');
  check(await stateName() === 'CONTINUE', 'classic still offers');

  boards.clear();
  await load({ seed: { ...realms, rocketRushPlayerName: '' } });
  await startPlaying();
  await setRun(700, 12, 9);
  await endRun();
  await submitName('NEWBIE');
  // (The offer left open just above settles as its page closes, so TESTER may
  // land on the Classic board late. NEWBIE must not.)
  check(boards.get('realms-expert')[0]?.name === 'NEWBIE' && !boards.get('expert').some(e => e.name === 'NEWBIE'), 'name entry', boards.raw());

  await load({ seed: realms });
  await game('startTutorial()');
  check(await game('!realmsRun && getDifficulty().id === "tutorial"'), 'tutorial not realms');
}

async function portals() {
  // The half of the screen the rocket is in picks the world, right up to the
  // middle line at 300. Stepped by hand: in the live loop, one slow frame of
  // gravity is enough to carry a rocket held at 299 across it.
  for (const [y, half] of [[150, 0], [450, 1], [299, 0], [301, 1]]) {
    await load({ seed: realms });
    await startPlaying();
    await js('window.__live = false');
    await sleep(40);
    const r = await game(`(() => {
      ${CALL_PORTAL};
      let to = [];
      for (let i = 0; i < 600 && realm.id === 'space'; i++) {
        rocket.y = ${y}; rocket.vy = 0; shieldIFrameMs = 1e9;
        update(1);
        if (portal) to = [...portal.to];
      }
      return { to, arrived: realm.id, queued: portal === null && realmRound === 0 && isFinite(nextAsteroidX) };
    })()`);
    check(r.to.length === 2 && r.to[0] !== r.to[1] && !r.to.includes('space'), 'destinations ' + y, r.to);
    check(r.arrived === r.to[half], 'half picks world ' + y, r);
    check(r.queued, 'next gates queued ' + y);
  }

  // Pausing in the middle of the wipe freezes everything that moves. Paused
  // from inside the page, so a slow machine can't miss the wipe.
  const everythingMoving = () => game(`JSON.stringify([realmWipeMs, realmBannerMs, portal && portal.x, portal && portal.t, gates.map(g => [g.t, g.x]),
    bgScroll, skySight && skySight.x, groundSight && groundSight.x, skyWait, groundWait, stars[0].x])`);
  await load({ seed: realms });
  await startPlaying();
  await game(CALL_PORTAL + '; skyWait = 0; groundWait = 0; rocket.y = 200');
  await waitFor('portal && (portal.x = 100, rocket.y = 200, rocket.vy = 0, true)');
  await waitFor('realmWipeMs > 0 && (pauseNow(), true)');
  await sleep(60);
  const before = await everythingMoving();
  await sleep(400);
  const after = await everythingMoving();
  check(before === after, 'pause freezes', [before, after]);
  check(JSON.parse(before)[0] > 0, 'mid wipe');
  await game('goToMenu()');
  check(await game('realm.id === "space" && !realmsRun && !portal && realmWipeMs === 0 && gates.length === 0'), 'menu teardown');

  await load({ seed: realms });
  await startPlaying();
  await game(CALL_PORTAL + '; phoenixFloorGraceMs = 0; rocket.y = 590; rocket.vy = 6; pairsPassed = 1; score = 5');
  await waitFor('state !== STATE.PLAY');
  check(await stateName() === 'DEAD', 'floor kills in realms');

  await load({ seed: { ...realms, rocketRushAccessibility: '{"reducedMotion":true}' } });
  await startPlaying();
  await game(CALL_PORTAL + '; rocket.y = 300; rocket.vy = 0');
  await waitFor('portal && (portal.x = 91, rocket.y = 200, rocket.vy = 0, true)');
  await waitFor(`realm.id !== 'space'`);
  check(await game('realmWipeMs') === 0, 'no wipe under reduce motion');
}

// Draw every piece of scenery and compare the picture with and without it.
// Ground scenery must never rise above the line that kills the player.
async function sceneryStaysInItsPlace() {
  for (const [w, hh] of [[412, 915], [384, 650]]) {
    await load({ seed: classic, w, h: hh });
    await js('window.__live = false');
    await sleep(60);
    const pieces = await game(`(() => {
      const out = [], c = ctx.canvas, dpr = c.width / 360, killRow = Math.floor(600 * dpr) - 1, depth = H - 600;
      const pixels = () => ctx.getImageData(0, 0, c.width, c.height).data;
      const draw = () => { ctx.clearRect(0, 0, 360, H); render(0); return pixels(); };
      const changed = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24;
      state = STATE.DEAD; endedByQuit = false; particles = []; shake = 0; asteroids = []; coins = [];
      skyWait = groundWait = 1e9; rocket.y = 300;
      const without = () => { skySight = null; groundSight = null; return draw(); };
      for (const kind in GROUND_ART) {
        let above = 0, seen = 0;
        for (const scale of depth > 120 ? [1, 1.45] : [1]) for (const t of [5, 20, 37, 60, 72, 90, 110]) {
          const a = without();
          groundSight = { kind, t, scale, own: 0, x: 180, y: scale > 1 ? depth - 26 : 30 };
          const b = draw();
          for (let i = 0; i < b.length; i += 4) if (changed(a, b, i)) { if (Math.floor(i / 4 / c.width) < killRow) above++; else seen++; }
        }
        out.push({ kind, above, seen });
      }
      for (const kind in SKY_ART) {
        let seen = 0;
        for (const t of [5, 40, 90]) {
          const a = without();
          skySight = { kind, t, x: 180, y: 200, vx: 0, vy: 0, beam: true };
          const b = draw();
          for (let i = 0; i < b.length; i += 4) if (changed(a, b, i)) seen++;
        }
        out.push({ kind, sky: true, seen });
      }
      return out;
    })()`);
    for (const p of pieces) {
      if (p.sky) check(p.seen > 50, `sky art visible ${p.kind} ${hh}`, p);
      else check(p.above === 0 && p.seen > 50, `ground art below line ${p.kind} ${hh}`, p);
    }
  }
}

async function sceneryTurnsUp() {
  await load({ seed: classic });
  await js('window.__live = false');
  await sleep(40);
  const seen = await game(`(() => {
    const watch = frames => {
      const sky = {}, ground = {};
      let lastSky = null, lastGround = null;
      for (let i = 0; i < frames; i++) {
        if (state === STATE.PLAY) groundScroll += 2.4;
        updateSightings(1);
        if (skySight && skySight !== lastSky) sky[skySight.kind] = (sky[skySight.kind] || 0) + 1;
        if (groundSight && groundSight !== lastGround) ground[groundSight.kind] = (ground[groundSight.kind] || 0) + 1;
        lastSky = skySight; lastGround = groundSight;
      }
      return { sky, ground };
    };
    const HOUR = 216000;
    state = STATE.PLAY; const play = watch(HOUR);
    state = STATE.MENU; groundSight = skySight = null; const menu = watch(HOUR / 3);
    tutorialActive = true; state = STATE.PLAY; groundSight = skySight = null; const tutorial = watch(HOUR / 6);
    tutorialActive = false;
    return { play, menu, tutorial };
  })()`);
  check(Object.keys(seen.play.sky).length === 5 && Object.keys(seen.play.ground).length === 5, 'all seen', seen.play);
  check(Object.keys(seen.menu.ground).every(k => ['rover', 'hopper'].includes(k)), 'menu movers', seen.menu);
  check(!Object.keys(seen.tutorial.sky).length && !Object.keys(seen.tutorial.ground).length, 'none in tutorial', seen.tutorial);
}

h.run(async () => {
  await menuSwitch();
  await settlement();
  await leaderboardTabs();
  await alongsideTheAdFeatures();
  await portals();
  await sceneryStaysInItsPlace();
  await sceneryTurnsUp();
  check((await boards.request('?tier=realms-expert')).status === 400, 'no tier smuggling');
});
