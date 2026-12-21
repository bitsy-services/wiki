// Time one step of the particle simulation, a compute pass, on the GPU.
const adapter = await navigator.gpu.requestAdapter();
if (!adapter.features.has('timestamp-query')) {
  throw new Error('this adapter has no timestamp-query feature');
}
const device = await adapter.requestDevice({ requiredFeatures: ['timestamp-query'] });

const count = 65536;
const particles = device.createBuffer({
  label: 'particles',
  size: count * 16, // vec2f position + vec2f velocity
  usage: GPUBufferUsage.STORAGE,
});
const module = device.createShaderModule({
  code: /* wgsl */ `
    struct Particle { pos: vec2f, vel: vec2f }
    @group(0) @binding(0) var<storage, read_write> particles: array<Particle>;

    @compute @workgroup_size(64)
    fn step(@builtin(global_invocation_id) id: vec3u) {
      if (id.x < arrayLength(&particles)) {
        particles[id.x].pos += particles[id.x].vel * 0.016;
      }
    }`,
});
const pipeline = await device.createComputePipelineAsync({
  layout: 'auto',
  compute: { module },
});
const bindGroup = device.createBindGroup({
  layout: pipeline.getBindGroupLayout(0),
  entries: [{ binding: 0, resource: { buffer: particles } }],
});

// Two timestamps (start and end of the pass), 8 bytes each.
const querySet = device.createQuerySet({ type: 'timestamp', count: 2 });
const resolved = device.createBuffer({
  size: 16,
  usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
});
const readback = device.createBuffer({
  size: 16,
  usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
});

const encoder = device.createCommandEncoder();
const pass = encoder.beginComputePass({
  timestampWrites: { querySet, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 },
});
pass.setPipeline(pipeline);
pass.setBindGroup(0, bindGroup);
pass.dispatchWorkgroups(Math.ceil(count / 64));
pass.end();
encoder.resolveQuerySet(querySet, 0, 2, resolved, 0);
encoder.copyBufferToBuffer(resolved, 0, readback, 0, 16);
device.queue.submit([encoder.finish()]);

await readback.mapAsync(GPUMapMode.READ);
const [start, end] = new BigUint64Array(readback.getMappedRange());
readback.unmap();
console.log(`simulation step: ${Number(end - start) / 1000} µs on the GPU`);
console.log(`raw timestamps: ${start} ${end}`); // probe
