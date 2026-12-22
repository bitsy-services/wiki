// Open an HTML sample in headless Chrome for Testing with WebGPU and WebGL
// enabled on a software adapter, and report what the page logged.
//
//   node scripts/gpu-probe/chrome.mjs PAGE.html [--screenshot OUT.png]
//        [--pixel X,Y]... [--dpr N] [--timeout MS] [--plain]
//        [--flag=--some-chrome-switch]...
//
// The page's directory is served over http://localhost, a secure context, so
// module scripts and navigator.gpu work as they do on a real site. The run
// ends when the page logs a line starting with "DONE", or at the timeout.
// --pixel reads back the RGBA value at canvas pixel X,Y of the first <canvas>
// by drawing it into a 2D canvas, after the page has logged DONE.
// --plain launches Chrome without the switches below that put WebGPU and
// WebGL on SwiftShader, passing only the --flag= switches. Headless Chrome
// adds --disable-gpu to its own command line unless it is given --enable-gpu,
// so --plain --flag=--enable-gpu is the nearest this gets to a browser with
// default settings; chrome-gpu-info.mjs shows the command line Chrome used.
//
// Exit status: 0 if the page logged DONE with no page error, no console
// error and no uncaptured WebGPU error; 1 otherwise.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer';

const args = process.argv.slice(2);
const page_path = args.find((a) => !a.startsWith('--') && !/^\d/.test(a));
if (!page_path) {
  console.error('usage: node chrome.mjs PAGE.html [--screenshot OUT.png] [--pixel X,Y] [--timeout MS] [--flag=...]');
  process.exit(2);
}
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const pixels = args.flatMap((a, i) => (a === '--pixel' ? [args[i + 1]] : []));
const timeout = Number(opt('--timeout') ?? 30000);
// Puppeteer's default viewport fixes devicePixelRatio at 1, whatever the
// command line says; --dpr sets it through the viewport instead.
const dpr = Number(opt('--dpr') ?? 1);
const extraFlags = args.filter((a) => a.startsWith('--flag=')).map((a) => a.slice('--flag='.length));
const plain = args.includes('--plain');

const root = path.dirname(path.resolve(page_path));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wgsl': 'text/plain', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  // Chrome asks for a favicon on its own; a 404 would count as a console error.
  if (pathname === '/favicon.ico') {
    res.writeHead(204).end();
    return;
  }
  const file = path.join(root, pathname);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://localhost:${server.address().port}/${path.basename(page_path)}`;

const browser = await puppeteer.launch({
  headless: true,
  // WebGPU runs on SwiftShader's Vulkan device. --use-vulkan=swiftshader puts
  // the compositor on that device too; without it a WebGPU canvas renders
  // without error but never appears on screen or in drawImage. WebGL runs
  // through ANGLE on SwiftShader.
  args: plain
    ? extraFlags
    : [
        '--enable-unsafe-webgpu',
        '--enable-features=Vulkan',
        '--use-vulkan=swiftshader',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        ...extraFlags,
      ],
});

let failed = false;
let done;
const finished = new Promise((r) => (done = r));
const page = await browser.newPage();
await page.setViewport({ width: 800, height: 600, deviceScaleFactor: dpr });
page.on('console', (m) => {
  const text = m.text();
  console.log(`[console.${m.type()}] ${text}`);
  if (m.type() === 'error') failed = true;
  if (text.startsWith('DONE')) done(true);
});
page.on('pageerror', (e) => {
  failed = true;
  console.log(`[pageerror] ${e.message}`);
});
// Report uncaptured WebGPU errors from any device the page creates.
await page.evaluateOnNewDocument(() => {
  if (!('gpu' in navigator)) return;
  const real = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (...a) {
    const device = await real.apply(this, a);
    device.addEventListener('uncapturederror', (e) => console.error('uncaptured WebGPU error: ' + e.error.message));
    return device;
  };
});

await page.goto(url);
const ok = await Promise.race([finished, new Promise((r) => setTimeout(() => r(false), timeout))]);
if (!ok) {
  failed = true;
  console.log(`[runner] no DONE line within ${timeout} ms`);
}

// Pixels are read from a screenshot, which is what a user sees: a WebGL
// canvas's drawing buffer is cleared once it has been presented, so reading
// the canvas itself would report transparent black. X,Y are in CSS pixels
// from the first canvas's top-left corner; the screenshot is in device
// pixels, so they are scaled by devicePixelRatio.
if (pixels.length) {
  const png = await page.screenshot({ encoding: 'base64' });
  for (const p of pixels) {
    const [x, y] = p.split(',').map(Number);
    const rgba = await page.evaluate(async (png, x, y) => {
      const r = document.querySelector('canvas').getBoundingClientRect();
      const s = window.devicePixelRatio;
      const blob = await (await fetch('data:image/png;base64,' + png)).blob();
      const img = await createImageBitmap(blob);
      const c = new OffscreenCanvas(img.width, img.height);
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return Array.from(ctx.getImageData(Math.round((r.left + x) * s), Math.round((r.top + y) * s), 1, 1).data);
    }, png, x, y);
    console.log(`[pixel ${x},${y}] rgba(${rgba.join(', ')})`);
  }
}

const shot = opt('--screenshot');
if (shot) await page.screenshot({ path: shot });

await browser.close();
server.close();
process.exit(failed ? 1 : 0);
