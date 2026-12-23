// Turns the shipped files into testable copies, in memory. Nothing in the repo
// is modified and nothing is written to disk.
//
// Every edit below looks for an exact piece of the shipped source and throws
// if it isn't there exactly once. A silent miss would be worse than a crash:
// the suites would run against a game that isn't wired up the way they assume.

function replaceOnce(source, find, replacement, what) {
  const count = source.split(find).length - 1;
  if (count !== 1) {
    throw new Error(`instrument.js: expected to find ${what} exactly once, found it ${count} times. ` +
      'If the game changed there on purpose, update .tests/lib/instrument.js to match.');
  }
  return source.replace(find, () => replacement);
}

// Runs before the game's own script. Gives the tests:
//   __pnOff    ms added to performance.now(), to skip past input locks
//   __live     false stops the game loop, so a test can step update() itself
//   __setHidden(true/false)  pretends the app was backgrounded / brought back
const PRELUDE = `<script>(function () {
  const realNow = performance.now.bind(performance);
  window.__pnOff = 0;
  performance.now = () => realNow() + window.__pnOff;
  const realRaf = window.requestAnimationFrame.bind(window);
  window.__live = true;
  window.requestAnimationFrame = cb => window.__live ? realRaf(cb) : 0;
  window.__hidden = false;
  Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get() { return window.__hidden; } });
  window.__setHidden = h => { window.__hidden = h; document.dispatchEvent(new Event('visibilitychange')); };
})();</script>`;

// index.html -> the same game, plus the prelude and a window.E(code) hook that
// evaluates code inside the game's closure, where its variables live.
function instrumentGame(html) {
  let s = html.replace(/\r\n/g, '\n'); // Windows checkouts have CRLF
  s = replaceOnce(s, '<script>', PRELUDE + '<script>', "the game's <script> tag");
  // A service worker would keep serving the first build it saw.
  s = replaceOnce(s, "navigator.serviceWorker.register('sw.js')", 'Promise.resolve()', 'the service worker registration');
  s = replaceOnce(s, '\n})();\n</script>', '\n window.E = code => eval(code);\n})();\n</script>', "the end of the game's script");
  return s;
}

// The real leaderboard function, with Netlify's storage swapped for a plain
// object, exported as `mem` so tests can read and preload the boards.
function instrumentLeaderboard(source) {
  return replaceOnce(source.replace(/\r\n/g, '\n'), "import { getStore } from '@netlify/blobs';",
    `export const mem = {};
const getStore = () => ({
  get: async key => mem[key] ? JSON.parse(mem[key]) : null,
  setJSON: async (key, value) => { mem[key] = JSON.stringify(value); },
});`, 'the @netlify/blobs import');
}

module.exports = { instrumentGame, instrumentLeaderboard };
