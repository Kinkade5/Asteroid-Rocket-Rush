// The leaderboard, shop, results and play screen on 16 screen sizes, from
// 360x512 up, in the live game and with ?playtest=1. Menus are what break when
// the game box changes size. (v0.47.1)
const h = require('../lib/harness');
const { js, game, check, load, tap, startPlaying, waitFor, screenshot, sleep, saved, savedText, boards } = h;

const base = {
  rocketRushPlayerName: 'TESTER', rocketRushDifficulty: 'expert', rocketRushTutorialRewarded: '1',
  rocketRushLifetimeCoins: '100000', rocketRushNgPlusRevealSeen: '1', rocketRushMeterStarsGranted: '1',
  rocketRushBankedCoins: '1234567',
};
const PHONE = true, DESKTOP = false;
const SCREENS = [
  [360, 512, PHONE], [360, 560, PHONE], [375, 553, PHONE], [360, 600, PHONE], [360, 616, PHONE], [360, 640, PHONE],
  [384, 650, PHONE], [390, 664, PHONE], [384, 699, PHONE], [412, 780, PHONE], [412, 915, PHONE], [844, 340, PHONE],
  [1280, 585, DESKTOP], [1280, 600, DESKTOP], [1366, 650, DESKTOP], [1920, 950, DESKTOP],
];

async function leaderboardFits(where, mobile) {
  await game('openLeaderboard()');
  await waitFor(`document.querySelectorAll('.lb-row').length >= 3`);
  await sleep(350);
  const lb = await js(`(() => {
    const wrap = document.getElementById('wrap').getBoundingClientRect();
    const names = [...document.querySelectorAll('.lb-row .lb-name')].slice(0, 3).map(e => [e.textContent, e.scrollWidth > e.clientWidth]);
    const cut = [...document.querySelectorAll('.lb-tier, .lb-points, .lb-rounds, .lb-col-points, .lb-col-rounds')]
      .filter(e => e.offsetParent)
      .map(e => { const r = e.getBoundingClientRect(); return [e.textContent, e.scrollWidth > e.clientWidth + 1, r.right > wrap.right + .5 || r.left < wrap.left - .5]; })
      .filter(x => x[1] || x[2]);
    const right = s => document.querySelector(s).getBoundingClientRect().right;
    return { names, cut, offset: Math.round(right('.lb-col-points') - right('.lb-row .lb-points')) };
  })()`);
  check(lb.names.length === 3 && lb.names.every(x => !x[1]), 'names ' + where, lb.names);
  check(!lb.cut.length, 'lb overflow ' + where, lb.cut);
  check(Math.abs(lb.offset) <= (mobile ? 2 : 18), 'columns align ' + where, lb.offset); // desktop has a scrollbar
}

async function shopFits(where) {
  await js(`document.getElementById('shopBtn').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
  await sleep(350);
  const shop = await js(`(() => {
    const grid = document.getElementById('shopCategories'), shown = e => e.offsetParent;
    return {
      over: shown(grid) ? grid.scrollWidth - grid.clientWidth : 0,
      cutNames: [...document.querySelectorAll('.category-tile-name')].filter(e => shown(e) && e.scrollWidth > e.parentNode.clientWidth).length,
      tabs: [...document.querySelectorAll('.shop-tab')].filter(shown).map(e => [Math.round(e.offsetHeight), e.scrollWidth > e.clientWidth]),
    };
  })()`);
  check(shop.over <= 0 && !shop.cutNames && shop.tabs.every(([height, cut]) => height < 36 && !cut), 'shop ' + where, shop);
}

async function playAndResultsFit(where, hh) {
  await startPlaying();
  await game('score = 123456; pairsPassed = 456; updateHud()');
  await sleep(40);
  const p = await js(`(() => {
    const c = document.getElementById('game').getBoundingClientRect(), scale = c.width / 360;
    return { killLine: Math.round(c.top + 600 * scale), ground: Math.round(c.bottom - c.top - 600 * scale), squash: scale - c.height / E('H') };
  })()`);
  check(p.killLine < hh - 10 && p.ground >= 14, 'ground ' + where, p);
  check(Math.abs(p.squash) < .01, 'not squashed ' + where, p);
  await game('state = STATE.PAUSED; gameOver({ quit: true })');
  await h.resultsReady({ submitted: false });
  const stats = await js(`(() => { const e = document.querySelector('.stats-row'); return [e.scrollWidth, e.clientWidth]; })()`);
  check(stats[0] <= stats[1] + 1, 'stats ' + where, stats);
}

// One board's submission never answers: the other is still recorded, and a
// newly typed name is still saved.
async function oneBoardStalls() {
  for (const name of ['TESTER', '']) {
    boards.clear();
    await load({ seed: { ...base, rocketRushPlayerName: name, rocketRushCoinDoubler: JSON.stringify({ runs: 3, day: h.today(), grants: 1 }) }, query: '?playtest=1' });
    await js(`(() => {
      const realFetch = window.fetch;
      window.fetch = (url, options) => options && options.body && options.body.includes('casual') ? new Promise(() => {}) : realFetch(url, options);
    })()`);
    await startPlaying();
    await game('score = 1000; pairsPassed = 4; runCoins = 10; gameOver()');
    await h.resultsReady({ submitted: false });
    if (!name) {
      await js(`document.getElementById('lbNameInput').value = 'NEWBIE'`);
      await tap('#lbSubmitBtn');
    }
    await waitFor(`(JSON.parse(localStorage.getItem('rocketRushBestSubmittedByTier')) || {}).expert === 1000`);
    check((await saved('rocketRushBestSubmittedByTier'))?.expert === 1000, 'marked while other stalls');
    check(await savedText('rocketRushPlayerName') === (name || 'NEWBIE'), 'name saved');
  }
}

h.run(async () => {
  const row = (name, score, asteroids) => ({ name, score, asteroids, ts: 1 });
  boards.set('expert', [
    row('ROCKETACE', 1234567, 1234), row('STARLIGHT', 98765, 321), row('BOB', 15871, 79), row('MOMMOMMOM-WM', 900, 12),
    ...Array.from({ length: 30 }, (_, i) => row('AAA' + i, 500 - i, 5)),
  ]);
  for (const [w, hh, mobile] of SCREENS) {
    for (const query of ['', '?playtest=1']) {
      const where = [w, hh, query].join(' ');
      const pictured = !query && [[375, 553], [412, 915], [1366, 650]].some(s => s[0] === w && s[1] === hh);
      await load({ seed: base, w, h: hh, mobile, query });
      await leaderboardFits(where, mobile);
      if (pictured) await screenshot('leaderboard-' + w);
      await load({ seed: base, w, h: hh, mobile, query });
      await shopFits(where);
      if (pictured) await screenshot('shop-' + w);
      await load({ seed: base, w, h: hh, mobile, query });
      await playAndResultsFit(where, hh);
    }
  }
  await oneBoardStalls();
});
