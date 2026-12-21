// Square every element of an array on the GPU and read the result back.

// 1. Get a device.
const adapter = await navigator.gpu?.requestAdapter();
if (!adapter) {
  throw new Error('WebGPU is not available.');
}
const device = await adapter.requestDevice();

// 2. Put the input in a storage buffer.
const input = new Float32Array(1000).map((_, i) => i);
const data = device.createBuffer({
  label: 'data',
  size: input.byteLength,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
});
device.queue.writeBuffer(data, 0, input);

// 3. Write the compute shader.
const module = device.createShaderModule({
  label: 'square',
  code: /* wgsl */ `
    @group(0) @binding(0) var<storage, read_write> data: array<f32>;

    @compute @workgroup_size(64)
    fn main(@builtin(global_invocation_id) id: vec3u) {
      let i = id.x;
      if (i < arrayLength(&data)) {
        data[i] = data[i] * data[i];
      }
    }
  `,
});

// 4. Create the pipeline and bind the buffer to it.
const pipeline = device.createComputePipeline({
  label: 'square',
  layout: 'auto',
  compute: { module, entryPoint: 'main' },
});
const bindGroup = device.createBindGroup({
  layout: pipeline.getBindGroupLayout(0),
  entries: [{ binding: 0, resource: { buffer: data } }],
});

// 5. Dispatch enough workgroups to cover the array, then copy the result
//    into a buffer the CPU can map.
const readback = device.createBuffer({
  label: 'readback',
  size: input.byteLength,
  usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
});
const encoder = device.createCommandEncoder();
const pass = encoder.beginComputePass();
pass.setPipeline(pipeline);
pass.setBindGroup(0, bindGroup);
pass.dispatchWorkgroups(Math.ceil(input.length / 64));
pass.end();
encoder.copyBufferToBuffer(data, 0, readback, 0, input.byteLength);
device.queue.submit([encoder.finish()]);

// 6. Wait for the GPU, then read.
await readback.mapAsync(GPUMapMode.READ);
const result = new Float32Array(readback.getMappedRange().slice(0));
readback.unmap();

console.log('first eight:', result.slice(0, 8).join(', '));
console.log('all correct:', result.every((value, i) => value === input[i] * input[i]));
console.log('DONE'); // probe
