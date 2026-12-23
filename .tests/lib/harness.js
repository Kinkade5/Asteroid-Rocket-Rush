// Drives the real game in headless Chrome for one suite.
//
// Each suite is its own process with its own browser, its own local server and
// its own empty leaderboard, so suites can't affect each other.
//
// Nothing here can reach the live site: the page is served from 127.0.0.1, the
// leaderboard is the real function running in this process over an in-memory
// store, and Chrome is started unable to look up any other host. A suite also
// fails if the page so much as tries.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const { instrumentGame, instrumentLeaderboard } = require('./instrument');
const { findChrome } = require('./find-chrome');

const ROOT = path.join(__dirname, '..', '..');
const SCREENSHOT_DIR = path.join(ROOT, '.tests', 'screenshots');
const SUITE_TIMEOUT_MS = 20 * 60 * 1000; // normally 1-3 minutes; a starved laptop took 12

const sleep = ms => new Promise(r => setTimeout(r, ms));
const readRepoFile = name => fs.readFileSync(path.join(ROOT, name), 'utf8');

// ---------------------------------------------------------------- local server

const pages = { '/blank.html': '<!doctype html>', '/game.html': null };
let leaderboard, base;

// Serve another build of the game (compare-classic.js uses this).
const addPage = (name, html) => { pages['/' + name] = instrumentGame(html); };

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://local');
  if (pathname === '/.netlify/functions/leaderboard') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const r = await leaderboard.default(new Request('http://local' + req.url, { method: req.method, body: req.method === 'POST' ? body : undefined }));
    res.writeHead(r.status, { 'content-type': 'application/json' });
    return res.end(await r.text());
  }
  if (pages[pathname]) {
    res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' });
    return res.end(pages[pathname]);
  }
  if (pathname === '/manifest.json' || /^\/icon-[\w-]+\.png$/.test(pathname)) {
    res.writeHead(200, { 'content-type': pathname.endsWith('.png') ? 'image/png' : 'application/json', 'cache-control': 'no-store' });
    return res.end(fs.readFileSync(path.join(ROOT, pathname)));
  }
  res.writeHead(404);
  res.end();
});

// ------------------------------------------------- Chrome DevTools connection

let ws, nextId = 0;
const pending = new Map();
const eventWaiters = [];
const pageErrors = [];      // uncaught exceptions and console.error calls
const outsideRequests = []; // anything not addressed to the local server

const send = (method, params = {}) => {
  const id = ++nextId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
};
const nextEvent = method => new Promise(resolve => eventWaiters.push({ method, resolve }));

function onMessage(message) {
  const d = JSON.parse(message.data);
  if (d.id) {
    const { resolve, reject } = pending.get(d.id);
    pending.delete(d.id);
    return d.error ? reject(new Error(d.error.message)) : resolve(d.result);
  }
  const p = d.params;
  if (d.method === 'Runtime.exceptionThrown') {
    pageErrors.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
  } else if (d.method === 'Runtime.consoleAPICalled' && p.type === 'error') {
    pageErrors.push('console: ' + p.args.map(a => a.value || a.description || '').join(' '));
  } else if (d.method === 'Network.requestWillBeSent') {
    const url = p.request.url;
    if (/^(https?|wss?):/.test(url) && !url.startsWith(base)) outsideRequests.push(url);
  }
  const i = eventWaiters.findIndex(w => w.method === d.method);
  if (i >= 0) eventWaiters.splice(i, 1)[0].resolve(p);
}

// Port 0 lets Chrome pick a free port, so two suites can never collide. It
// writes the choice to a file in the profile folder.
async function startChrome(profile) {
  const args = [
    '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--mute-audio',
    '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', // no outside network
    '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions',
  ];
  if (process.platform === 'linux') {
    args.push('--disable-dev-shm-usage');                     // containers have a tiny /dev/shm
    if (process.getuid() === 0) args.push('--no-sandbox');    // Chrome won't start sandboxed as root
  }
  const chrome = spawn(findChrome(), [...args, 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let waited = 0; waited < 60000; waited += 200) {
    await sleep(200);
    if (chrome.exitCode !== null) throw new Error('Chrome exited straight away, with code ' + chrome.exitCode);
    try {
      const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = targets.find(t => t.type === 'page');
      if (page) return { chrome, url: page.webSocketDebuggerUrl };
    } catch { /* not up yet */ }
  }
  chrome.kill();
  throw new Error('Chrome did not start within 60 seconds');
}

// ------------------------------------------------------- what suites work with

// Evaluate JavaScript in the page and return its value.
const js = async code => {
  const r = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(code.slice(0, 160) + ' => ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
// Evaluate code inside the game itself, where `score`, `state`, `rocket` etc. are in scope.
const game = code => js(`E(${JSON.stringify(code)})`);
// Wait, inside the page, until a game expression is true. Returns whether it became true.
//
// Prefer this to sleep(): a fixed wait that is right on a fast computer is too
// short on a busy one. To act at the very moment something happens, put the
// action in the condition, "portal && (portal.x = 100, true)": by the time a
// separate call arrives, the game may have moved on.
const waitFor = (condition, ms = 20000) => js(`(async () => {
  const f = () => E(${JSON.stringify(condition)}), start = Date.now();
  while (Date.now() - start < ${ms}) { if (f()) return true; await new Promise(r => setTimeout(r, 20)); }
  return !!f();
})()`);
// Move the game's clock forward, to get past the short "ignore taps" locks.
const skipClock = ms => js(`window.__pnOff += ${ms}`);
const setHidden = hidden => js(`window.__setHidden(${hidden})`);
const saved = key => js(`JSON.parse(localStorage.getItem(${JSON.stringify(key)}) || 'null')`);
const savedText = key => js(`localStorage.getItem(${JSON.stringify(key)})`);
const stateName = () => game('Object.keys(STATE).find(k => STATE[k] === state)');

const navigate = async url => {
  const loaded = nextEvent('Page.loadEventFired');
  await send('Page.navigate', { url });
  await loaded;
};

// Open the game on a screen of w x h with the given save data.
const load = async ({ seed = {}, query = '', w = 412, h = 915, mobile = true, page = 'game.html' } = {}) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
  // The save has to exist before the game's script runs, and the game's own page
  // has to be the one writing it. Written from any other page, even an earlier
  // one in this tab, Chrome can report it late as "another tab changed the
  // save", and the game's two-tab guard then reloads or stops saving.
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.pathname === '/${page}') {
    localStorage.clear();
    for (const [key, value] of Object.entries(${JSON.stringify(seed)})) localStorage.setItem(key, value);
  }` });
  await navigate(base + '/blank.html'); // so the previous game closes first
  await navigate(`${base}/${page}${query}`);
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier }); // a reload must keep the save
  await sleep(200);
  await skipClock(3000);
};

const box = selector => js(`(() => { const b = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; })()`);
const touch = (type, points) => send('Input.dispatchTouchEvent', { type, touchPoints: points });
// A real finger tap in the middle of an element.
const tap = async selector => {
  const b = await box(selector);
  await touch('touchStart', [{ x: b.x + b.w / 2, y: b.y + b.h / 2 }]);
  await sleep(40);
  await touch('touchEnd', []);
  await sleep(60);
};

// From READY to live play. Nobody is steering, so the floor is made harmless
// (phoenixFloorGraceMs) from the first frame; a test about the floor sets it
// back to 0.
const PLAY_BEGINS = 'state === STATE.PLAY && (phoenixFloorGraceMs = 1e9, true)';
const skipCountdown = async () => {
  await js(`window.__pnOff += 300; E('beginCountdown()'); 1`);
  return waitFor(PLAY_BEGINS);
};
// Start a run and get to live play.
const startPlaying = async () => {
  await game('startGame()');
  return skipCountdown();
};

// After a crash: the "watch an ad to continue" offer is up and takes taps.
const offerReady = async () => {
  const up = await waitFor(`continueScreen.classList.contains('active') && performance.now() >= continueReadyAt`);
  await sleep(250); // let it finish sliding in before anything taps it
  return up;
};
// After a run: the results screen is up and, unless `submitted` is false, the
// leaderboard has answered.
const resultsReady = async ({ submitted = true } = {}) => {
  const up = await waitFor(`state === STATE.DEAD && gameOverScreen.classList.contains('active')` + (submitted ? ` && ${ANSWERED}` : ''));
  await sleep(400);
  return up;
};
const ANSWERED = `!(lbResultRankEl.style.display === '' && lbResultRankEl.textContent.includes('Submitting'))`;
// Type a name on the results screen, submit it, and wait for the answer.
const submitName = async name => {
  await js(`document.getElementById('lbNameInput').value = ${JSON.stringify(name)}`);
  await tap('#lbSubmitBtn');
  return waitFor(ANSWERED);
};

// Pictures are for people to look at; no check depends on one. Off by default
// because taking one can stall the page for seconds on a slow machine.
const screenshot = async name => {
  if (!process.env.RR_SCREENSHOTS) return;
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  fs.writeFileSync(path.join(SCREENSHOT_DIR, name + '.png'), Buffer.from(r.data, 'base64'));
};

// The leaderboards of this suite's private server, by storage key ("expert",
// "casual-expert", "realms-expert").
const boards = {
  raw: () => leaderboard.mem,
  get: key => JSON.parse(leaderboard.mem[key] || '[]'),
  set: (key, entries) => { leaderboard.mem[key] = JSON.stringify(entries); },
  clear: () => { for (const key in leaderboard.mem) delete leaderboard.mem[key]; },
  request: (query, options) => leaderboard.default(new Request('http://local/' + query, options)),
};

// Today, the way the game writes it in its daily ad ledger.
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

// ------------------------------------------------------------------- reporting

let passed = 0;
const failures = [];
const check = (condition, name, detail) => {
  if (process.env.RR_LIST_CHECKS) console.log((condition ? 'ok   ' : 'FAIL ') + name);
  if (condition) { passed++; return; }
  const text = name + (detail === undefined ? '' : '  ' + JSON.stringify(detail));
  failures.push(text);
  console.log('FAIL ' + text);
};

async function run(suite) {
  if (typeof WebSocket === 'undefined') throw new Error('Node 22 or newer is needed (this is ' + process.version + ').');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rocket-rush-test-'));
  let chrome, timer;
  // Stopped half way (Ctrl+C, or run-all.js went away): don't leave an
  // invisible browser running.
  const abandon = () => { if (chrome) chrome.kill(); process.exit(1); };
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, abandon);
  if (process.send) process.on('disconnect', abandon);
  try {
    pages['/game.html'] = instrumentGame(readRepoFile('index.html'));
    leaderboard = await import('data:text/javascript,' + encodeURIComponent(instrumentLeaderboard(readRepoFile('netlify/functions/leaderboard.js'))));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    base = 'http://127.0.0.1:' + server.address().port;
    const started = await startChrome(profile);
    chrome = started.chrome;
    ws = new WebSocket(started.url);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('could not connect to Chrome')); });
    ws.onmessage = onMessage;
    for (const domain of ['Page', 'Runtime', 'Network']) await send(domain + '.enable');
    await Promise.race([
      suite(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('suite timed out')), SUITE_TIMEOUT_MS); }),
    ]);
    check(pageErrors.length === 0, 'no errors in the page', pageErrors.slice(0, 3));
    check(outsideRequests.length === 0, 'no requests to the outside world', outsideRequests.slice(0, 3));
  } catch (error) {
    // Checks after this point never ran, so this always counts as a failure.
    check(false, 'suite crashed: ' + error.message);
    if (pageErrors.length) console.log('page errors:', pageErrors.slice(0, 3));
  }
  clearTimeout(timer);
  if (chrome && chrome.exitCode === null) {
    const gone = new Promise(resolve => chrome.once('exit', resolve));
    if (ws && ws.readyState === 1) send('Browser.close').catch(() => {});
    await Promise.race([gone, sleep(3000)]);
    if (chrome.exitCode === null) { chrome.kill(); await Promise.race([gone, sleep(2000)]); }
  }
  server.close();
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* temp folder; not worth failing over */ }
  console.log(`${passed} passed, ${failures.length} failed`);
  if (process.send) {
    process.off('disconnect', abandon);
    await new Promise(resolve => process.send({ passed, failures }, resolve));
  }
  process.exit(failures.length ? 1 : 0);
}

module.exports = {
  run, check, js, game, waitFor, skipClock, setHidden, saved, savedText, stateName,
  load, addPage, box, touch, tap, skipCountdown, startPlaying, offerReady, resultsReady, submitName,
  PLAY_BEGINS, screenshot, sleep, send,
  boards, today,
};
