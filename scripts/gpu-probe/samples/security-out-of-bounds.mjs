// Backs content/wiki/gpu/security.md: a shader that indexes past the end of a // probe
// storage array neither faults nor touches memory outside the bound buffers. // probe
//   node scripts/gpu-probe/dawn.mjs scripts/gpu-probe/samples/security-out-of-bounds.mjs // probe
//   node scripts/gpu-probe/chrome.mjs scripts/gpu-probe/samples/security-out-of-bounds.html // probe
const adapter = await navigator.gpu.requestAdapter(); // probe
const device = await adapter.requestDevice(); // probe
const module = device.createShaderModule({ // probe
  code: /* wgsl */ ` // probe
    @group(0) @binding(0) var<storage, read> data: array<u32>;        // 4 elements
    @group(0) @binding(1) var<storage, read_write> out: array<u32>;   // 4 elements
    @group(0) @binding(2) var<uniform> index: u32;                    // 1000

    @compute @workgroup_size(1)
    fn main() {
      out[0] = data[index];   // read past the end of data
      out[index] = 99u;       // write past the end of out
    }
  `, // probe
}); // probe
const info = await module.getCompilationInfo(); // probe
if (info.messages.some((m) => m.type === 'error')) throw new Error(info.messages.map((m) => m.message).join('\n')); // probe
const make = (values, usage) => { // probe
  const b = device.createBuffer({ size: values.byteLength, usage: usage | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }); // probe
  device.queue.writeBuffer(b, 0, values); // probe
  return b; // probe
}; // probe
const data = make(new Uint32Array([10, 20, 30, 40]), GPUBufferUsage.STORAGE); // probe
const out = make(new Uint32Array([1, 2, 3, 4]), GPUBufferUsage.STORAGE); // probe
const neighbour = make(new Uint32Array([5, 6, 7, 8]), GPUBufferUsage.STORAGE); // probe
const index = make(new Uint32Array([1000, 0, 0, 0]), GPUBufferUsage.UNIFORM); // probe
const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module } }); // probe
const bindGroup = device.createBindGroup({ // probe
  layout: pipeline.getBindGroupLayout(0), // probe
  entries: [data, out, index].map((buffer, binding) => ({ binding, resource: { buffer } })), // probe
}); // probe
const readbacks = [data, out, neighbour].map(() => device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST })); // probe
const encoder = device.createCommandEncoder(); // probe
const pass = encoder.beginComputePass(); // probe
pass.setPipeline(pipeline); // probe
pass.setBindGroup(0, bindGroup); // probe
pass.dispatchWorkgroups(1); // probe
pass.end(); // probe
[data, out, neighbour].forEach((b, i) => encoder.copyBufferToBuffer(b, 0, readbacks[i], 0, 16)); // probe
device.queue.submit([encoder.finish()]); // probe
const values = []; // probe
for (const r of readbacks) { await r.mapAsync(GPUMapMode.READ); values.push(Array.from(new Uint32Array(r.getMappedRange()))); r.unmap(); } // probe
console.log(`data after: ${values[0].join(',')}`); // probe
console.log(`out after (out[0] holds data[1000]): ${values[1].join(',')}`); // probe
console.log(`unbound neighbour buffer after: ${values[2].join(',')}`); // probe
if (values[2].join(',') !== '5,6,7,8' || values[0].join(',') !== '10,20,30,40') throw new Error('memory outside the bound buffers changed'); // probe
console.log('DONE'); // probe
