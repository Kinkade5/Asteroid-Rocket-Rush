// Checks that need no browser: the game's script and the service worker have
// no syntax errors, the three version strings agree (see the release checklist
// in CLAUDE.md), and every file the game uses will be published.
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const { findProblems } = require('../netlify/build-site');
const ROOT = path.join(__dirname, '..');

function checkSource() {
  const read = name => fs.readFileSync(path.join(ROOT, name), 'utf8');
  const failures = [];
  let passed = 0;
  const check = (ok, message) => { if (ok) passed++; else failures.push(message); };
  const syntax = (name, code) => {
    const r = spawnSync(process.execPath, ['--check', '-'], { input: code, encoding: 'utf8' });
    check(r.status === 0, `${name} has a syntax error:\n${(r.stderr || '').split('\n').slice(0, 5).join('\n').replaceAll('[stdin]', name)}`);
  };

  const html = read('index.html'), sw = read('sw.js');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  check(scripts.length > 0, 'index.html has no <script> block');
  for (const m of scripts) {
    // Pad with blank lines so a reported line number is the one in index.html.
    const linesBefore = html.slice(0, m.index).split('\n').length - 1;
    syntax('index.html', '\n'.repeat(linesBefore) + m[1]);
  }
  syntax('sw.js', sw);

  const versions = {
    'versionBadge in index.html': html.match(/id="versionBadge">v([\d.]+)</)?.[1],
    'GAME_VERSION in index.html': html.match(/const GAME_VERSION = 'v([\d.]+)'/)?.[1],
    'CACHE_NAME in sw.js': sw.match(/const CACHE_NAME = 'rocket-rush-v([\d.]+)'/)?.[1],
  };
  const listed = Object.entries(versions).map(([where, v]) => `  ${where}: ${v || 'not found'}`).join('\n');
  const values = Object.values(versions);
  check(values.every(Boolean) && new Set(values).size === 1, 'the three version strings do not agree:\n' + listed);

  const unpublished = findProblems();
  check(!unpublished.length, unpublished.join('\n'));
  return { passed, failures, version: values[1] };
}

module.exports = { checkSource };

if (require.main === module) {
  const r = checkSource();
  for (const f of r.failures) console.log('FAIL ' + f);
  console.log(`${r.passed} passed, ${r.failures.length} failed${r.failures.length ? '' : ' (v' + r.version + ')'}`);
  process.exit(r.failures.length ? 1 : 0);
}
