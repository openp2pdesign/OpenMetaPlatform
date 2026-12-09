// Compares two folders of screenshots pixel by pixel (the same file names).
// Usage: tests/run pixel-diff.js <before dir> <after dir> [<diff dir>] [--tolerance N]
// Prints one line per image: its size before and after, the differing pixels
// and their share, and the box around them; writes <name>.json (all results)
// and the diff images (the before image faded, the differing pixels in red)
// to <diff dir> (default: <after dir>/diff). An image in only one folder is
// listed as such. Exit code 0 (it reports, it does not judge).
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const { comparePngs } = require('omp/pixels.js');

(async () => {
  const args = process.argv.slice(2);
  const t = args.indexOf('--tolerance');
  const tolerance = t >= 0 ? Number(args.splice(t, 2)[1]) : 0;
  const [before, after, diffDir = path.join(args[1] || '.', 'diff')] = args;
  if (!before || !after) { console.error('Usage: pixel-diff.js <before dir> <after dir> [<diff dir>] [--tolerance N]'); process.exit(2); }
  fs.mkdirSync(diffDir, { recursive: true });
  const pngs = d => fs.readdirSync(d).filter(f => f.endsWith('.png'));
  const names = [...new Set([...pngs(before), ...pngs(after)])].sort();
  const b = await chromium.launch({ channel: 'chrome' });
  const results = {};
  for (const name of names) {
    const A = path.join(before, name), B = path.join(after, name);
    if (!fs.existsSync(A) || !fs.existsSync(B)) {
      results[name] = { only: fs.existsSync(A) ? 'before' : 'after' };
      console.log(name.padEnd(44), 'only in', results[name].only);
      continue;
    }
    const r = await comparePngs(b, A, B, path.join(diffDir, name), tolerance);
    results[name] = r;
    console.log(name.padEnd(44), r.sizeA.join('x').padEnd(10), r.sizeB.join('x').padEnd(10),
      String(r.differing).padStart(8), (100 * r.ratio).toFixed(3).padStart(8) + '%', r.box ? JSON.stringify(r.box) : '');
  }
  fs.writeFileSync(path.join(diffDir, 'pixel-diff.json'), JSON.stringify(results, null, 1));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
