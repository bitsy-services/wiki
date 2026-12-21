// Backs content/wiki/gpu/compute/machine-learning.md: ask for the adapter's // probe
// largest buffers and the optional features ML kernels use, then run one // probe
// decode step of a linear layer whose weights are 4-bit integers. // probe
//   node scripts/gpu-probe/dawn.mjs scripts/gpu-probe/samples/compute-machine-learning.mjs // probe
//   node scripts/gpu-probe/chrome.mjs scripts/gpu-probe/samples/compute-machine-learning.html // probe
const adapter = await navigator.gpu?.requestAdapter();
if (!adapter) throw new Error('No WebGPU adapter: load the WebAssembly build instead');

const optional = ['shader-f16', 'subgroups'];
const device = await adapter.requestDevice({
  requiredFeatures: optional.filter((name) => adapter.features.has(name)),
  requiredLimits: {
    maxBufferSize: adapter.limits.maxBufferSize,
    maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
  },
});
console.log(`features: ${optional.filter((name) => device.features.has(name)).join(' ') || '(none)'}`); // probe
console.log(`default maxBufferSize 268435456, device ${device.limits.maxBufferSize}`); // probe
console.log(`default maxStorageBufferBindingSize 134217728, device ${device.limits.maxStorageBufferBindingSize}`); // probe

const module = device.createShaderModule({ // probe
  code: /* wgsl */ ` // probe
    // y = W x for one linear layer. W is stored as 4-bit integers, eight to a
    // u32, with one f32 scale for every group of 32 weights. cols, the length
    // of x, must be a multiple of 8.
    @group(0) @binding(0) var<storage, read> packed: array<u32>;
    @group(0) @binding(1) var<storage, read> scales: array<f32>;
    @group(0) @binding(2) var<storage, read> x: array<f32>;
    @group(0) @binding(3) var<storage, read_write> y: array<f32>;

    @compute @workgroup_size(64)
    fn main(@builtin(global_invocation_id) id: vec3u) {
      let row = id.x;
      let cols = arrayLength(&x);
      if (row >= arrayLength(&y)) { return; }
      var sum = 0.0;
      for (var c = 0u; c < cols; c += 8u) {
        let i = row * cols + c;
        let word = packed[i / 8u];
        let scale = scales[i / 32u];
        for (var k = 0u; k < 8u; k++) {
          let q = f32((word >> (4u * k)) & 0xfu) - 8.0; // -8 to 7
          sum += q * scale * x[c + k];
        }
      }
      y[row] = sum;
    }
  `, // probe
}); // probe
const info = await module.getCompilationInfo(); // probe
if (info.messages.some((m) => m.type === 'error')) throw new Error(info.messages.map((m) => m.message).join('\n')); // probe

// A small layer with known values, checked against the same arithmetic on the CPU. // probe
const rows = 100; // probe
const cols = 96; // probe
const q = Array.from({ length: rows * cols }, (_, i) => ((i * 7 + 3) % 16) - 8); // probe
const packedWeights = new Uint32Array((rows * cols) / 8); // probe
q.forEach((v, i) => { packedWeights[i >> 3] |= ((v + 8) & 0xf) << (4 * (i & 7)); }); // probe
const scaleValues = new Float32Array((rows * cols) / 32).map((_, g) => 0.01 * (1 + (g % 5))); // probe
const xValues = new Float32Array(cols).map((_, c) => Math.sin(c)); // probe
const expected = Array.from({ length: rows }, (_, r) => { // probe
  let s = 0; // probe
  for (let c = 0; c < cols; c++) s += q[r * cols + c] * scaleValues[Math.floor((r * cols + c) / 32)] * xValues[c]; // probe
  return s; // probe
}); // probe

device.pushErrorScope('out-of-memory');
const weights = device.createBuffer({
  size: packedWeights.byteLength,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
});
if (await device.popErrorScope()) {
  throw new Error('Not enough GPU memory for this model: offer a smaller one');
}
device.queue.writeBuffer(weights, 0, packedWeights);
console.log('weights buffer allocated without an out-of-memory error'); // probe

const storage = (data) => { // probe
  const b = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); // probe
  device.queue.writeBuffer(b, 0, data); // probe
  return b; // probe
}; // probe
const scalesBuffer = storage(scaleValues); // probe
const xBuffer = storage(xValues); // probe
const yBuffer = device.createBuffer({ size: rows * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }); // probe
const readback = device.createBuffer({ size: rows * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); // probe
const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module } }); // probe
const bindGroup = device.createBindGroup({ // probe
  layout: pipeline.getBindGroupLayout(0), // probe
  entries: [weights, scalesBuffer, xBuffer, yBuffer].map((buffer, binding) => ({ binding, resource: { buffer } })), // probe
}); // probe
const encoder = device.createCommandEncoder(); // probe
const pass = encoder.beginComputePass(); // probe
pass.setPipeline(pipeline); // probe
pass.setBindGroup(0, bindGroup); // probe
pass.dispatchWorkgroups(Math.ceil(rows / 64)); // probe
pass.end(); // probe
encoder.copyBufferToBuffer(yBuffer, 0, readback, 0, rows * 4); // probe
device.queue.submit([encoder.finish()]); // probe
await readback.mapAsync(GPUMapMode.READ); // probe
const got = new Float32Array(readback.getMappedRange()); // probe
const worst = Math.max(...expected.map((e, r) => Math.abs(e - got[r]))); // probe
console.log(`rows ${rows}, cols ${cols}: y[0] ${got[0].toFixed(5)} (CPU ${expected[0].toFixed(5)}), worst difference ${worst.toExponential(2)}`); // probe
if (!(worst < 1e-4)) throw new Error('GPU result does not match the CPU'); // probe
readback.unmap(); // probe
console.log('DONE'); // probe
