// Backs content/wiki/gpu/future.md: ask for the lowest feature level the app supports, // probe
// then opt in to each optional feature it has a code path for, and branch on the device. // probe
//   node scripts/gpu-probe/dawn.mjs scripts/gpu-probe/samples/future.mjs   (lavapipe: shader-f16 present) // probe
//   node scripts/gpu-probe/chrome.mjs scripts/gpu-probe/samples/future.html (SwiftShader: no shader-f16) // probe
// Ask for the lowest feature level the program supports.
const adapter = await navigator.gpu?.requestAdapter({ featureLevel: 'compatibility' });
if (!adapter) throw new Error('No WebGPU adapter: take the WebGL 2 path');
// Request only the optional features the code below has a path for.
const requiredFeatures = ['shader-f16'].filter((name) => adapter.features.has(name));
const device = await adapter.requestDevice({ requiredFeatures });
// Branch on what this device has, never on the browser's name or version.
const f16 = device.features.has('shader-f16');
const module = device.createShaderModule({ code: `
  ${f16 ? 'enable f16;' : ''}
  alias real = ${f16 ? 'f16' : 'f32'};
  @group(0) @binding(0) var<storage, read_write> data: array<real>;
  @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
    if (id.x < arrayLength(&data)) { data[id.x] *= real(2); }
  }
` });
console.log(`features: ${[...device.features].sort().join(' ')}`); // probe
console.log(`f16 path: ${f16}`); // probe
const info = await module.getCompilationInfo(); // probe
if (info.messages.some((m) => m.type === 'error')) throw new Error(info.messages.map((m) => m.message).join('\n')); // probe
const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module } }); // probe
// 1.5 doubles to 3.0: as f16 bits 0x3e00 -> 0x4200, as f32 1.5 -> 3. // probe
const input = f16 ? new Uint16Array(8).fill(0x3e00) : new Float32Array(4).fill(1.5); // 16 bytes either way // probe
const data = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST }); // probe
device.queue.writeBuffer(data, 0, input); // probe
const readback = device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); // probe
const encoder = device.createCommandEncoder(); // probe
const pass = encoder.beginComputePass(); // probe
pass.setPipeline(pipeline); // probe
pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: data } }] })); // probe
pass.dispatchWorkgroups(1); // probe
pass.end(); // probe
encoder.copyBufferToBuffer(data, 0, readback, 0, 16); // probe
device.queue.submit([encoder.finish()]); // probe
await readback.mapAsync(GPUMapMode.READ); // probe
const out = f16 ? [...new Uint16Array(readback.getMappedRange())].map((b) => b.toString(16)) : [...new Float32Array(readback.getMappedRange())]; // probe
console.log(`doubled: ${out.join(' ')}`); // probe
if (f16 ? out.some((h) => h !== '4200') : out.some((v) => v !== 3)) throw new Error('wrong result'); // probe
const compatAdapter = await navigator.gpu.requestAdapter({ featureLevel: 'compatibility' }); // probe
console.log(`snippet's device: core-features-and-limits ${device.features.has('core-features-and-limits')}, maxStorageBuffersInVertexStage ${device.limits.maxStorageBuffersInVertexStage}`); // probe
const coreDevice = await compatAdapter.requestDevice({ requiredFeatures: compatAdapter.features.has('core-features-and-limits') ? ['core-features-and-limits'] : [] }); // probe
console.log(`compat-level adapter, device that opts in: core-features-and-limits ${coreDevice.features.has('core-features-and-limits')}, maxStorageBuffersInVertexStage ${coreDevice.limits.maxStorageBuffersInVertexStage}`); // probe
const limitAdapter = await navigator.gpu.requestAdapter({ featureLevel: 'compatibility' }); // probe
const limitDevice = await limitAdapter.requestDevice({ requiredLimits: { maxStorageBuffersInVertexStage: limitAdapter.limits.maxStorageBuffersInVertexStage } }); // probe
console.log(`compat-level adapter offering ${limitAdapter.limits.maxStorageBuffersInVertexStage}, device that asks for the limit only: core-features-and-limits ${limitDevice.features.has('core-features-and-limits')}, maxStorageBuffersInVertexStage ${limitDevice.limits.maxStorageBuffersInVertexStage}`); // probe
if (limitDevice.limits.maxStorageBuffersInVertexStage !== limitAdapter.limits.maxStorageBuffersInVertexStage) throw new Error('requiredLimits did not raise the limit'); // probe
console.log(`core addition detected by presence: 'TRANSIENT_ATTACHMENT' in GPUTextureUsage is ${'TRANSIENT_ATTACHMENT' in GPUTextureUsage}`); // probe
console.log(`immediate_address_space language extension: ${navigator.gpu.wgslLanguageFeatures.has('immediate_address_space')}`); // probe
console.log(`second requestDevice on a used adapter: ${await adapter.requestDevice().then(() => 'resolved', (e) => e.name)}`); // probe
const realGpu = navigator.gpu; // probe
Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true }); // probe
const noAdapter = await navigator.gpu?.requestAdapter({ featureLevel: 'compatibility' }); // probe
console.log(`navigator.gpu undefined (insecure context, no WebGPU): the first line gives ${noAdapter}, so the guard throws its own error`); // probe
if (noAdapter !== undefined) throw new Error('expected undefined without navigator.gpu'); // probe
Object.defineProperty(navigator, 'gpu', { value: realGpu, configurable: true }); // probe
console.log('DONE'); // probe
