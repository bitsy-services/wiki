const adapter = await navigator.gpu.requestAdapter();
const device = await adapter.requestDevice();

const WORKGROUP_SIZE = 256; // one element per invocation, so a tile is 256 elements

const scanModule = device.createShaderModule({
  code: /* wgsl */ `
    const WORKGROUP_SIZE = 256u;
    @group(0) @binding(0) var<storage, read_write> data: array<u32>;
    @group(0) @binding(1) var<storage, read_write> tileSums: array<u32>;
    var<workgroup> temp: array<u32, WORKGROUP_SIZE>;

    fn load(i: u32) -> u32 {
      if (i < arrayLength(&data)) {
        return data[i];
      }
      return 0u;
    }

    // Inclusive scan across the workgroup: after the step with offset d,
    // temp[i] holds the sum of the 2d values that end at i.
    fn scanWorkgroup(lid: u32, value: u32) -> u32 {
      temp[lid] = value;
      workgroupBarrier();
      for (var offset = 1u; offset < WORKGROUP_SIZE; offset *= 2u) {
        var add = 0u;
        if (lid >= offset) {
          add = temp[lid - offset];
        }
        workgroupBarrier();
        temp[lid] += add;
        workgroupBarrier();
      }
      return temp[lid];
    }

    // Pass 1: each workgroup writes the total of its tile.
    @compute @workgroup_size(WORKGROUP_SIZE)
    fn reduceTiles(@builtin(global_invocation_id) gid: vec3u,
                   @builtin(local_invocation_index) lid: u32,
                   @builtin(workgroup_id) wid: vec3u) {
      let inclusive = scanWorkgroup(lid, load(gid.x));
      if (lid == WORKGROUP_SIZE - 1u) {
        tileSums[wid.x] = inclusive;
      }
    }

    // Pass 3: each workgroup scans its tile again and adds the tile's
    // offset, which pass 2 left in tileSums.
    @compute @workgroup_size(WORKGROUP_SIZE)
    fn scanTiles(@builtin(global_invocation_id) gid: vec3u,
                 @builtin(local_invocation_index) lid: u32,
                 @builtin(workgroup_id) wid: vec3u) {
      let value = load(gid.x);
      let inclusive = scanWorkgroup(lid, value);
      if (gid.x < arrayLength(&data)) {
        data[gid.x] = tileSums[wid.x] + inclusive - value;
      }
    }`,
});
const reducePipeline = device.createComputePipeline({
  layout: 'auto',
  compute: { module: scanModule, entryPoint: 'reduceTiles' },
});
const scanPipeline = device.createComputePipeline({
  layout: 'auto',
  compute: { module: scanModule, entryPoint: 'scanTiles' },
});
const zero = device.createBuffer({ size: 4, usage: GPUBufferUsage.STORAGE });

// One dispatch over `tiles` tiles, with a bind group made for it once.
function tileDispatch(pipeline, data, count, tileSums, tiles) {
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: data, size: count * 4 } },
      { binding: 1, resource: { buffer: tileSums, size: tiles * 4 } },
    ],
  });
  return { pipeline, bindGroup, workgroups: tiles };
}

// Plans an exclusive prefix sum of the first `count` u32 values of `data`,
// in place: creates its buffers and bind groups once and returns its
// dispatches. Up to 65,535 tiles: 16,776,960 values.
function planScan(data, count) {
  const tiles = Math.ceil(count / WORKGROUP_SIZE);
  let tileSums = zero; // a single tile starts at offset 0
  const dispatches = [];
  if (tiles > 1) {
    tileSums = device.createBuffer({ size: tiles * 4, usage: GPUBufferUsage.STORAGE });
    dispatches.push(tileDispatch(reducePipeline, data, count, tileSums, tiles)); // pass 1
    dispatches.push(...planScan(tileSums, tiles)); // pass 2: scan the tile totals
  }
  dispatches.push(tileDispatch(scanPipeline, data, count, tileSums, tiles)); // pass 3
  return dispatches;
}

// Records the dispatches in order, each in a compute pass of its own.
function encodeDispatches(encoder, dispatches) {
  for (const { pipeline, bindGroup, workgroups } of dispatches) {
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(workgroups);
    pass.end();
  }
}

async function readU32(buffer, count) { // probe
  const staging = device.createBuffer({ size: count * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); // probe
  const enc = device.createCommandEncoder(); // probe
  enc.copyBufferToBuffer(buffer, 0, staging, 0, count * 4); // probe
  device.queue.submit([enc.finish()]); // probe
  await staging.mapAsync(GPUMapMode.READ); // probe
  const out = new Uint32Array(staging.getMappedRange()).slice(); // probe
  staging.unmap(); // probe
  return out; // probe
} // probe
for (const size of [1, 7, 255, 256, 257, 65536, 65537, 1_000_000, 3_000_000]) { // probe
  const v = new Uint32Array(size); // probe
  for (let i = 0; i < size; i++) v[i] = Math.floor(Math.random() * 1000); // probe
  const b = device.createBuffer({ size: size * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }); // probe
  device.queue.writeBuffer(b, 0, v); // probe
  const plan = planScan(b, size); // probe
  if (size === 1_000_000 && plan.length !== 5) throw new Error(`a million values took ${plan.length} dispatches, not 5`); // probe
  // One plan, recorded twice on different data. // probe
  for (let use = 0; use < 2; use++) { // probe
    if (use === 1) { for (let i = 0; i < size; i++) v[i] = Math.floor(Math.random() * 2 ** 20); device.queue.writeBuffer(b, 0, v); } // probe
    const enc = device.createCommandEncoder(); // probe
    encodeDispatches(enc, plan); // probe
    device.queue.submit([enc.finish()]); // probe
    const got = await readU32(b, size); // probe
    let run = 0; // probe
    for (let i = 0; i < size; i++) { if (got[i] !== run) throw new Error(`scan of ${size} (use ${use}): element ${i} is ${got[i]}, expected ${run}`); run = (run + v[i]) >>> 0; } // probe
  } // probe
  console.log(`scan of ${size} values matches the CPU, twice from one plan of ${plan.length} dispatches`); // probe
} // probe

// Compaction: keep the odd values, in their original order.
const compactModule = device.createShaderModule({
  code: /* wgsl */ `
    @group(0) @binding(0) var<storage, read> input: array<u32>;
    @group(0) @binding(1) var<storage, read_write> slots: array<u32>;
    @group(0) @binding(2) var<storage, read_write> output: array<u32>;
    @group(0) @binding(3) var<storage, read_write> kept: u32;

    fn keep(v: u32) -> bool {
      return v % 2u == 1u;
    }

    // Write a 1 for each element to keep and a 0 for the rest.
    @compute @workgroup_size(256)
    fn flag(@builtin(global_invocation_id) gid: vec3u) {
      if (gid.x < arrayLength(&input)) {
        slots[gid.x] = select(0u, 1u, keep(input[gid.x]));
      }
    }

    // After the scan, slots[i] is the output index of element i.
    @compute @workgroup_size(256)
    fn scatter(@builtin(global_invocation_id) gid: vec3u) {
      let n = arrayLength(&input);
      let i = gid.x;
      if (i < n && keep(input[i])) {
        output[slots[i]] = input[i];
      }
      if (i == n - 1u) {
        kept = slots[i] + select(0u, 1u, keep(input[i]));
      }
    }`,
});
const flagPipeline = device.createComputePipeline({
  layout: 'auto',
  compute: { module: compactModule, entryPoint: 'flag' },
});
const scatterPipeline = device.createComputePipeline({
  layout: 'auto',
  compute: { module: compactModule, entryPoint: 'scatter' },
});

const n = 1_000_000;
const values = new Uint32Array(n);
for (let i = 0; i < n; i++) values[i] = Math.floor(Math.random() * 1000);
const input = device.createBuffer({
  size: n * 4,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
});
device.queue.writeBuffer(input, 0, values);
const slots = device.createBuffer({ size: n * 4, usage: GPUBufferUsage.STORAGE });
const output = device.createBuffer({
  size: n * 4,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
});
const kept = device.createBuffer({
  size: 4,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
});

const encoder = device.createCommandEncoder();
const groups = Math.ceil(n / 256);
let pass = encoder.beginComputePass();
pass.setPipeline(flagPipeline);
pass.setBindGroup(0, device.createBindGroup({
  layout: flagPipeline.getBindGroupLayout(0),
  entries: [
    { binding: 0, resource: { buffer: input } },
    { binding: 1, resource: { buffer: slots } },
  ],
}));
pass.dispatchWorkgroups(groups);
pass.end();
encodeDispatches(encoder, planScan(slots, n));
pass = encoder.beginComputePass();
pass.setPipeline(scatterPipeline);
pass.setBindGroup(0, device.createBindGroup({
  layout: scatterPipeline.getBindGroupLayout(0),
  entries: [
    { binding: 0, resource: { buffer: input } },
    { binding: 1, resource: { buffer: slots } },
    { binding: 2, resource: { buffer: output } },
    { binding: 3, resource: { buffer: kept } },
  ],
}));
pass.dispatchWorkgroups(groups);
pass.end();
const readback = device.createBuffer({
  size: 4 + n * 4,
  usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
});
encoder.copyBufferToBuffer(kept, 0, readback, 0, 4);
encoder.copyBufferToBuffer(output, 0, readback, 4, n * 4);
device.queue.submit([encoder.finish()]);

await readback.mapAsync(GPUMapMode.READ);
const result = new Uint32Array(readback.getMappedRange());
const count = result[0];
const compacted = result.slice(1, 1 + count);
readback.unmap();

const expected = values.filter((v) => v % 2 === 1);
if (count !== expected.length || compacted.some((v, i) => v !== expected[i])) {
  throw new Error('compaction differs from the CPU');
}
console.log(`kept ${count} of ${n} values, in order`);
