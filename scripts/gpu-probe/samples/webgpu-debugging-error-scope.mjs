// Catch a validation error with an error scope, then use the invalid object.
const adapter = await navigator.gpu.requestAdapter();
const device = await adapter.requestDevice();

device.pushErrorScope('validation');
// MAP_READ may only be combined with COPY_DST, so this buffer is invalid.
const particles = device.createBuffer({
  label: 'particles',
  size: 4096,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.MAP_READ,
});
const first = await device.popErrorScope();
if (first) console.log(`${first.constructor.name}: ${first.message}`);

const layout = device.createBindGroupLayout({
  label: 'simulation layout',
  entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }],
});
device.pushErrorScope('validation');
device.createBindGroup({
  label: 'simulation inputs',
  layout,
  entries: [{ binding: 0, resource: { buffer: particles } }],
});
const second = await device.popErrorScope();
if (second) console.log(`${second.constructor.name}: ${second.message}`);
