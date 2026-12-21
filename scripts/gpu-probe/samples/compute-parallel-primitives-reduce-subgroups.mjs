const adapter = await navigator.gpu.requestAdapter();
if (!adapter.features.has('subgroups')) throw new Error('no subgroups on this GPU');
const device = await adapter.requestDevice({ requiredFeatures: ['subgroups'] });

const WORKGROUP_SIZE = 256;
const TILE = WORKGROUP_SIZE * 4; // elements one workgroup sums

const module = device.createShaderModule({
  code: /* wgsl */ `
    enable subgroups;
    const WORKGROUP_SIZE = 256u;
    @group(0) @binding(0) var<storage, read> input: array<f32>;
    @group(0) @binding(1) var<storage, read_write> output: array<f32>;
    var<workgroup> partial: array<f32, WORKGROUP_SIZE>;
    var<workgroup> used: atomic<u32>;

    @compute @workgroup_size(WORKGROUP_SIZE)
    fn main(@builtin(local_invocation_index) lid: u32,
            @builtin(workgroup_id) wid: vec3u) {
      var sum = 0.0;
      for (var k = 0u; k < 4u; k++) {
        let i = wid.x * WORKGROUP_SIZE * 4u + k * WORKGROUP_SIZE + lid;
        if (i < arrayLength(&input)) {
          sum += input[i];
        }
      }
      // One call sums the whole subgroup; one invocation per subgroup
      // stores the result in the next free slot.
      let subgroupSum = subgroupAdd(sum);
      if (subgroupElect()) {
        partial[atomicAdd(&used, 1u)] = subgroupSum;
      }
      workgroupBarrier();
      if (lid == 0u) {
        var total = 0.0;
        for (var s = 0u; s < atomicLoad(&used); s++) {
          total += partial[s];
        }
        output[wid.x] = total;
      }
    }`,
});
const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module } });

const n = 1_000_000;
const values = new Float32Array(n);
for (let i = 0; i < n; i++) values[i] = Math.random();
const data = device.createBuffer({
  size: n * 4,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
});
device.queue.writeBuffer(data, 0, values);

// Two scratch buffers take turns holding the partial sums.
const scratch = [0, 1].map(() => device.createBuffer({
  size: Math.ceil(n / TILE) * 4,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
}));

const encoder = device.createCommandEncoder();
let src = data;
let count = n;
let round = 0;
do {
  const groups = Math.ceil(count / TILE);
  const dst = scratch[round % 2];
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      // The binding sizes set arrayLength() in the shader.
      { binding: 0, resource: { buffer: src, size: count * 4 } },
      { binding: 1, resource: { buffer: dst, size: groups * 4 } },
    ],
  });
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bindGroup);
  pass.dispatchWorkgroups(groups);
  pass.end();
  src = dst;
  count = groups;
  round++;
} while (count > 1);
const readback = device.createBuffer({
  size: 4,
  usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
});
encoder.copyBufferToBuffer(src, 0, readback, 0, 4);
device.queue.submit([encoder.finish()]);

await readback.mapAsync(GPUMapMode.READ);
const gpuSum = new Float32Array(readback.getMappedRange())[0];
readback.unmap();

let cpuSum = 0; // a JavaScript number is a 64-bit float
for (const v of values) cpuSum += v;
let f32Loop = 0; // probe
for (const v of values) f32Loop = Math.fround(f32Loop + v); // probe
console.log('gpu', gpuSum, 'cpu (f64)', cpuSum, 'f32 loop', f32Loop); // probe
console.log('gpu-cpu', gpuSum - cpuSum, 'f32loop-cpu', f32Loop - cpuSum, 'rel gpu', Math.abs(gpuSum - cpuSum) / cpuSum, 'rel f32loop', Math.abs(f32Loop - cpuSum) / cpuSum); // probe
const relativeError = Math.abs(gpuSum - cpuSum) / cpuSum;
if (relativeError > 1e-5) throw new Error(`GPU sum ${gpuSum} differs from ${cpuSum}`);
console.log(`sum of ${n} numbers: ${gpuSum} (CPU: ${cpuSum})`);
