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

// Radix sort of u32 keys, each carrying a u32 value: four passes of 8 bits,
// each counting, scanning and scattering. Uses the scan program above.
const TILE = 4096; // keys per workgroup: 16 rounds of 256

const sortModule = device.createShaderModule({
  code: /* wgsl */ `
    const TILE = 4096u;
    @group(0) @binding(0) var<uniform> shift: u32; // 0, 8, 16, then 24
    @group(0) @binding(1) var<storage, read> keysIn: array<u32>;
    @group(0) @binding(2) var<storage, read> valuesIn: array<u32>;
    @group(0) @binding(3) var<storage, read_write> counts: array<u32>;
    @group(0) @binding(4) var<storage, read_write> keysOut: array<u32>;
    @group(0) @binding(5) var<storage, read_write> valuesOut: array<u32>;
    var<workgroup> local: array<atomic<u32>, 256>;
    // For each digit, a 256-bit mask of the round's invocations whose key has it.
    var<workgroup> holders: array<atomic<u32>, 2048>;
    // For each digit, how many keys with it the tile's earlier rounds wrote.
    var<workgroup> written: array<u32, 256>;

    fn digitOf(key: u32) -> u32 {
      return (key >> shift) & 0xffu;
    }

    // Step 1: the histogram above, except that each tile stores its 256
    // counts at counts[digit * tiles + tile] instead of adding them up.
    @compute @workgroup_size(256)
    fn countDigits(@builtin(workgroup_id) wid: vec3u,
                   @builtin(local_invocation_index) lid: u32,
                   @builtin(num_workgroups) tiles: vec3u) {
      for (var k = 0u; k < 16u; k++) {
        let i = wid.x * TILE + k * 256u + lid;
        if (i < arrayLength(&keysIn)) {
          atomicAdd(&local[digitOf(keysIn[i])], 1u);
        }
      }
      workgroupBarrier();
      counts[lid * tiles.x + wid.x] = atomicLoad(&local[lid]);
    }

    // Step 3: after the scan, counts[digit * tiles + tile] is where the
    // tile's first key with that digit goes. The tile is read in rounds of
    // 256 keys, in order, so each key lands after the tile's earlier keys
    // with the same digit.
    @compute @workgroup_size(256)
    fn scatter(@builtin(workgroup_id) wid: vec3u,
               @builtin(local_invocation_index) lid: u32,
               @builtin(num_workgroups) tiles: vec3u) {
      let word = lid / 32u;
      let bit = 1u << (lid % 32u);
      for (var k = 0u; k < 16u; k++) {
        for (var w = 0u; w < 8u; w++) {
          atomicStore(&holders[lid * 8u + w], 0u);
        }
        workgroupBarrier();
        let i = wid.x * TILE + k * 256u + lid;
        let valid = i < arrayLength(&keysIn);
        var digit = 0u;
        if (valid) {
          digit = digitOf(keysIn[i]);
          atomicOr(&holders[digit * 8u + word], bit);
        }
        workgroupBarrier();
        if (valid) {
          // Keys of this round with the same digit and a lower index: the
          // bits of the digit's mask below this invocation's own.
          var before = countOneBits(atomicLoad(&holders[digit * 8u + word]) & (bit - 1u));
          for (var w = 0u; w < word; w++) {
            before += countOneBits(atomicLoad(&holders[digit * 8u + w]));
          }
          let j = counts[digit * tiles.x + wid.x] + written[digit] + before;
          keysOut[j] = keysIn[i];
          valuesOut[j] = valuesIn[i];
        }
        workgroupBarrier();
        // Invocation d adds this round's keys with digit d.
        for (var w = 0u; w < 8u; w++) {
          written[lid] += countOneBits(atomicLoad(&holders[lid * 8u + w]));
        }
      }
    }`,
});
const countPipeline = device.createComputePipeline({
  layout: 'auto',
  compute: { module: sortModule, entryPoint: 'countDigits' },
});
const sortScatterPipeline = device.createComputePipeline({
  layout: 'auto',
  compute: { module: sortModule, entryPoint: 'scatter' },
});

// Plans a sort of the first `n` keys and values: creates its buffers and
// bind groups once and returns its dispatches. Four passes leave the result
// in `keys` and `values`. Up to 33,554,432 keys: a storage buffer binding
// holds at most 128 MiB by default.
function planSort(keys, values, n) {
  const tiles = Math.ceil(n / TILE);
  const scratch = () => device.createBuffer({ size: n * 4, usage: GPUBufferUsage.STORAGE });
  const sides = [[keys, values], [scratch(), scratch()]];
  const counts = device.createBuffer({ size: 256 * tiles * 4, usage: GPUBufferUsage.STORAGE });
  const scanCounts = planScan(counts, 256 * tiles);
  const firstN = (buffer) => ({ buffer, size: n * 4 });
  return [0, 8, 16, 24].flatMap((shift, p) => {
    const shiftBuffer = device.createBuffer({
      size: 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(shiftBuffer, 0, new Uint32Array([shift]));
    const [keysIn, valuesIn] = sides[p % 2];
    const [keysOut, valuesOut] = sides[(p + 1) % 2];
    const countGroup = device.createBindGroup({
      layout: countPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: shiftBuffer } },
        { binding: 1, resource: firstN(keysIn) },
        { binding: 3, resource: { buffer: counts } },
      ],
    });
    const scatterGroup = device.createBindGroup({
      layout: sortScatterPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: shiftBuffer } },
        { binding: 1, resource: firstN(keysIn) },
        { binding: 2, resource: firstN(valuesIn) },
        { binding: 3, resource: { buffer: counts } },
        { binding: 4, resource: firstN(keysOut) },
        { binding: 5, resource: firstN(valuesOut) },
      ],
    });
    return [
      { pipeline: countPipeline, bindGroup: countGroup, workgroups: tiles }, // step 1
      ...scanCounts, // step 2
      { pipeline: sortScatterPipeline, bindGroup: scatterGroup, workgroups: tiles }, // step 3
    ];
  });
}

async function readU32(buffer, count) { // probe
  const staging = device.createBuffer({ size: count * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); // probe
  const enc = device.createCommandEncoder(); // probe
  enc.copyBufferToBuffer(buffer, 0, staging, 0, count * 4); // probe
  device.queue.submit([enc.finish()]); // probe
  await staging.mapAsync(GPUMapMode.READ); // probe
  const out = new Uint32Array(staging.getMappedRange()).slice(); // probe
  staging.unmap(); // probe
  staging.destroy(); // probe
  return out; // probe
} // probe
// Entries past n in each buffer, which the sort must leave alone. // probe
const SPARE = 43; // probe
// Key distributions, all with duplicate keys. // probe
const kinds = { // probe
  mixed: (n) => { const pool = [0, 0xffffffff, ...Array.from({ length: 62 }, () => Math.floor(Math.random() * 2 ** 32))]; return Uint32Array.from({ length: n }, () => Math.random() < 0.5 ? pool[Math.floor(Math.random() * 64)] : Math.floor(Math.random() * 2 ** 32)); }, // probe
  // Every digit repeats. // probe
  fourBytes: (n) => Uint32Array.from({ length: n }, () => (Math.floor(Math.random() * 4) * 0x01010101) >>> 0), // probe
  allEqual: (n) => new Uint32Array(n).fill(0x12345678), // probe
}; // probe
for (const n of [1, 255, 256, 257, 4095, 4096, 4097, 65_537, 1_000_000]) { // probe
  const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC; // probe
  const keys = device.createBuffer({ size: (n + SPARE) * 4, usage }); // probe
  const values = device.createBuffer({ size: (n + SPARE) * 4, usage }); // probe
  // One plan, used for every distribution below. // probe
  const sort = planSort(keys, values, n); // probe
  console.log(`n=${n}: ${Math.ceil(n / TILE)} tiles, ${sort.length} dispatches`); // probe
  for (const [kind, make] of Object.entries(kinds)) { // probe
    const keyData = new Uint32Array(n + SPARE).fill(0xdeadbeef); // probe
    keyData.set(make(n)); // probe
    const valueData = new Uint32Array(n + SPARE).fill(0xdeadbeef); // probe
    // Each key's original index. // probe
    for (let i = 0; i < n; i++) valueData[i] = i; // probe
    device.queue.writeBuffer(keys, 0, keyData); // probe
    device.queue.writeBuffer(values, 0, valueData); // probe
    const enc = device.createCommandEncoder(); // probe
    encodeDispatches(enc, sort); // probe
    device.queue.submit([enc.finish()]); // probe
    const gotKeys = await readU32(keys, n + SPARE); // probe
    const gotValues = await readU32(values, n + SPARE); // probe
    // Stable CPU order. // probe
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => keyData[a] - keyData[b] || a - b); // probe
    for (let i = 0; i < n; i++) { // probe
      if (gotKeys[i] !== keyData[order[i]]) throw new Error(`${kind} n=${n}: key ${i} is ${gotKeys[i]}, expected ${keyData[order[i]]}`); // probe
      if (gotValues[i] !== order[i]) throw new Error(`${kind} n=${n}: value ${i} is ${gotValues[i]}, expected ${order[i]} (not stable)`); // probe
    } // probe
    for (let i = n; i < n + SPARE; i++) if (gotKeys[i] !== 0xdeadbeef || gotValues[i] !== 0xdeadbeef) throw new Error(`${kind} n=${n}: entry ${i} past n changed`); // probe
    let ties = 0; // probe
    for (let i = 1; i < n; i++) if (gotKeys[i] === gotKeys[i - 1]) ties++; // probe
    console.log(`sort of ${n} ${kind} keys matches a stable CPU sort (${ties} keys equal to the one before)`); // probe
  } // probe
  keys.destroy(); // probe
  values.destroy(); // probe
} // probe
// The limit in planSort's comment. // probe
{ // probe
  // 33,554,432 keys, 128 MiB. // probe
  const big = 2 ** 25; // probe
  for (const n of [big, big + 1]) { // probe
    const keys = device.createBuffer({ size: (n) * 4, usage: GPUBufferUsage.STORAGE }); // probe
    const values = device.createBuffer({ size: (n) * 4, usage: GPUBufferUsage.STORAGE }); // probe
    device.pushErrorScope('validation'); // probe
    planSort(keys, values, n); // probe
    const error = await device.popErrorScope(); // probe
    console.log(`planSort of ${n} keys: ${error ? 'validation error: ' + error.message.split('\n')[0] : 'no error'}`); // probe
    if ((n === big) !== (error === null)) throw new Error(`unexpected result at ${n} keys`); // probe
    keys.destroy(); // probe
    values.destroy(); // probe
  } // probe
} // probe
