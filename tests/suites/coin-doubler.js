// Which leaderboard a run counts on when it was flown with 2x coins, and what
// the results screen says about it. (v0.47.1) The doubler is dormant in the
// live game, so most of this runs with ?playtest=1.
const h = require('../lib/harness');
const { js, game, check, load, box, tap, stateName, waitFor, skipClock, startPlaying, offerReady, resultsReady, submitName, screenshot, sleep, saved, savedText, boards } = h;

const base = { rocketRushPlayerName: 'TESTER', rocketRushDifficulty: 'expert', rocketRushTutorialRewarded: '1' };
const doubled = { ...base, rocketRushCoinDoubler: JSON.stringify({ runs: 3, day: h.today(), grants: 1 }) };
const PLAYTEST = '?playtest=1';
const setRun = (score, pairs, coins) => game(`score = ${score}; pairsPassed = ${pairs}; runCoins = ${coins}; shieldCharges = 0; asteroids = []; updateHud()`);
// Crash, turn down the continue offer if there is one, and wait for the results.
const endRun = async options => {
  await game('gameOver()');
  if (await stateName() === 'CONTINUE') { await offerReady(); await tap('#continueNoBtn'); }
  await resultsReady(options);
};
const flyAgain = async () => { await skipClock(1000); await game('goToMenu()'); await startPlaying(); };
const resultText = () => game('lbResultRankEl.textContent');
const doublerRuns = () => game('coinDoublerRuns');

async function chargesAndBoards() {
  // The real flow: watch the ad from the menu, then fly.
  await load({ seed: base, query: PLAYTEST });
  await tap('#adRewardBtn');
  await waitFor('coinDoublerRuns === 3');
  check(await doublerRuns() === 3, 'ad grants');
  await sleep(300);
  await startPlaying();
  await setRun(1000, 12, 200);
  await endRun();
  const expert = boards.get('expert'), casual = boards.get('casual-expert');
  check(expert.length === 1 && expert[0].score === 1000, '2x -> competitive', expert);
  check(casual.length === 1 && casual[0].score === 1000 && casual[0].asteroids === 12, '2x -> casual', casual);
  check(await saved('rocketRushBankedCoins') === 400, 'wallet doubled');
  check(await saved('rocketRushLifetimeCoins') === 200, 'lifetime raw');
  check(await resultText() === '🏆 Rank #1 on Expert!\n🏆 Rank #1 on Casual Expert!', 'two lines', await resultText());
  await screenshot('results-two-boards');
  const records = await saved('rocketRushCasualRecords');
  check(records.score.expert === 1000 && records.asteroids.expert === 12 && records.submitted.expert === 1000, 'casual rec', records);
  check((await saved('rocketRushBestSubmittedByTier')).expert === 1000, 'comp submitted');
  check(!(await js(`document.getElementById('gameoverTier').textContent`)).includes('CASUAL'), 'not labelled casual run');

  await flyAgain();
  await setRun(500, 10, 20);
  await endRun();
  check(boards.get('expert').length === 1 && boards.get('casual-expert').length === 1, 'worse run silent');
  check(await game('lbResultEl.style.display') === 'none', 'line hidden');

  await flyAgain();
  await setRun(1500, 15, 20);
  await endRun();
  check(await doublerRuns() === 0, 'charges spent');
  check(boards.get('casual-expert').length === 2 && boards.get('expert').length === 2, 'last charge counts');

  await flyAgain();
  await setRun(2000, 20, 20);
  await endRun();
  check(boards.get('expert').length === 3 && boards.get('casual-expert').length === 2, 'no 2x -> competitive only');
  check(await resultText() === '🏆 Rank #1 on Expert!', 'one line', await resultText());
  check((await saved('rocketRushCasualRecords')).score.expert === 1500, 'casual rec untouched by normal');
}

async function eachBoardKeepsItsOwnBest() {
  boards.clear();
  await load({ seed: { ...doubled, rocketRushBestSubmittedByTier: '{"expert":9000}', rocketRushBestScoreByTier: '{"expert":9000}' }, query: PLAYTEST });
  await startPlaying();
  await setRun(700, 8, 5);
  await endRun();
  check(!boards.raw().expert && boards.get('casual-expert').length === 1, 'only casual improves');
  check(await resultText() === '🏆 Rank #1 on Casual Expert!', 'casual line', await resultText());
  check(await js(`document.getElementById('bestScore').textContent`) === '9,000', 'shows competitive best');

  // 2x coins AND continued: casual only.
  boards.clear();
  await load({ seed: doubled, query: PLAYTEST });
  await startPlaying();
  await setRun(300, 10, 50);
  await game('gameOver()');
  await offerReady();
  await tap('#continueAdBtn');
  await waitFor(h.PLAY_BEGINS);
  await setRun(900, 20, 80);
  await game('gameOver()');
  await resultsReady();
  const casual = boards.get('casual-expert');
  check(!boards.raw().expert && casual.length === 1 && casual[0].score === 900, 'continued+2x casual only', boards.raw());
  check(await saved('rocketRushBankedCoins') === 160, 'doubled total');

  // A run with no coins still counts, but keeps the charge.
  boards.clear();
  await load({ seed: doubled, query: PLAYTEST });
  await startPlaying();
  await setRun(40, 4, 0);
  await endRun();
  check(boards.get('casual-expert').length === 1 && await doublerRuns() === 3, '0 coins');

  // First-time player: a refused name, then a good one that goes to both boards.
  boards.clear();
  await load({ seed: { ...doubled, rocketRushPlayerName: '' }, query: PLAYTEST });
  await startPlaying();
  await setRun(800, 12, 9);
  await endRun();
  await submitName('FUCK');
  check(!boards.raw().expert && await game('lbNameMsg.style.display') !== 'none' && await game('lbResultEntryEl.style.display') !== 'none', 'bad name reopens');
  await submitName('NEWBIE');
  check(boards.get('expert').length === 1 && boards.get('casual-expert').length === 1, 'name -> both');
  check(await savedText('rocketRushPlayerName') === 'NEWBIE', 'name saved');
}

async function whenTheNetworkMisbehaves() {
  // `failsWhen` sees isCasual, whether the submission is for the casual board.
  const flyWithFailures = async failsWhen => {
    boards.clear();
    await load({ seed: doubled, query: PLAYTEST });
    await js(`(() => {
      const realFetch = window.fetch;
      window.fetch = (url, options) => {
        const isCasual = !!(options && options.body && options.body.includes('casual'));
        return (${failsWhen}) ? Promise.reject(new Error('x')) : realFetch(url, options);
      };
    })()`);
    await startPlaying();
    await setRun(800, 12, 9);
    await endRun();
  };
  await flyWithFailures('isCasual');
  check(await resultText() === '🏆 Rank #1 on Expert!\n🏆 Casual: not submitted', 'casual fails', await resultText());
  check((await saved('rocketRushCasualRecords')).submitted.expert === 0 && (await saved('rocketRushBestSubmittedByTier')).expert === 800, 'only accepted is marked');
  await flyWithFailures('!isCasual');
  check(await resultText() === '🏆 Classic: not submitted\n🏆 Rank #1 on Casual Expert!', 'comp fails', await resultText());
  await flyWithFailures('true');
  check(await resultText() === '🏆 Couldn\'t reach leaderboard', 'both fail', await resultText());

  boards.clear();
  await load({ seed: doubled, query: PLAYTEST });
  await startPlaying();
  await setRun(90000000, 1, 9);
  await endRun();
  check(await resultText() === '🏆 Score not accepted', 'refused', await resultText());

  // The answers arrive after the player has left the results screen: hold them
  // back until then.
  boards.clear();
  await load({ seed: doubled, query: PLAYTEST });
  await js(`(() => {
    const realFetch = window.fetch;
    const left = new Promise(resolve => { window.__deliverAnswers = resolve; });
    window.fetch = async (url, options) => { const answer = await realFetch(url, options); await left; return answer; };
  })()`);
  await startPlaying();
  await setRun(800, 12, 9);
  await endRun({ submitted: false });
  await skipClock(1000);
  await game('goToMenu(); lbResultGen++');
  await js('window.__deliverAnswers()');
  await waitFor(`(JSON.parse(localStorage.getItem('rocketRushBestSubmittedByTier')) || {}).expert === 800 && JSON.parse(localStorage.getItem('rocketRushCasualRecords')).submitted.expert === 800`);
  check((await saved('rocketRushCasualRecords')).submitted.expert === 800 && (await saved('rocketRushBestSubmittedByTier')).expert === 800, 'late marks both');
}

async function inertInTheLiveGame() {
  // Leftover charges in a live save do nothing, and the request is unchanged.
  boards.clear();
  await load({ seed: doubled });
  await js(`(() => {
    window.__bodies = [];
    const realFetch = window.fetch;
    window.fetch = (url, options) => { if (options && options.body) __bodies.push(options.body); return realFetch(url, options); };
  })()`);
  await startPlaying();
  await setRun(1200, 20, 300);
  await endRun();
  check(!boards.raw()['casual-expert'] && boards.get('expert').length === 1, 'live: competitive only');
  const bodies = await js('__bodies');
  check(JSON.stringify(bodies) === JSON.stringify(['{"tier":"expert","name":"TESTER","score":1200,"asteroids":20}']), 'live body', bodies);
  check(await saved('rocketRushCasualRecords') === null, 'live: no casual save');
  check(await saved('rocketRushBankedCoins') === 300, 'live not doubled');
}

async function fitsASmallPhone() {
  await load({ w: 360, h: 640, seed: doubled, query: PLAYTEST });
  await game('openLeaderboard()');
  await sleep(400);
  await tap('[data-lbboard=casual]');
  await sleep(300);
  const note = await box('#lbBoardNote'), close = await box('#leaderboardCloseBtn');
  check(note.h < 20 && close.y + close.h <= 640, 'note one line', [note, close]);
  await screenshot('casual-board-note');

  boards.clear();
  await load({ w: 360, h: 640, seed: doubled, query: PLAYTEST });
  await startPlaying();
  await setRun(1000, 12, 200);
  await endRun();
  const retry = await box('#restartBtn');
  check(retry.y + retry.h <= 640, 'results fit', retry);
  await screenshot('results-two-boards-640');
}

h.run(async () => {
  await chargesAndBoards();
  await eachBoardKeepsItsOwnBest();
  await whenTheNetworkMisbehaves();
  await inertInTheLiveGame();
  await fitsASmallPhone();
});
