// Pixel comparison of two PNG files, in the browser (a canvas: no image
// library needed).
//   const { comparePngs } = require('omp/pixels.js');
//   await comparePngs(browser, 'a.png', 'b.png', 'diff.png')
//   -> { sizeA: [w, h], sizeB: [w, h], compared: pixels, differing: pixels, ratio, box: { x, y, w, h } | null }
// A pixel differs when one of its channels differs by more than `tolerance`
// (default 0). The diff image (optional) shows the first image faded, with
// the differing pixels in red; where the sizes differ, the extra area is
// counted as differing.
const fs = require('fs');

async function comparePngs(browser, fileA, fileB, diffFile, tolerance = 0) {
  const page = await browser.newPage();
  try {
    const data = f => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
    const result = await page.evaluate(async ([a, b, tolerance, wantDiff]) => {
      const load = src => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = src; });
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      const w = Math.max(ia.width, ib.width), h = Math.max(ia.height, ib.height);
      const pixels = img => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, h).data; };
      const pa = pixels(ia), pb = pixels(ib);
      const out = document.createElement('canvas'); out.width = w; out.height = h;
      const ox = out.getContext('2d'); const od = ox.createImageData(w, h);
      let differing = 0, minX = w, minY = h, maxX = -1, maxY = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const inside = x < ia.width && y < ia.height && x < ib.width && y < ib.height;
        const diff = !inside || Math.abs(pa[i] - pb[i]) > tolerance || Math.abs(pa[i + 1] - pb[i + 1]) > tolerance ||
          Math.abs(pa[i + 2] - pb[i + 2]) > tolerance || Math.abs(pa[i + 3] - pb[i + 3]) > tolerance;
        if (diff) {
          differing++; minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
          od.data[i] = 255; od.data[i + 1] = 0; od.data[i + 2] = 0; od.data[i + 3] = 255;
        } else {
          const g = 255 - Math.round((255 - (pa[i] + pa[i + 1] + pa[i + 2]) / 3) * 0.25);
          od.data[i] = od.data[i + 1] = od.data[i + 2] = g; od.data[i + 3] = 255;
        }
      }
      ox.putImageData(od, 0, 0);
      return {
        sizeA: [ia.width, ia.height], sizeB: [ib.width, ib.height], compared: w * h, differing,
        ratio: differing / (w * h), box: maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 },
        diff: wantDiff && differing ? out.toDataURL('image/png') : null
      };
    }, [data(fileA), data(fileB), tolerance, !!diffFile]);
    if (diffFile && result.diff) fs.writeFileSync(diffFile, Buffer.from(result.diff.split(',')[1], 'base64'));
    delete result.diff;
    return result;
  } finally {
    await page.close();
  }
}

module.exports = { comparePngs };
