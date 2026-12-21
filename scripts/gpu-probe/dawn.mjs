// Run a WebGPU sample under Dawn in Node, with Dawn installed as navigator.gpu
// so the sample's code is the same code a page shows.
//
//   node scripts/gpu-probe/dawn.mjs SAMPLE.mjs [dawn-option ...]
//
// SAMPLE.mjs is an ES module whose top-level code uses navigator.gpu and logs
// its result. Options are passed to Dawn's create(), e.g. backend=vulkan or
// adapter=<name>; with none, Dawn picks its default adapter (on this machine,
// Mesa's lavapipe software Vulkan driver).
//
// Exit status: 0 if the sample ran to completion with no uncaptured WebGPU
// error, 1 otherwise.
import { create, globals } from 'webgpu';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const [sample, ...options] = process.argv.slice(2);
if (!sample) {
  console.error('usage: node dawn.mjs SAMPLE.mjs [dawn-option ...]');
  process.exit(2);
}

Object.assign(globalThis, globals);
const gpu = create(options);
// Node 21+ defines globalThis.navigator; add gpu to it rather than replacing it.
Object.defineProperty(globalThis.navigator, 'gpu', { value: gpu, configurable: true });

let failed = false;
const realRequestDevice = globals.GPUAdapter.prototype.requestDevice;
globals.GPUAdapter.prototype.requestDevice = async function (...args) {
  const device = await realRequestDevice.apply(this, args);
  device.addEventListener('uncapturederror', (event) => {
    failed = true;
    console.error('uncaptured WebGPU error:', event.error.message);
  });
  return device;
};

try {
  await import(pathToFileURL(path.resolve(sample)).href);
} catch (e) {
  failed = true;
  console.error('sample threw:', e);
}

// Give queued uncaptured-error events a moment to arrive, then drop the
// reference to Dawn so Node can exit (see the webgpu package README).
await new Promise((r) => setTimeout(r, 200));
delete globalThis.navigator.gpu;
process.exit(failed ? 1 : 0);
