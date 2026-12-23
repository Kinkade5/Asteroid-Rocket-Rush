// Runs every test. See .tests/README.md.
//
//   npm test                          everything
//   npm test -- realms                only suites with "realms" in the name
//   npm test -- --screenshots         also save pictures to .tests/screenshots/
//   npm test -- --jobs 1              one browser at a time (default 2)
const { fork } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { checkSource } = require('./check-source');

// Longest first, so the last one to finish isn't a long one running alone.
const SUITES = [
  'ground-on-every-screen', 'menus-on-short-screens', 'layout-and-pause', 'realms-regressions',
  'bot-flights', 'continue-and-casual-board', 'coin-doubler', 'realms-mode',
];

const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args.splice(i, 2)[1]; };
// Two browsers at once is the most that is reliable. The suites wait on real
// time (countdowns, transitions), and with four they start missing it.
const jobs = Math.max(1, Number(option('--jobs', os.cpus().length >= 4 ? 2 : 1)) || 1);
const screenshots = flag('--screenshots');
const wanted = args.filter(a => !a.startsWith('--'));

const onDisk = fs.readdirSync(path.join(__dirname, 'suites')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3));
const all = [...SUITES, ...onDisk.filter(s => !SUITES.includes(s))]; // a new file is picked up without listing it
const suites = all.filter(s => !wanted.length || wanted.some(w => s.includes(w)));
if (!suites.length) {
  console.log('No suite matches. There are: ' + all.join(', '));
  process.exit(1);
}

const seconds = since => Math.round((Date.now() - since) / 1000) + 's';
const indent = text => text.split('\n').map(line => '    ' + line).join('\n');

function runFile(file) {
  return new Promise(resolve => {
    const started = Date.now();
    const child = fork(path.join(__dirname, file), [], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, ...(screenshots ? { RR_SCREENSHOTS: '1' } : {}) } });
    let output = '', result = null;
    child.stdout.on('data', d => { output += d; });
    child.stderr.on('data', d => { output += d; });
    child.on('message', m => { result = m; });
    child.on('close', code => resolve({ code, output: output.trim(), time: seconds(started), ...(result || { passed: 0, failures: ['the suite stopped without reporting a result'] }) }));
  });
}

async function main() {
  const started = Date.now();
  let passed = 0;
  const table = [], failed = [], retried = [];

  const source = checkSource();
  passed += source.passed;
  if (source.failures.length) {
    // With a syntax error no suite could load the game, so stop here.
    for (const f of source.failures) console.log('FAIL ' + f);
    return finish({ passed, table: [['source checks', 'FAILED', source.failures.join('; ')]], failed: ['source checks'], retried, comparison: '', started });
  }
  console.log(`ok    source checks: syntax is valid, all three version strings say v${source.version}`);
  table.push(['source checks', 'passed', `${source.passed} checks`]);

  console.log(`      running ${suites.length} suites, ${jobs} at a time...`);
  const queue = [...suites], again = [];
  let comparison = '';
  const report = (suite, r, secondTry) => {
    const ok = !r.failures.length;
    if (ok) {
      passed += r.passed;
      console.log(`ok    ${suite}: ${r.passed} checks, ${r.time}${secondTry ? ' (on the second try)' : ''}`);
      table.push([suite, secondTry ? 'passed on the second try' : 'passed', `${r.passed} checks, ${r.time}`]);
      if (secondTry) retried.push(suite);
    } else {
      console.log(`${secondTry ? 'FAIL ' : 'retry'} ${suite}: ${r.failures.length} of ${r.passed + r.failures.length} checks failed, ${r.time}\n${indent(r.output)}`);
      if (!secondTry) return again.push(suite);
      passed += r.passed;
      failed.push(suite);
      table.push([suite, 'FAILED', r.failures.slice(0, 5).join('; ')]);
    }
  };
  await Promise.all(Array.from({ length: jobs }, async () => {
    while (queue.length) { const suite = queue.shift(); report(suite, await runFile(`suites/${suite}.js`), false); }
    if (!wanted.length && !comparison) {
      comparison = 'Classic: not compared';
      const r = await runFile('compare-classic.js');
      comparison = r.output.split('\n').filter(line => !/^\d+ passed/.test(line)).join('\n') || comparison;
      console.log('info  ' + comparison);
    }
  }));

  // A busy computer can make a suite miss a moment it was waiting for. So a
  // failed suite gets one more go with nothing else running. A real bug fails
  // both times; a pass on the second try is still reported, never hidden.
  for (const suite of again) report(suite, await runFile(`suites/${suite}.js`), true);

  finish({ passed, table, failed, retried, comparison, started });
}

function finish({ passed, table, failed, retried, comparison, started }) {
  const verdict = failed.length ? `FAILED: ${failed.join(', ')}` : `All ${passed} checks passed`;
  console.log(`\n${verdict} (${seconds(started)})`);
  if (retried.length) console.log(`Passed only on the second try: ${retried.join(', ')}. Usually a busy computer; if it keeps happening, look into it.`);

  if (process.env.GITHUB_ACTIONS) { // notes on the pull request, and a summary page
    const escape = s => s.replaceAll('%', '%25').replaceAll('\r', '').replaceAll('\n', '%0A');
    for (const [name, status, detail] of table) if (status === 'FAILED') console.log(`::error title=${name}::${escape(detail)}`);
    if (retried.length) console.log(`::warning title=Passed on the second try::${retried.join(', ')}`);
    if (comparison.includes('DIFFERENTLY')) console.log(`::notice title=Classic plays differently::${escape(comparison)}`);
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const cell = s => String(s).replaceAll('|', '\\|').replaceAll('\n', ' ');
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${verdict}\n\n| Suite | Result | |\n|---|---|---|\n` +
      table.map(row => `| ${row.map(cell).join(' | ')} |`).join('\n') + (comparison ? `\n\n\`\`\`\n${comparison}\n\`\`\`\n` : '\n'));
  }
  process.exit(failed.length ? 1 : 0);
}

main();
