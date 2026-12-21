// Backs content/wiki/gpu/compute/machine-learning.md: choose Transformers.js's device // probe
// before calling pipeline(), which throws for "webgpu" when navigator.gpu is missing. // probe
//   node scripts/gpu-probe/samples/compute-machine-learning-device.mjs        (no WebGPU: wasm) // probe
//   node scripts/gpu-probe/dawn.mjs scripts/gpu-probe/samples/compute-machine-learning-device.mjs // probe
//   node scripts/gpu-probe/chrome.mjs scripts/gpu-probe/samples/compute-machine-learning-device.html // probe
const device = (await navigator.gpu?.requestAdapter()) ? "webgpu" : "wasm";
console.log(`device: ${device}`); // probe
console.log('DONE'); // probe
