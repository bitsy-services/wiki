---
title: "How a GPU runs code"
weight: 10
---

A GPU runs a shader, a function written for it, as many invocations at once: one per vertex, pixel or work item. The hardware groups the invocations into subgroups of a fixed width, 32 on Nvidia and Apple GPUs, and executes each subgroup in lockstep: one instruction at a time, carried out by every lane (one slot per invocation). Each core of the GPU (Nvidia calls it a streaming multiprocessor) keeps many subgroups resident, and when one waits for memory, which can take hundreds of clock cycles, the core issues instructions from another. A CPU core instead hides that wait within one thread, with large caches and [out-of-order execution](/wiki/cs/speculative-execution/out-of-order-execution); Nvidia's GPU cores issue instructions in order and do not predict branches. So a GPU is fast at work that splits into many independent items running the same steps over neighbouring data, and slow at work that is serial, branches differently from item to item, chases pointers, or is too small to keep thousands of invocations in flight.

## Workgroups and subgroups

A compute dispatch, `dispatchWorkgroups(x, y, z)` in WebGPU, launches a grid of workgroups, and each workgroup runs one invocation per point of the shape the shader declares with `@workgroup_size`. Invocations in one workgroup run concurrently, share the variables declared `var<workgroup>`, and can wait for one another at `workgroupBarrier()`. Separate workgroups may run together or one after another, in any order, so one must never wait for another. By default a workgroup holds at most 256 invocations and 16,384 bytes (16 KiB) of workgroup variables; more needs an adapter that offers it and a request in `requiredLimits`.

A subgroup is what the hardware executes. The WebGPU Shading Language (WGSL) specification defines it as a set of invocations that run concurrently and "can efficiently share data and collectively compute results". In a compute shader each subgroup lies within one workgroup, and the device's shader compiler picks its size. Vertex and fragment shaders run on the same hardware in the same way, in WebGL as in WebGPU; only compute shaders, which [WebGL lacks](/wiki/gpu/webgl/gpgpu), have workgroups.

## How wide a subgroup is

| Hardware | Vendor's name for a subgroup | Width |
| --- | --- | --- |
| Nvidia | warp | 32 |
| AMD | wavefront | 64 on older generations; 32 or 64 on RDNA, chosen per shader by the compiler |
| Apple | simdgroup | 32 |
| Intel Xe | sub-group | 8, 16 or 32, depending on the generation |
| Arm Mali, Valhall generation | warp | 16 |

WGSL allows any power of two from 4 to 128. With the optional `subgroups` feature ([where it is available](/wiki/gpu/webgpu#status)), the adapter reports `adapter.info.subgroupMinSize` and `subgroupMaxSize`, and a shader that declares `enable subgroups;` reads its own size from `@builtin(subgroup_size)`; without the feature, the two attributes report 4 and 128. A second optional feature, `subgroup-size-control`, lets a compute shader request a size.

A workgroup size that is not a multiple of the width leaves lanes idle in its last subgroup. Nvidia advises multiples of 32 and AMD multiples of 64, which suits every width in the table.

## Divergence

When the lanes of a subgroup take different sides of a branch, the subgroup has diverged. It runs every path that any lane takes, one after another, with the other lanes switched off. An `if`/`else` that splits a subgroup costs both sides; one that every lane of a subgroup takes the same way costs one side, whatever other subgroups do. Registers are allocated for the most demanding path, so, as AMD's occupancy guide notes, a heavy branch that never runs still limits how many subgroups fit on a core.

WGSL makes one consequence a rule. A `workgroupBarrier()` that only some invocations of a workgroup reach can hang the shader, so the compiler rejects a shader unless it can prove that every invocation reaches each barrier: a barrier inside a branch on the invocation's index fails shader creation, and the same barrier after the branch compiles.

## Latency hiding and occupancy

A subgroup's registers and program counter stay on the chip for its whole life, so switching between subgroups costs nothing, and each cycle the scheduler picks one that is ready. Hiding hundreds of cycles of memory latency therefore takes enough other subgroups with arithmetic to do. The fraction of a core's subgroup slots in use is its occupancy, and three limits cap it:

- **Registers**, split among the resident subgroups. An Nvidia core with 65,536 32-bit registers and room for 2,048 invocations is full only if each invocation needs at most 32.
- **Workgroup memory**, allocated per workgroup. Workgroups using 100 KiB each fit two to an Nvidia core that has 233,472 bytes.
- **Workgroups per core.** An Nvidia core that holds at most 32 workgroups and 2,048 invocations stays half empty when each workgroup has 32 invocations.

Occupancy pays only while waiting is the bottleneck: Nvidia notes "a point above which additional occupancy does not improve performance". It also takes enough work. AMD's Radeon RX 7900 XTX has 192 units that hold 16 subgroups each, so a dispatch of fewer than 3,072 subgroups, about 98,000 invocations at a width of 32, cannot fill it.

## The memory hierarchy

| Level | In WGSL | Shared by | What it costs |
| --- | --- | --- | --- |
| Registers | `let` and `var` inside a function | one invocation | nothing extra to read; Nvidia allows at most 255 per invocation |
| Workgroup memory | `var<workgroup>` | one workgroup | on the chip; 16 KiB per workgroup guaranteed by WebGPU, up to 228 KiB per core on Nvidia's Hopper GPUs, in the same storage as the first-level cache |
| Caches | none: automatic | first level per core, second level per GPU | |
| GPU memory | `var<storage>`, `var<uniform>`, textures | every invocation | hundreds of clock cycles for an access the caches miss |

On Nvidia GPUs, a function's array that is large, or indexed by a value known only at run time, is likely to live in GPU memory instead. And memory serves a subgroup in whole transactions, 32 bytes each on current Nvidia GPUs: 32 lanes reading 32 consecutive 4-byte floats need four, while 32 scattered reads can need 32. Neighbouring invocations should read neighbouring addresses, which is called coalesced access.

## Bandwidth versus arithmetic

The roofline model of Samuel Williams, Andrew Waterman and David Patterson (2009) bounds the speed of a shader with two roofs:

```text
attainable operations per second = min(peak arithmetic rate,
                                       memory bandwidth × operational intensity)
```

Operational intensity, the authors' variant of arithmetic intensity, is the number of floating-point operations per byte of traffic between the caches and memory. Below the ridge point, where the two roofs meet, memory sets the speed, not arithmetic.

AMD lists the Radeon RX 7900 XTX at 61.4 trillion 32-bit floating-point operations per second and up to 960 GB/s, a ridge point of 64 operations per byte. Adding two large arrays of floats does one addition per 12 bytes moved (two reads and a write), so it tops out at 80 billion additions per second, 0.13 percent of the peak. Most element-wise work is bound the same way, and so is a language model generating one token at a time, which [reads every weight for each token](/wiki/ai/llm/training-vs-inference-parallelism).

A memory-bound shader gets faster by moving fewer bytes per operation. Fusing two element-wise passes into one shader keeps the intermediate array out of memory, and staging reused data in workgroup memory lets a workgroup load each value once. Nvidia says the gain in its tiled matrix multiply "is not due to improved coalescing ... but to avoiding redundant transfers from global memory."

## Integrated and discrete GPUs

A discrete GPU has its own memory and reaches the CPU's over a bus: Nvidia's guide gives a peak of 898 GB/s between a Tesla V100 and its memory against 16 GB/s across a PCIe 3.0 x16 link. An integrated GPU, such as Apple's, shares the CPU's memory. WebGPU code is the same for both, but on a discrete GPU every upload and readback crosses the bus. Hence Nvidia's advice to minimize transfers "even if that means running kernels on the GPU that do not demonstrate any speedup compared with running them on the host CPU." [Moving data between CPU and GPU](/wiki/gpu/compute/data-transfer) covers the mechanics.

## What fits

Work fits a GPU when it has tens of thousands of independent items or more, when neighbouring items take the same branches and read neighbouring memory, and when its data can stay in GPU memory from one pass to the next. It fits badly when each step needs the previous result, when items branch differently, when each load waits for an address the previous load returned, or when the job is small. [Moving computation onto the GPU](/wiki/gpu/compute) turns this into a recipe, and [parallel primitives](/wiki/gpu/compute/parallel-primitives) shows how sums and sorts, which look serial, run in parallel.

## Related

- [The rendering pipeline](/wiki/gpu/rendering-pipeline): where vertex and fragment invocations come from.
- [Running a compute shader](/wiki/gpu/webgpu/compute-shader): workgroups and dispatches in a complete program.
- [WGSL](/wiki/gpu/webgpu/wgsl): the shading language, its address spaces and built-in values.
- [Moving computation onto the GPU](/wiki/gpu/compute): which work to move, and how.
- [Out-of-order execution](/wiki/cs/speculative-execution/out-of-order-execution): how a CPU core hides latency within one thread.
- [Training vs inference parallelism](/wiki/ai/llm/training-vs-inference-parallelism): one workload on each side of the ridge point.

## Sources

- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), Candidate Recommendation Draft of 16 November 2026, fetched 20 December 2026: § 3.6.2 Limits, § 3.6.2.4 `GPUAdapterInfo`, § 23.1 Computing, § 25.18 `"subgroups"`, § 25.23 `"subgroup-size-control"`
- W3C, [WebGPU Shading Language](https://www.w3.org/TR/WGSL/), Candidate Recommendation Draft of 28 November 2026, fetched 20 December 2026: § 12.14 `subgroup_size`, § 15.2 Uniformity, § 15.3 Compute Shaders and Workgroups, § 15.5 Subgroups
- Nvidia, [CUDA Programming Guide](https://docs.nvidia.com/cuda/cuda-programming-guide/), v13.5, last updated 31 October 2026, fetched 20 December 2026: § 1.2.2.2, § 1.2.3.3.1, § 2.3.3, § 2.3.7, § 3.2.2 and § 5.1
- Nvidia, [CUDA C++ Best Practices Guide](https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/index.html), release 13.5, last updated 3 December 2026, fetched 20 December 2026: data transfer between host and device, coalesced access, shared memory, occupancy
- F. Guthmann (AMD), [Occupancy explained](https://gpuopen.com/learn/occupancy-explained/), GPUOpen, 20 December 2023, updated 26 June 2024, fetched 20 December 2026
- AMD, [RDNA performance guide](https://gpuopen.com/learn/rdna-performance-guide/), GPUOpen, 22 March 2023, fetched 20 December 2026
- AMD, [Hardware implementation](https://rocm.docs.amd.com/projects/HIP/en/latest/understand/hardware_implementation.html), ROCm documentation, version 7.17.0, fetched 20 December 2026
- AMD, [Radeon RX 7900 XTX specifications](https://www.amd.com/en/products/graphics/desktops/radeon/7000-series/amd-radeon-rx-7900xtx.html), fetched 20 December 2026
- Apple, [Scale compute workloads across Apple GPUs](https://developer.apple.com/videos/play/wwdc2022/10159/), session 10159 of the 2022 Worldwide Developers Conference, transcript fetched 20 December 2026
- Apple, [Choosing a resource storage mode for Apple GPUs](https://developer.apple.com/documentation/metal/choosing-a-resource-storage-mode-for-apple-gpus), fetched 20 December 2026
- Intel, [Intel Xe GPU Architecture](https://www.intel.com/content/www/us/en/docs/oneapi/optimization-guide-gpu/2025-2/intel-xe-gpu-architecture.html), oneAPI GPU Optimization Guide 2025.2, fetched 20 December 2026
- Arm, [Mali GPU reference sheet](https://documentation-service.arm.com/static/620e22c90ca305732a3a5dd0), Mali-T720 to Mali-G310, 2022, fetched 20 December 2026
- S. Williams, A. Waterman & D. Patterson, [Roofline: An Insightful Visual Performance Model for Multicore Architectures](https://doi.org/10.1145/1498765.1498785), *Communications of the ACM* 52(4), 65–76 (2009), read in the authors' [Berkeley technical report](https://www2.eecs.berkeley.edu/Pubs/TechRpts/2008/EECS-2008-134.pdf) of 17 October 2008
- This wiki's run of `scripts/gpu-probe/samples/execution-model-probe.mjs` under Dawn, 20 December 2026: the barrier rule
