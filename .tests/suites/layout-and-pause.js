// The game box, FILL SCREEN, safe-area insets, the menu title, and the pause
// button. (v0.45.0 - v0.47.0)
const h = require('../lib/harness');
const { js, game, check, load, box, touch, tap, stateName, waitFor, startPlaying, skipCountdown, screenshot, sleep, savedText } = h;

const isHidden = selector => js(`document.querySelector('${selector}').classList.contains('hidden')`);
const keepAlive = () => game('shieldIFrameMs = 1e9');
const PAUSE_SHOWN = `!document.getElementById('pauseBtn').classList.contains('hidden')`;

async function boxFitsEveryScreen() {
  const screens = [
    [412, 915, true], [384, 832, true], [360, 800, true], [360, 640, true], [390, 844, true],
    [768, 1024, true], [1366, 650, false], [1920, 1000, false], [900, 400, true],
  ];
  for (const [w, hh, mobile] of screens) {
    for (const fill of [null, true, false]) { // null = the player never touched the switch
      await load({ w, h: hh, mobile, seed: fill === null ? {} : { rocketRushDisplay: JSON.stringify({ fillScreen: fill }) } });
      const b = await box('#wrap');
      const H = await game('H'), W = await game('W');
      const filling = await js(`document.body.classList.contains('fill-screen')`);
      const t = `${w}x${hh} fill=${fill}`;
      check(W === 360, t + ' W');
      check(filling === (fill === null ? hh > w : fill), t + ' class', filling);
      check(b.w <= w + .5 && b.h <= hh + .5, t + ' inside viewport', b);
      if (filling && hh > w) check(Math.abs(b.h - hh) < 1, t + ' full height', b);
      if (w < hh * 0.61 || hh > 533) check(H >= 599, t + ' field fully visible', H);
    }
  }
}

async function boxRespectsNotches() {
  const insets = (top, bottom) => h.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, bottom } });
  for (const [w, hh] of [[820, 1180], [768, 1024], [673, 841], [412, 915], [360, 640]]) {
    await load({ w, h: hh });
    await insets(24, 20);
    await sleep(300);
    const H = await game('H');
    const c = await js(`(() => {
      const g = document.getElementById('game'), b = g.getBoundingClientRect();
      return [b.width / b.height, g.width / g.height, b.bottom, innerHeight];
    })()`);
    check(H >= 599.5, `insets ${w}x${hh} floor visible`, H);
    check(Math.abs(c[0] - c[1]) < .004, `insets ${w}x${hh} not squashed`, c);
    check(c[2] <= hh - 19, 'inside inset', c);
    await insets(0, 0);
  }
}

async function menusFit() {
  for (const [w, hh] of [[1366, 650], [1280, 600], [1920, 950], [412, 915], [360, 640]]) {
    await load({ w, h: hh, mobile: w < 500, seed: { rocketRushTutorialRewarded: '1' } });
    const lines = await js(`(() => {
      const e = document.querySelector('#startScreen .title');
      return e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).fontSize);
    })()`);
    check(lines < 2, `title one line ${w}x${hh}`, lines);
  }
  // Settings is taller than a landscape phone, so it has to scroll with a finger.
  for (const [w, hh] of [[915, 412], [800, 360]]) {
    await load({ w, h: hh });
    await game('showOverlay(settingsScreen); hideOverlay(startScreen)');
    await sleep(350);
    await touch('touchStart', [{ x: w / 2, y: hh * .8 }]);
    for (let i = 1; i <= 12; i++) {
      await touch('touchMove', [{ x: w / 2, y: hh * .8 - i * 20 }]);
      await sleep(16);
    }
    await touch('touchEnd', []);
    await sleep(500);
    const b = await js(`(() => { const b = [...document.querySelectorAll('#settingsScreen .btn')].pop().getBoundingClientRect(); return [b.top, b.bottom]; })()`);
    check(b[1] <= hh, `close reachable ${w}x${hh}`, b);
    await screenshot('settings-landscape-' + hh);
  }
}

async function fillScreenSwitch() {
  await load();
  await game('showOverlay(settingsScreen); hideOverlay(startScreen); refreshSettingsUI()');
  await sleep(400);
  await screenshot('settings');
  const before = await game('H');
  await tap('#fillToggle');
  check(await game('H') < before, 'toggle off shrinks');
  check(await js(`document.getElementById('fillToggle').getAttribute('aria-checked')`) === 'false', 'aria');
  check(await savedText('rocketRushDisplay') === '{"fillScreen":false}', 'persist');
  await tap('#fillToggle');
  check(await game('H') === before, 'toggle on restores');
}

async function pauseButton() {
  await load();
  await sleep(300);
  await screenshot('menu');
  check(await js(`document.getElementById('pauseBtn').disabled`), 'hidden on menu');

  // Launch: hidden while waiting for the first tap, usable during 3-2-1.
  await game('startGame()');
  await sleep(120);
  check(await isHidden('#pauseBtn'), 'hidden in READY');
  await js(`window.__pnOff += 300; E('beginCountdown()'); 1`);
  check(await waitFor('state === STATE.COUNTDOWN && ' + PAUSE_SHOWN, 2000), 'shown in countdown');
  await tap('#pauseBtn');
  check(await stateName() === 'READY', 'pause in countdown -> READY', await stateName());
  check(await game('thrusting') === false, 'no thrust');

  // During play.
  await skipCountdown();
  await keepAlive();
  await sleep(300);
  await screenshot('play');
  await tap('#pauseBtn');
  check(await stateName() === 'PAUSED', 'pause in play', await stateName());
  check(await game('thrusting') === false, 'no thrust 2');
  await sleep(350);
  await screenshot('paused');
  check(await isHidden('#pauseBtn'), 'hidden while paused');

  // During the 3-2-1 after RESUME.
  await tap('#pauseResumeBtn');
  await waitFor('resuming && ' + PAUSE_SHOWN, 2000);
  await tap('#pauseBtn');
  await sleep(300);
  check(await stateName() === 'PAUSED' && await game('pauseScreen.classList.contains("active") && !resuming'), 'pause during resume 3-2-1');
  await sleep(2500);
  check(await stateName() === 'PAUSED', 'countdown really cancelled');
  await tap('#pauseResumeBtn');
  check(await waitFor(h.PLAY_BEGINS), 'resumes');

  // It doesn't sit on top of the powerup badges or the mute button.
  await game('shieldCharges = 4; focusTime = 3000; focusTimeMax = 3000; doubleTime = 5000; magnetTime = 5000');
  await sleep(150);
  const pause = await box('#pauseBtn'), powerups = await box('#powerups'), mute = await box('#muteToggle');
  check(powerups.y >= pause.y + pause.h, 'badges clear of pause', { pause, powerups });
  check(mute.x + mute.w < pause.x, 'mute clear');
  await screenshot('powerup-badges');

  await h.setHidden(true);
  check(await stateName() === 'PAUSED', 'auto pause on hide');
  await h.setHidden(false);

  for (const [w, hh] of [[360, 640], [360, 800]]) {
    await load({ w, h: hh });
    await startPlaying();
    await keepAlive();
    await sleep(900);
    await screenshot('play-' + hh);
  }
}

h.run(async () => {
  await boxFitsEveryScreen();
  await boxRespectsNotches();
  await menusFit();
  await fillScreenSwitch();
  await pauseButton();
});
