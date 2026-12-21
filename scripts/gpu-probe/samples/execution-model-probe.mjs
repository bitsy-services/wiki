// Backs claims in content/wiki/gpu/execution-model.md; no line of it appears on the page. // probe
// 1. WGSL's uniformity analysis: a workgroupBarrier() that only some invocations of a // probe
//    workgroup reach is a shader-creation error; the same barrier after the branch is not. // probe
// 2. Subgroup size as code sees it: the adapter's range, and @builtin(subgroup_size) in a // probe
//    compute shader (on the harness's software adapters, so the numbers say nothing about hardware). // probe
//   node scripts/gpu-probe/dawn.mjs scripts/gpu-probe/samples/execution-model-probe.mjs // probe
const adapter = await navigator.gpu.requestAdapter(); // probe
const hasSubgroups = adapter.features.has('subgroups'); // probe
const device = await adapter.requestDevice({ requiredFeatures: hasSubgroups ? ['subgroups'] : [] }); // probe

const inside = ` // probe
var<workgroup> tile: array<f32, 64>; // probe
@group(0) @binding(0) var<storage, read_write> data: array<f32>; // probe
@compute @workgroup_size(64) // probe
fn main(@builtin(local_invocation_index) i: u32) { // probe
  if (i < 32u) { // probe
    tile[i] = data[i]; // probe
    workgroupBarrier(); // probe
  } // probe
  data[i] = tile[63u - i]; // probe
}`; // probe
const after = inside.replace('    workgroupBarrier(); // probe\n  } // probe', '  } // probe\n  workgroupBarrier(); // probe'); // probe
if (after === inside) throw new Error('the barrier was not moved'); // probe

for (const [label, code] of [['barrier inside the branch', inside], ['barrier after the branch', after]]) { // probe
  device.pushErrorScope('validation'); // probe
  const module = device.createShaderModule({ code }); // probe
  const info = await module.getCompilationInfo(); // probe
  const error = await device.popErrorScope(); // probe
  const messages = info.messages.filter((m) => m.type === 'error').map((m) => m.message.split('\n')[0]); // probe
  console.log(`[uniformity] ${label}: ${error ? 'validation error' : 'no validation error'}${messages.length ? ' — ' + messages.join(' | ') : ''}`); // probe
} // probe

console.log(`[subgroups] feature on this adapter: ${hasSubgroups}; adapter.info.subgroupMinSize = ${adapter.info.subgroupMinSize}, subgroupMaxSize = ${adapter.info.subgroupMaxSize}`); // probe
if (hasSubgroups) { // probe
  const module = device.createShaderModule({ code: ` // probe
enable subgroups; // probe
@group(0) @binding(0) var<storage, read_write> out: array<u32>; // probe
@compute @workgroup_size(64) // probe
fn main(@builtin(local_invocation_index) i: u32, @builtin(subgroup_size) n: u32) { // probe
  out[i] = n; // probe
}` }); // probe
  const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module } }); // probe
  const out = device.createBuffer({ size: 256, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }); // probe
  const read = device.createBuffer({ size: 256, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); // probe
  const encoder = device.createCommandEncoder(); // probe
  const pass = encoder.beginComputePass(); // probe
  pass.setPipeline(pipeline); // probe
  pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: out } }] })); // probe
  pass.dispatchWorkgroups(1); // probe
  pass.end(); // probe
  encoder.copyBufferToBuffer(out, 0, read, 0, 256); // probe
  device.queue.submit([encoder.finish()]); // probe
  await read.mapAsync(GPUMapMode.READ); // probe
  console.log(`[subgroups] @builtin(subgroup_size) in a 64-invocation workgroup: ${[...new Set(new Uint32Array(read.getMappedRange()))].join(', ')}`); // probe
  read.unmap(); // probe
} // probe
