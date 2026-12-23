// Copies the files the game needs into dist/, which is all Netlify publishes
// (see netlify.toml). Before this, Netlify published the whole repo, so the
// notes, the leaderboard source and the store pictures were public too.
//
// Added a file to the game? List it here. If you forget, this stops with an
// error, and so does `npm test`, rather than publishing a game with a file
// missing. That matters most for sw.js: one missing entry in its ASSETS list
// makes the whole install fail, and the game stops working offline.
//
// The check reads file names out of the text, so it can't see ones put together
// in code ('sounds/' + name + '.mp3'), srcset lists or names with spaces.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'dist');

const FILES = [
  'index.html',
  'sw.js',
  'manifest.json',
  'privacy.html', // Play Store listing links here
  'icon-192.png',
  'icon-512.png',
  'icon-512-maskable.png',
  '.well-known/assetlinks.json', // without it the Play app shows a browser bar
];

// Any quoted or url() local file name in the published text files, such as
// 'icon-192.png' or "./privacy.html". Full web addresses don't match. Comments
// do: put a file that isn't published in a comment without quotes or brackets.
const LOCAL_FILE = /["'`(]((?:\.?\/)?[\w@-][\w@./-]*\.(?:html|js|css|json|webmanifest|png|jpe?g|webp|avif|gif|svg|ico|mp3|ogg|wav|m4a|aac|opus|flac|mp4|webm|woff2?|ttf|mjs|wasm|txt|xml|pdf))(?:[?#][^"'`)]*)?["'`)]/gi;

function findProblems() {
  const problems = FILES.filter(f => !fs.existsSync(path.join(ROOT, f))).map(f => `${f} is listed in netlify/build-site.js but doesn't exist`);
  for (const from of FILES.filter(f => /\.(html|js|json)$/.test(f) && fs.existsSync(path.join(ROOT, f)))) {
    const text = fs.readFileSync(path.join(ROOT, from), 'utf8');
    const used = new Set([...text.matchAll(LOCAL_FILE)].map(m => path.posix.normalize(m[1]).replace(/^\//, '')));
    for (const file of used) if (!FILES.includes(file)) problems.push(`${from} names ${file}, which isn't published. If the game loads it, add it to the list in netlify/build-site.js. If it's only mentioned in a comment, remove the quotes or brackets around it.`);
  }
  return problems;
}

module.exports = { FILES, findProblems };

if (require.main === module) {
  const problems = findProblems();
  if (problems.length) {
    console.error('Nothing published:\n  ' + problems.join('\n  '));
    process.exit(1);
  }
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const f of FILES) {
    fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
  }
  console.log(`dist/ has the ${FILES.length} files the site needs`);
}
