const adapter = await navigator.gpu.requestAdapter(); // probe
const device = await adapter.requestDevice(); // probe
const module = device.createShaderModule({ // probe
  code: /* wgsl */ ` // probe
// Count the low byte of every key into 256 bins.
@group(0) @binding(0) var<storage, read> keys: array<u32>;
@group(0) @binding(1) var<storage, read_write> bins: array<atomic<u32>, 256>;
var<workgroup> local: array<atomic<u32>, 256>;

@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3u,
        @builtin(local_invocation_index) lid: u32) {
  // Each workgroup counts a tile of 4,096 keys in workgroup memory.
  for (var k = 0u; k < 16u; k++) {
    let i = wid.x * 4096u + k * 256u + lid;
    if (i < arrayLength(&keys)) {
      atomicAdd(&local[keys[i] & 0xffu], 1u);
    }
  }
  workgroupBarrier();
  // Then adds each of its 256 counts to the global bins once.
  let count = atomicLoad(&local[lid]);
  if (count > 0u) {
    atomicAdd(&bins[lid], count);
  }
}
`, // probe
}); // probe
const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module } }); // probe
// One bins buffer serves every run below; COPY_DST is what clearBuffer needs. // probe
const bins = device.createBuffer({ size: 256 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST }); // probe
async function histogram(keyBuffer, n, clear) { // probe
  const readback = device.createBuffer({ size: 256 * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); // probe
  const encoder = device.createCommandEncoder(); // probe
  // bins must hold zeros when the dispatch starts. // probe
  if (clear) encoder.clearBuffer(bins); // probe
  const pass = encoder.beginComputePass(); // probe
  pass.setPipeline(pipeline); // probe
  pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: keyBuffer } }, { binding: 1, resource: { buffer: bins } }] })); // probe
  pass.dispatchWorkgroups(Math.ceil(n / 4096)); // probe
  pass.end(); // probe
  encoder.copyBufferToBuffer(bins, 0, readback, 0, 256 * 4); // probe
  device.queue.submit([encoder.finish()]); // probe
  await readback.mapAsync(GPUMapMode.READ); // probe
  const got = new Uint32Array(readback.getMappedRange()).slice(); // probe
  readback.unmap(); // probe
  return got; // probe
} // probe
for (const n of [1, 4095, 4096, 4097, 1_000_000]) { // probe
  const keys = new Uint32Array(n); // probe
  for (let i = 0; i < n; i++) keys[i] = Math.floor(Math.random() * 2 ** 32); // probe
  const keyBuffer = device.createBuffer({ size: n * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); // probe
  device.queue.writeBuffer(keyBuffer, 0, keys); // probe
  const want = new Uint32Array(256); // probe
  for (const k of keys) want[k & 0xff]++; // probe
  // Cleared first, after the previous size's runs. // probe
  const got = await histogram(keyBuffer, n, true); // probe
  for (let b = 0; b < 256; b++) if (got[b] !== want[b]) throw new Error(`n=${n} bin ${b}: ${got[b]} != ${want[b]}`); // probe
  // The same dispatch without clearing. // probe
  const again = await histogram(keyBuffer, n, false); // probe
  for (let b = 0; b < 256; b++) if (again[b] !== 2 * want[b]) throw new Error(`n=${n} bin ${b}: uncleared ${again[b]} != ${2 * want[b]}`); // probe
  console.log(`histogram of ${n} keys matches the CPU after clearBuffer; run again without it, every bin holds twice its count`); // probe
} // probe
// clearBuffer on a buffer without COPY_DST. // probe
{ // probe
  const noCopyDst = device.createBuffer({ size: 256 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }); // probe
  device.pushErrorScope('validation'); // probe
  const encoder = device.createCommandEncoder(); // probe
  encoder.clearBuffer(noCopyDst); // probe
  encoder.finish(); // probe
  const error = await device.popErrorScope(); // probe
  if (!error) throw new Error('clearBuffer without COPY_DST raised no validation error'); // probe
  console.log(`clearBuffer without COPY_DST: ${error.message.split('\n')[0]}`); // probe
} // probe
