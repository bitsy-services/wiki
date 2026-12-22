# gpu-probe

Runs the code samples behind the pages in `content/wiki/gpu/`, so that every
program a page shows has run before it ships. Not part of the gate:
`scripts/check.sh` never calls it.

## Install

```bash
cd scripts/gpu-probe
npm ci
npx puppeteer browsers install chrome
```

`npm ci` installs the exact versions in `package-lock.json`: `webgpu`
(Google's Dawn WebGPU implementation built for Node), `puppeteer`, and
`yauzl`, which Puppeteer needs to unpack Chrome on a machine without `unzip`.
The second command downloads the Chrome for Testing build that this Puppeteer
version pins into `~/.cache/puppeteer`.

The machine needs a Vulkan driver for Dawn. Mesa's software driver, lavapipe
(`mesa-vulkan-drivers` on Debian and Ubuntu), is enough; Chrome brings its
own software renderer, SwiftShader. Under WSL with Ubuntu's packages,
lavapipe is the only Vulkan driver there is: see
`content/wiki/microsoft/wsl/gpu.md`.

## Run

```bash
node scripts/gpu-probe/dawn.mjs SAMPLE.mjs
node scripts/gpu-probe/chrome.mjs PAGE.html [--pixel X,Y]... [--dpr N] [--screenshot OUT.png] [--plain] [--flag=SWITCH]...
node scripts/gpu-probe/chrome-gpu-info.mjs [SWITCH]...
```

- `dawn.mjs` runs an ES module under Node with Dawn installed as
  `navigator.gpu`, so a sample uses the API exactly as a page shows it. It
  fails if the module throws or a device reports an uncaptured WebGPU error.
- `chrome.mjs` serves the HTML file's folder on `http://localhost` (a secure
  context, which WebGPU requires) to headless Chrome with WebGPU and WebGL 2
  on SwiftShader. The page must `console.log` a line starting with `DONE` when
  it has finished. The run fails on a page error, a console error, an
  uncaptured WebGPU error or a missing `DONE`. `--pixel X,Y` prints the colour
  at that point of the first canvas, read from a screenshot, in CSS pixels
  from the canvas's top-left corner. `--dpr N` sets `devicePixelRatio`
  (default 1) through Puppeteer's viewport, which overrides Chrome's own
  `--force-device-scale-factor`. `--flag=SWITCH` adds a Chrome command-line
  switch. `--plain` drops the switches that put WebGPU and WebGL on
  SwiftShader, keeping only the `--flag=` ones. That is still not a browser
  with default settings: headless Chrome adds `--disable-gpu` to its own
  command line unless it is given `--enable-gpu`, so
  `--plain --flag=--enable-gpu` is the nearest the harness gets to one.
- `chrome-gpu-info.mjs` prints the text of `chrome://gpu`, Chrome's report on
  its own graphics, from the same headless Chrome launched with only the
  switches given: the command line Chrome ended up with, the status of each
  feature, the problems that turned features off, and, under "Dawn Info",
  every adapter WebGPU could use and whether Chrome allows it.

All three exit 0 on success and 1 on failure.

## Samples

`samples/` holds one or more files per page, named after the page's path
under `content/wiki/gpu/` with slashes as dashes:
`webgpu-first-triangle.html` backs `webgpu/first-triangle.md`. A page outside
that section is named by its path under `content/wiki/`:
`microsoft-wsl-gpu.html` and `.mjs` back `microsoft/wsl/gpu.md`, and are run
with `chrome.mjs --plain --flag=--enable-gpu`, with and without further
`--flag=` switches, and with `dawn.mjs`. A page's code
blocks are copied from its samples; lines that end in `// probe` exist only
for the harness and are left off the page. A sample whose every line ends in
`// probe` is evidence only: it backs a claim on its page rather than code
shown there, as `execution-model-probe.mjs` and
`rendering-pipeline-conventions.html` do. The `smoke-*` samples test the
harness itself.

## What a run shows

The adapters are software renderers, so a run shows that code is valid and
gives the right answer: it says nothing about speed. Chrome's SwiftShader
adapter is a fallback adapter (`isFallbackAdapter` is true), and its feature
list is Chrome's, not a hardware GPU's.

Chrome's WebGPU is Dawn too, so the two runners are one implementation on two
software drivers, not two implementations: agreement between them says
nothing about Firefox or Safari. They do disagree where the specification
leaves a choice, such as out-of-bounds writes, which lavapipe dropped and
SwiftShader redirected. And because `chrome.mjs` passes
`--enable-unsafe-webgpu`, Chrome does not quantize timestamp queries in the
harness: no timing from it shows what a page sees.

Two things learned building the harness:

- Chrome needs `--use-vulkan=swiftshader` as well as `--enable-unsafe-webgpu`.
  Without it a WebGPU canvas renders without any error but never reaches the
  screen, a screenshot or `drawImage`.
- A canvas's contents can be read with `drawImage` only in the task that
  rendered them. Once the frame is presented, both a WebGL canvas (with the
  default `preserveDrawingBuffer: false`) and a WebGPU canvas read back as
  transparent black, which is why `--pixel` reads a screenshot instead.
