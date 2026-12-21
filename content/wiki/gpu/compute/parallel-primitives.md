---
title: "Reduce, scan and sort on the GPU"
weight: 20
---

Sums, prefix sums, compaction and sorting are all built in two levels. The first runs in [workgroups](/wiki/gpu/execution-model#workgroups-and-subgroups). A workgroup is a batch of invocations, parallel runs of the shader, that share a small workgroup memory, on the chip except on Arm's GPUs, and can wait for each other at a barrier. It holds at most 256 invocations by default, 128 in [compatibility mode](/wiki/gpu/webgpu#status) (WebGPU's subset for older devices). Each workgroup combines one tile, a contiguous slice of the array. A second dispatch, another `dispatchWorkgroups` call, combines the tiles' results, because the workgroups of one dispatch cannot wait for each other. A sum, or reduction, adds each tile in a tree and repeats the dispatch on the tile sums until one value is left. A prefix sum, or scan, which replaces each element with the sum of the elements before it, takes three passes: total each tile, scan the totals (recursively, so a million values take five dispatches), then scan each tile again from its offset. Compaction scans a keep-or-drop flag per element and writes each kept element to its scanned position. Sorting is a radix sort: per digit, a histogram, a scan and a stable scatter. Where the device has the `subgroups` feature, operations such as `subgroupAdd`, which combine values across a group of invocations the hardware runs together, replace most of the workgroup-memory steps.

## Sum an array

The programs on this page build on [running a computation with WebGPU](/wiki/gpu/webgpu/compute-shader): buffers, bind groups (which hand buffers to a shader) and reading results back. Each invocation adds four elements of its workgroup's tile of 1,024 and writes the result into `partial`, an array in workgroup memory. In eight steps, the lower half of the still-active invocations adds in the upper half's values: 128 pairs, then 64, down to one. `workgroupBarrier()` makes every invocation of the workgroup wait until all have arrived, and makes the workgroup-memory writes before it visible after it. [All invocations must reach the same barrier](/wiki/gpu/execution-model#divergence), so it sits outside the `if`; if the WebGPU Shading Language (WGSL) compiler cannot prove they do, creating the shader fails. The first dispatch turns a million values into 977 sums and a second turns those into one. The size each buffer is bound with sets `arrayLength()` in the shader, so the same compiled shader serves every round.

```js
const adapter = await navigator.gpu.requestAdapter();
const device = await adapter.requestDevice();

const WORKGROUP_SIZE = 256;
const TILE = WORKGROUP_SIZE * 4; // elements one workgroup sums

const module = device.createShaderModule({
  code: /* wgsl */ `
    const WORKGROUP_SIZE = 256u;
    @group(0) @binding(0) var<storage, read> input: array<f32>;
    @group(0) @binding(1) var<storage, read_write> output: array<f32>;
    var<workgroup> partial: array<f32, WORKGROUP_SIZE>;

    @compute @workgroup_size(WORKGROUP_SIZE)
    fn main(@builtin(local_invocation_index) lid: u32,
            @builtin(workgroup_id) wid: vec3u) {
      // Each invocation adds four elements a workgroup's width apart,
      // so neighbouring invocations read neighbouring addresses.
      var sum = 0.0;
      for (var k = 0u; k < 4u; k++) {
        let i = wid.x * WORKGROUP_SIZE * 4u + k * WORKGROUP_SIZE + lid;
        if (i < arrayLength(&input)) {
          sum += input[i];
        }
      }
      partial[lid] = sum;
      workgroupBarrier();
      // Tree: 128 invocations each add a pair, then 64, ..., then 1.
      for (var stride = WORKGROUP_SIZE / 2u; stride > 0u; stride /= 2u) {
        if (lid < stride) {
          partial[lid] += partial[lid + stride];
        }
        workgroupBarrier();
      }
      if (lid == 0u) {
        output[wid.x] = partial[0];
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
const relativeError = Math.abs(gpuSum - cpuSum) / cpuSum;
if (relativeError > 1e-5) throw new Error(`GPU sum ${gpuSum} differs from ${cpuSum}`);
console.log(`sum of ${n} numbers: ${gpuSum} (CPU: ${cpuSum})`);
```

The GPU's last digits differ from a JavaScript loop's because it adds in a different order, and [floating-point addition is not associative](/wiki/ai/llm/why-scale-worked#check-yourself): each addition rounds. WGSL also lets an implementation reassociate additions and leaves the rounding direction unspecified, so two GPUs can disagree too. Compare against a sum of JavaScript numbers, which are 64-bit, with a relative tolerance. In thirty runs the tree came within 6 parts in a hundred million of the 64-bit sum, closer every time than a loop rounding to 32 bits after every addition, which missed by 0.1 to 24 parts in a million depending on the data.

## Use subgroups where the device has them

A [subgroup](/wiki/gpu/execution-model#how-wide-a-subgroup-is) is a set of a workgroup's invocations that the GPU runs together, the unit Nvidia calls a warp, AMD a wavefront and Apple a simdgroup. Subgroup operations combine values across it without workgroup memory or barriers: `subgroupAdd(x)` returns the sum of `x` over the subgroup's active invocations, those running the call, and `subgroupExclusiveAdd` and `subgroupInclusiveAdd` return its prefix sums. The working group added them although "portability cannot be guaranteed", because they "provide significant performance improvements in many circumstances". They need the optional `subgroups` feature, requested with the device, and `enable subgroups;` in the shader.

The specification guarantees that a subgroup's size is a power of two from 4 to 128, fixed for a dispatch and within the adapter's `info.subgroupMinSize` and `info.subgroupMaxSize`. A subgroup can hold fewer invocations than its size, and nothing ties an invocation's place in its subgroup to its `local_invocation_index`. So this version never works out which subgroup it is in: one invocation per subgroup, picked by `subgroupElect()`, claims the next slot with `atomicAdd(&used, 1u)` and stores the subgroup's sum there, and invocation 0 adds the slots. An atomic operation reads, modifies and writes one memory location as a single indivisible step, so no two subgroups get the same slot. A subgroup call that the compiler cannot prove the whole workgroup reaches is an error by default; with the WGSL language feature `subgroup_uniformity`, proving that the whole subgroup reaches it is enough. That is why `subgroupAdd` sits outside every branch. The program ran unchanged on subgroups of 4 and of 8 invocations. Replace the device request and the shader module in the program above:

```js
if (!adapter.features.has('subgroups')) throw new Error('no subgroups on this GPU');
const device = await adapter.requestDevice({ requiredFeatures: ['subgroups'] });
```

```js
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
```

## Scan: reduce, then scan

An exclusive prefix sum replaces each element with the sum of the elements before it. Merrill and Garland's example turns the sizes [8, 6, 7, 5, 3, 0, 9] into the offsets [0, 8, 14, 21, 26, 29, 29]. An inclusive scan also adds the element itself.

Inside a workgroup, `scanWorkgroup` is the Hillis and Steele scan: each invocation adds the value one place to its left, then two places, then four, so after eight steps each holds the sum of everything up to itself. Across workgroups, `planScan` plans three passes over tiles of 256: pass 1 totals each tile, pass 2 scans the totals by calling `planScan` on them, and pass 3 scans each tile again and adds its tile's offset. The passes read the array twice and write it once, about 3n memory operations for n values. `planScan` creates the buffers and bind groups once and returns the dispatches, which `encodeDispatches` records as often as the scan runs: creating bind groups every frame would allocate every frame, which [WebGPU best practices](/wiki/gpu/webgpu/best-practices#create-objects-once-at-load-time) advises against.

```js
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
```

## Why not one pass

Use the three-pass scan. Nvidia's library of CUDA primitives scans in one pass with Merrill and Garland's decoupled look-back (2016). Each workgroup publishes its tile's total behind a status flag, adds the totals of earlier tiles until it reaches one that has published its running total, then publishes its own. That moves about 2n values and, for large arrays, runs near the speed of a copy. It needs two guarantees WebGPU lacks. First, a workgroup waits for an earlier tile's flag, and Merrill and Garland state that the method runs to completion "if the system guarantees forward-progress for all processors". Taking tile numbers from an atomic counter, as they suggest, ensures every earlier tile has started, but not that it will finish: WGSL does not even guarantee that two workgroups run at the same time, so the waiting workgroup can occupy the GPU while the one it waits for never finishes. Second, a workgroup that sees a flag must also see the total published with it. WGSL's atomics are relaxed, ordering nothing but other atomic operations on the same location, and its barriers reach only within one workgroup, so the flag has to travel inside each 32-bit atomic that carries the value. In 2025, Smith, Levien and Owens removed both requirements. A workgroup that waits too long totals the late tile itself (work stealing), and each total is split across several 32-bit atomics that each carry the flag. Through Dawn, Chrome's WebGPU implementation, their scan ran on Apple M1 Max and M3 GPUs, which lack the forward-progress guarantee. Until a maintained library packages it, the three-pass scan is the portable choice.

## Compact an array

To keep some elements in their order, write a 1 for each element to keep and a 0 for the rest, then scan the flags: each kept element's scanned value is its index in the output, and one more dispatch writes it there. The last invocation adds its own flag to its index to get the number kept, which stays on the GPU in `kept` for a later dispatch to read, or to copy into the instance count of an [indirect draw](/wiki/gpu/compute/gpu-driven-rendering). The rest of the program keeps the odd numbers among a million:

```js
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
```

Appending kept elements with an atomic counter also works, in an order that can change between runs.

## Sort with a radix sort

Adinets and Merrill count radix sorts as the fastest GPU sorts for numeric keys. A least-significant-digit radix sort makes one pass per digit, starting from the lowest; Adinets and Merrill's digits are 8 bits wide, 256 bins, where Nvidia's library had used 7. Each pass is stable, keeping keys with equal digits in their order, so after four passes 32-bit keys are sorted. Adinets and Merrill describe the usual design's three steps per pass:

1. Each workgroup counts its tile's digits into a histogram (next section).
2. A scan of all the counts, laid out digit by digit and tile by tile within each digit, gives every workgroup its starting offset in every digit's bin.
3. Each workgroup reads its tile again and writes each key to its digit's offset plus the number of keys with that digit before it in the tile, from a scan within the workgroup.

That is about 3n memory operations per pass. Their Onesweep sort counts the digits at every position in one pass up front, then handles each position in a single sweep that finds each workgroup's offsets with decoupled look-back: about 2n per pass, and, for large arrays on an A100, 1.4 to 1.6 times as fast as the radix sort Nvidia's library had before, into which it has since been integrated. It inherits the forward-progress problem above.

## Count with atomics

WGSL has atomics only for `atomic<u32>` and `atomic<i32>`, in workgroup memory or in a storage buffer (GPU memory that shaders can write) declared `read_write`. The optional `atomic-vec2u-min-max` feature adds a 64-bit `atomic<vec2<u32>>`, in storage buffers only, with just `atomicStoreMin` and `atomicStoreMax`, which return nothing. There are no floating-point atomics. All are relaxed: they order nothing except other atomic operations on the same location, which suits counters, whose final value is all that matters.

A histogram is one counter per bin. Many invocations updating the same counter slow each other down, so each workgroup first counts its tile of 4,096 keys in workgroup memory, then adds each of its 256 counts to the global bins: at most 256 global atomic operations instead of 4,096. Onesweep's histogram pass works this way. `bins` must hold zeros when the dispatch starts: record `encoder.clearBuffer(bins)` first (the buffer then needs `COPY_DST`), or each run adds to the last one's counts.

```wgsl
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
```

## Scatter the keys in order

`planSort` below completes the sort from the histogram and the scan. Its step 1, `countDigits`, is the histogram above with two changes: it counts the 8-bit digit that starts at bit `shift`, and each tile stores its counts at `counts[digit * tiles + tile]`, the layout of step 2, instead of adding them into shared bins. Every pass overwrites every count, so `counts`, unlike `bins`, needs no clearing. Step 2 is `planScan`. In step 3, `scatter`, each workgroup reads its tile in 16 rounds of 256 keys, in their original order. Each invocation sets its own bit in a 256-bit mask kept for its key's digit; the set bits below its own bit are the round's earlier keys with that digit. A key's place is its tile's offset for the digit, from the scan, plus the tile's earlier keys with that digit, so keys with equal digits keep their order. Each key carries a 32-bit value, such as its original index. Added to the scan program above:

```js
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
```

Run at nine sizes from 1 to 1,000,000 keys, with long runs of equal keys, it put keys and values in exactly the order of a stable sort on the CPU. Call `planSort` once and keep the dispatches it returns, 20 for a million keys; `encodeDispatches` records them each time the keys change. Each key is written straight to its place; Onesweep first gathers each tile's keys by digit in workgroup memory, so that neighbouring invocations write [neighbouring addresses](/wiki/gpu/execution-model#the-memory-hierarchy).

## Libraries

In December 2026 the search for this page found no maintained npm package of these primitives for plain WebGPU. `webgpu-radix-sort` was last published to npm in June 2024. TypeGPU's `@typegpu/algorithm`, whose radix sort and scan record into ordinary WebGPU command encoders, is developed in TypeGPU's repository but not published to npm. Use the programs on this page, which need nothing but WebGPU. The exception is keys that are not unsigned integers: `@typegpu/algorithm` also sorts `i32` and `f32` keys in their natural order, but it works on TypeGPU's own buffers, and since it is unpublished, it has to be copied from the repository at a fixed commit.

## Related

- [Run a computation with WebGPU](/wiki/gpu/webgpu/compute-shader): buffers, bind groups and reading results back.
- [The GPU execution model](/wiki/gpu/execution-model): why workgroups and subgroups exist, and where a barrier may go.
- [WGSL](/wiki/gpu/webgpu/wgsl): the shading language these shaders are written in.
- [Moving computation onto the GPU](/wiki/gpu/compute): which work belongs on the GPU at all.
- [Data transfer](/wiki/gpu/compute/data-transfer): getting the array onto the GPU and the result back.
- [GPU-driven rendering](/wiki/gpu/compute/gpu-driven-rendering): compaction and counts feeding indirect draws.
- [Computing with WebGL](/wiki/gpu/webgl/gpgpu): the same kind of work without compute shaders, through textures and transform feedback.

## Sources

- W3C, [WebGPU Shading Language](https://www.w3.org/TR/WGSL/), Candidate Recommendation Draft, 28 November 2026: workgroups and their scheduling (§15.3), subgroups (§15.5), uniformity (§15.2), floating-point accuracy and reassociation (§15.7.4, §15.7.5), atomic types and functions (§6.2.8, §17.8), `countOneBits` (§17.5.14), barriers (§17.11), subgroup functions (§17.12). Read 2026-12-20.
- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), Candidate Recommendation Draft, 16 November 2026: default limits (§3.6.2), `clearBuffer()` (§13.4), the `subgroups` feature (§25.18). Read 2026-12-20.
- GPU for the Web Working Group, [Subgroups proposal](https://github.com/gpuweb/gpuweb/blob/main/proposals/subgroups.md), read 2026-12-20.
- D. Merrill and M. Garland, [Single-pass Parallel Prefix Scan with Decoupled Look-back](https://research.nvidia.com/publication/2016-03_single-pass-parallel-prefix-scan-decoupled-look-back), Nvidia technical report, March 2016; read 2026-12-20.
- R. Levien, [Prefix sum on portable compute shaders](https://raphlinus.github.io/gpu/2021/11/17/prefix-sum-portable.html), 17 November 2021; read 2026-12-20.
- T. Smith, R. Levien and J. D. Owens, [Decoupled Fallback: A Portable Single-Pass GPU Scan](https://doi.org/10.1145/3694906.3743326), 37th ACM Symposium on Parallelism in Algorithms and Architectures, 2025; abstract read 2026-12-20, full text in the authors' LaTeX source, [Decoupled-Fallback-Paper](https://github.com/b0nes164/Decoupled-Fallback-Paper), read 2026-12-20.
- A. Adinets and D. Merrill, [Onesweep: A Faster Least Significant Digit Radix Sort for GPUs](https://arxiv.org/abs/2206.01784), arXiv, June 2022; read 2026-12-20.
- [TypeGPU `@typegpu/algorithm` README](https://github.com/software-mansion/TypeGPU/tree/main/packages/typegpu-algorithm) and [`webgpu-radix-sort` on npm](https://www.npmjs.com/package/webgpu-radix-sort), read 2026-12-20.
- This wiki's runs of the samples `compute-parallel-primitives-*.mjs` in the repository's `scripts/gpu-probe/`, 20 December 2026, on two software adapters.
