// "Watch an ad to continue" and the casual leaderboard. (v0.47.0) The offer is
// dormant in the live game, so most of this runs with ?playtest=1, where the
// ad is a simulated panel.
const h = require('../lib/harness');
const { js, game, check, load, box, tap, stateName, waitFor, skipClock, startPlaying, skipCountdown, offerReady, resultsReady, submitName, screenshot, sleep, saved, boards } = h;

const seed = { rocketRushPlayerName: 'TESTER', rocketRushDifficulty: 'expert', rocketRushTutorialRewarded: '1' };
const PLAYTEST = '?playtest=1';
const setRun = (score, pairs, coins) => game(`score = ${score}; pairsPassed = ${pairs}; runCoins = ${coins}; shieldCharges = 0; asteroids = []; updateHud()`);
const crash = () => game('gameOver()');
const isActive = id => js(`document.getElementById('${id}').classList.contains('active')`);
const text = id => js(`document.getElementById('${id}').textContent.replace(/\\u00A0/g, ' ')`);
const listText = () => game('lbListEl.textContent');
const press = id => js(`document.getElementById('${id}').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
// The revived run is live again. Notes where the rocket was at that moment.
const revived = () => waitFor(h.PLAY_BEGINS + ' && (window.__yAtRevival = rocket.y, true)');

async function dormantInTheLiveGame() {
  await load({ seed });
  await startPlaying();
  await setRun(1200, 20, 300);
  await crash();
  check(await stateName() === 'DEAD', 'live: no offer', await stateName());
  await resultsReady();
  check(!await isActive('continueScreen'), 'live: no continue screen');
  check(boards.get('expert')[0]?.score === 1200, 'competitive submit');
  check(!boards.raw()['casual-expert'], 'no casual');
  await game('goToMenu(); openLeaderboard()');
  await sleep(300);
  check(await js(`!document.querySelector('[data-lbboard=casual]') && !!document.querySelector('[data-lbboard=realms]')`), 'live: no casual tab');
  boards.clear();
}

async function continueARun() {
  await load({ seed, query: PLAYTEST });
  await startPlaying();
  await setRun(4000, 30, 500);
  await game('asteroids.push({ x: 80, y: 0, w: 58, h: 600, passed: false, seed: 1, top: true })');
  await waitFor('state === STATE.CONTINUE');
  check(await stateName() === 'CONTINUE', 'real collision -> offer', await stateName());
  const scoreAtCrash = await game('score');
  check(!await saved('rocketRushBankedCoins'), 'nothing banked yet');

  await waitFor(`continueScreen.classList.contains('active') &&
    (document.getElementById('continueNoBtn').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), true)`);
  check(await stateName() === 'CONTINUE', 'tap guard');
  await offerReady();
  await screenshot('continue-offer');
  const warning = await game('continueWarn.textContent');
  check(await game(`continueWarn.style.display === ''`) && warning.includes('4,0'), 'warns', warning);

  // Backing out of the ad returns to the offer. The ad has to survive the real
  // tap that opened it (CANCEL appears under the finger), so look half a second
  // later. It only lasts a few seconds, so cancel from inside the page.
  await tap('#continueAdBtn');
  check(await js(`new Promise(done => setTimeout(() => {
    const showing = document.getElementById('adSimScrim').classList.contains('active');
    document.getElementById('adSimSkip').click();
    done(showing);
  }, 500))`), 'ad shows');
  check(!await isActive('adSimScrim') && await stateName() === 'CONTINUE', 'cancel -> offer');
  await tap('#continueAdBtn');
  await js('history.back()');
  await sleep(200);
  check(!await isActive('adSimScrim') && await stateName() === 'CONTINUE', 'android back leaves ad only', await stateName());

  // Watching it revives the run.
  await tap('#continueAdBtn');
  check(await waitFor('state === STATE.PAUSED && resuming'), 'revive countdown');
  check(await revived(), 'playing again');
  check(await game('shieldCharges') >= 1, 'shield');
  check(await game('score') === scoreAtCrash, 'score kept');
  check((await text('tierBadge')).includes('CASUAL'), 'badge');

  // Settlement: the total goes to casual and the wallet, only the part before
  // the ad counts competitively.
  await setRun(9000, 60, 1400);
  await crash();
  check(await stateName() === 'DEAD', 'second crash final', await stateName());
  await resultsReady();
  await screenshot('casual-result');
  check(!boards.raw().expert, 'competitive board untouched', boards.raw());
  const casual = boards.get('casual-expert');
  check(casual.length === 1 && casual[0].score === 9000 && casual[0].asteroids === 60, 'casual entry', casual);
  const bests = await saved('rocketRushBestScoreByTier');
  check(bests.expert === scoreAtCrash, 'competitive best=pre-ad', bests);
  const records = await saved('rocketRushCasualRecords');
  check(records.score.expert === 9000 && records.submitted.expert === 9000 && records.asteroids.expert === 60, 'casual rec', records);
  check(await saved('rocketRushBestSubmittedByTier') === null, 'competitive submitted untouched');
  check(await saved('rocketRushMasterUnlocked') === null, 'master not unlocked by ad score');
  check(await saved('rocketRushBankedCoins') === 1400, 'wallet total', await saved('rocketRushBankedCoins'));
  check(await saved('rocketRushLifetimeCoins') === 500, 'lifetime pre-ad', await saved('rocketRushLifetimeCoins'));
  const rank = await game('lbResultRankEl.textContent');
  check(rank.includes('Casual Expert'), 'rank text', rank);
  check(await text('bestScore') === '9,000', 'best shown');

  // The next run is an ordinary competitive one again.
  await skipClock(1000);
  await tap('#restartBtn');
  check(await stateName() === 'READY' && await game('continuedFrom') === null, 'retry resets');
  check(!(await text('tierBadge')).includes('CASUAL'), 'badge reset');
  await skipCountdown();
  await setRun(6000, 40, 100);
  await crash();
  await offerReady();
  await tap('#continueNoBtn');
  check(await stateName() === 'DEAD', 'declined', await stateName());
  await resultsReady();
  check(await isActive('gameOverScreen'), 'results after decline');
  check(boards.get('expert')[0]?.score === 6000, 'declined -> competitive');
  check(await saved('rocketRushMasterUnlocked') === 1, 'master unlocked by earned');
  check(await saved('rocketRushBankedCoins') === 1500, 'banked once', await saved('rocketRushBankedCoins'));
  check(await text('gameoverTitle') === 'GAME OVER', 'title');
}

async function leaderboardTabs() {
  await js(`window.__pnOff += 1000; E('goToMenu(); openLeaderboard()'); 1`);
  check(await waitFor(`lbListEl.textContent.includes('6,000')`), 'competitive list');
  await sleep(300);
  await tap('[data-lbboard=casual]');
  await waitFor(`lbListEl.textContent.includes('9,000')`);
  const list = await listText();
  check(list.includes('9,000') && !list.includes('6,000'), 'casual list');
  await screenshot('casual-board');
  await load({ w: 360, h: 640, seed, query: PLAYTEST });
  await game('openLeaderboard()');
  await sleep(500);
  await tap('[data-lbboard=casual]');
  await sleep(200);
  const close = await box('#leaderboardCloseBtn');
  check(close.y + close.h <= 640, 'close fits', close);
}

async function everyOtherWayOut() {
  await startPlaying();
  await setRun(100, 20, 50);
  await js(`E('gameOver()'); dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  check(await stateName() === 'DEAD', 'esc during explosion settles');
  await sleep(1200);
  check(!await isActive('continueScreen'), 'offer never pops after settle');

  await game('goToMenu()');
  await startPlaying();
  await setRun(100, 20, 50);
  await crash();
  const before = await saved('rocketRushBankedCoins');
  await js(`dispatchEvent(new PageTransitionEvent('pagehide'))`);
  check(await saved('rocketRushBankedCoins') === before + 50, 'pagehide banks');

  await game('goToMenu()');
  await startPlaying();
  await setRun(100, 3, 50);
  await crash();
  check(await stateName() === 'DEAD', '<5 pairs no offer');

  await game('goToMenu()');
  await startPlaying();
  await setRun(700, 20, 50);
  await game('phoenixFloorGraceMs = 0; rocket.y = 598; rocket.vy = 5');
  await waitFor('state !== STATE.PLAY');
  check(await stateName() === 'CONTINUE', 'floor crash offers');
  await offerReady();
  await tap('#continueAdBtn');
  await revived();
  const y = await js('window.__yAtRevival');
  check(y > 250 && y < 400, 'mid field', y);
  await tap('#pauseBtn');
  check(await stateName() === 'PAUSED', 'pause in continued');
  await sleep(300);
  await tap('#pauseQuitBtn');
  await sleep(800);
  check(await stateName() === 'DEAD' && (await text('gameoverTier')).includes('CASUAL'), 'end run casual');

  await js(`window.__pnOff += 1000; E('goToMenu(); startTutorial()'); window.__pnOff += 300; E('beginCountdown()'); 1`);
  await waitFor('state === STATE.PLAY || state === STATE.TUTORIAL_INFO');
  await sleep(500);
  await game('state = STATE.PLAY; pairsPassed = 20; gameOver()');
  check(await stateName() === 'DEAD', 'tutorial no offer');
}

async function interruptions() {
  // The app is hidden when the ad finishes: wait on the pause screen.
  await load({ seed, query: PLAYTEST });
  await startPlaying();
  await setRun(50, 20, 5);
  await crash();
  await offerReady();
  await tap('#continueAdBtn');
  await h.setHidden(true);
  await waitFor('state === STATE.PAUSED');
  await sleep(3000);
  check(await stateName() === 'PAUSED' && await game('!resuming'), 'ad ends hidden -> paused');
  await h.setHidden(false);

  // Hidden while the offer is unanswered: settle, in case the app is killed.
  await load({ seed, query: PLAYTEST });
  await startPlaying();
  await setRun(70, 20, 55);
  await crash();
  await offerReady();
  await h.setHidden(true);
  check(await stateName() === 'DEAD' && await saved('rocketRushBankedCoins') === 55, 'hide on offer banks');
  await h.setHidden(false);

  // A stray NO THANKS behind the ad does nothing.
  await load({ seed, query: PLAYTEST });
  await startPlaying();
  await setRun(80, 20, 56);
  await crash();
  await offerReady();
  await tap('#continueAdBtn');
  await press('continueNoBtn');
  check(await stateName() === 'CONTINUE', 'no-thanks ignored behind ad');
  check(await revived(), 'ad still pays out');

  // A player with no saved name types it on the results screen.
  await load({ seed: { ...seed, rocketRushPlayerName: '' }, query: PLAYTEST });
  await startPlaying();
  await setRun(300, 10, 5);
  await crash();
  await offerReady();
  await tap('#continueAdBtn');
  await revived();
  await setRun(800, 12, 9);
  await crash();
  await resultsReady();
  await submitName('NEWBIE');
  check(boards.get('casual-expert').some(e => e.name === 'NEWBIE' && e.score === 800) && !boards.get('expert').some(e => e.name === 'NEWBIE'), 'name entry -> casual', boards.raw());
}

async function serverRefusesUnknownBoards() {
  const post = body => boards.request('', { method: 'POST', body: JSON.stringify(body) });
  check((await boards.request('?tier=expert&board=zzz')).status === 400, 'bad board get');
  check((await post({ tier: 'expert', name: 'ABC', score: 5, asteroids: 1, board: 'zzz' })).status === 400, 'bad board post');
  check((await boards.request('?tier=expert&board=competitive')).status === 200 && (await boards.request('?tier=casual-expert')).status === 400, 'other');
}

h.run(async () => {
  await dormantInTheLiveGame();
  await continueARun();
  await leaderboardTabs();
  await everyOtherWayOut();
  await interruptions();
  await serverRefusesUnknownBoards();
});
