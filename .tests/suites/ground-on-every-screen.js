// The ground strip under the field: always visible, score inside it, nothing
// off screen, and exactly the same in the live game and with ?playtest=1. The
// ground is where a player dies, so a missing one means dying to an invisible
// floor. (v0.47.0, v0.47.1)
const h = require('../lib/harness');
const { js, game, check, load, startPlaying, screenshot, sleep } = h;

const base = { rocketRushPlayerName: 'TESTER', rocketRushDifficulty: 'expert', rocketRushTutorialRewarded: '1' };
const PHONE = true, DESKTOP = false;
const SCREENS = [
  [384, 824, PHONE], [412, 915, PHONE], [384, 699, PHONE], [412, 780, PHONE], [384, 650, PHONE],
  [384, 630, PHONE], [360, 640, PHONE], [360, 600, PHONE], [360, 580, PHONE], [800, 1280, PHONE],
  [673, 841, PHONE], [1366, 650, DESKTOP], [1366, 768, DESKTOP], [1920, 950, DESKTOP], [2560, 1300, DESKTOP],
];

const measure = () => js(`(() => {
  const canvas = document.getElementById('game').getBoundingClientRect(), hud = document.getElementById('hud').getBoundingClientRect();
  const scale = canvas.width / 360;
  return {
    ground: Math.round(E('H') - 600), killLine: canvas.top + 600 * scale,
    hudTop: hud.top, hudBottom: hud.bottom, hudClass: E('hud').className,
    top: canvas.top, bottom: canvas.bottom, left: canvas.left, right: canvas.right,
  };
})()`);

h.run(async () => {
  for (const [w, hh, mobile] of SCREENS) {
    for (const fill of [null, true, false]) {
      const seed = fill === null ? base : { ...base, rocketRushDisplay: JSON.stringify({ fillScreen: fill }) };
      const both = [];
      for (const query of ['', '?playtest=1']) {
        await load({ seed, w, h: hh, mobile, query });
        await startPlaying();
        await game('score = 12345; updateHud()');
        await sleep(40);
        const m = await measure(), where = [w, hh, fill, query];
        both.push(m);
        check(m.ground >= 20 && m.killLine < hh, 'ground ' + where, m);
        check(m.hudTop >= m.killLine && m.hudBottom <= m.bottom + 1, 'score in ground ' + where, m);
        check(m.top >= -1 && m.bottom <= hh + 1 && m.left >= -1 && m.right <= w + 1, 'on screen ' + where, m);
      }
      check(JSON.stringify(both[0]) === JSON.stringify(both[1]), 'main==playtest ' + [w, hh, fill], both);
    }
  }
  if (process.env.RR_SCREENSHOTS) {
    for (const [w, hh, mobile, name] of [[384, 650, true, 'ground-short-phone'], [1366, 650, false, 'ground-laptop']]) {
      await load({ seed: base, w, h: hh, mobile });
      await startPlaying();
      await sleep(700);
      await screenshot(name);
    }
  }
});
