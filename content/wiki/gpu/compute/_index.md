---
title: "Moving computation onto the GPU"
weight: 60
bookCollapseSection: true
---

Work belongs on the GPU when two things hold: it applies the same operation to many independent elements, enough of them to pay the fixed cost of launching the work; and either each element carries enough arithmetic to pay for moving it, or the data is already in GPU memory and the next step uses the results there. To move as much as possible there, upload the data once, run every stage as a GPU pass (a batch of compute or render commands) that reads the buffers the previous pass wrote, and read back only what the CPU has to see, rarely and without waiting for it. Each frame, the CPU then only records commands and submits them.

## What each trip costs

Three costs decide whether a job pays for the move. Their sizes depend on the GPU, the CPU, the bus between them and the browser, so there is no portable break-even point: [measure on the hardware you target](/wiki/gpu/webgpu/debugging#timestamp-queries).

- **Every command has a fixed CPU cost.** Brandon Jones, a Google engineer and editor of the WebGPU specification, describes the path in Chrome: each call goes from JavaScript into C++ and on to the browser's [GPU process](/wiki/gpu/security#the-gpu-process) (the separate process that holds the GPU driver), where it is decoded, validated and translated into the system's native GPU API for the driver; nothing reaches the GPU until the commands are submitted. The path is the same for every command, so the cost is per call, not per element.
- **Moving data costs bandwidth and latency.** A discrete GPU has its own memory; Nvidia's CUDA guide gives a peak theoretical bandwidth of 898 GB/s between a Tesla V100 and that memory, against 16 GB/s across the bus to the CPU, a 16-lane PCI Express 3.0 link (PCIe x16 Gen3). In a browser, data may also pass through the GPU process and a staging copy on the way, as the WebGPU specification's memory model describes. The guide's test is the number of operations per element moved: adding two N×N matrices does N² additions for 3N² elements transferred, which in the guide's words "will not realize much performance benefit"; multiplying them does N³ multiply-adds on the same data, so the larger the matrices, the more the GPU gains.
- **Reading a result back stalls whoever waits.** In WebGPU the promise from `mapAsync`, which hands a buffer's memory to JavaScript, resolves only after the GPU has finished the queued work that uses the buffer. A frame loop that awaits it waits for the GPU every frame. WebGL's `readPixels` into an array blocks the calling thread outright.

## What fits and what does not

| Work | Fit | Why |
| --- | --- | --- |
| The same operation on many independent elements: particles, pixels, matrix products, a key search | Good | No element waits for another, so the GPU can run as many at once as it has room for, provided the data is already in GPU memory or each element carries enough arithmetic to pay for moving it. [Vanity-address mining](/wiki/economics/defi/blockchain/vanity-addresses#cpu-vs-gpu) is one: every candidate key is tried independently |
| Serial dependencies, where each step needs the previous result | Poor | One invocation (one run of a shader, a GPU program) has to do it alone, and one invocation is slow: a webgpufundamentals.org lesson ported a histogram loop line for line into a single invocation, which ran about 30 times slower than the JavaScript on the author's machine. Some such work has a [parallel form](/wiki/gpu/compute/parallel-primitives), a running sum among it |
| Branches that send neighbouring elements different ways | Poor | The hardware runs invocations in subgroups that share one instruction stream (32 wide on Nvidia, which calls them warps), so when invocations in a subgroup take different branches, the paths run one after the other; see [how a GPU runs code](/wiki/gpu/execution-model) |
| Pointer chasing with few independent walks: one linked list, one tree walked node by node | Poor | Each load needs the previous one's result, an uncached load from GPU memory takes hundreds of clock cycles by Nvidia's count, and the GPU hides that wait only by running other invocations, so it needs thousands of walks at once. Nvidia's guide adds that scattered addresses run at low efficiency on any processor, though GPUs cope with them better than CPUs |
| Small inputs | Poor | The fixed costs above dominate, and a GPU is built to keep thousands of invocations in flight, so a few workgroups (groups of invocations that run together) leave most of it idle |
| 64-bit floating point | Not available | WGSL (WebGPU Shading Language) computes in `f32` (32-bit) and, behind the optional `shader-f16` feature, `f16` (16-bit); its one 64-bit floating-point type, `AbstractFloat`, exists only for constants evaluated when the shader is created |

Language models show what moving work from the second row to the first is worth: in training, the transformer, the architecture behind today's language models, [replaced a chain of steps with arithmetic that can all happen at once](/wiki/ai/llm/why-scale-worked); generating text is still done one token at a time.

## A particle simulation that never leaves the GPU

The program below draws 10,000 falling, bouncing particles whose positions and velocities live in one buffer. Each frame a compute pass runs a compute shader, a GPU program that calculates rather than draws, once per particle to advance it, and a render pass draws the particles from the same buffer; after the upload the CPU never touches a particle, and nothing is read back.

```html
<!doctype html>
<canvas width="512" height="512"></canvas>
<script type="module">
const count = 10000;
const adapter = await navigator.gpu.requestAdapter();
const device = await adapter.requestDevice();
const context = document.querySelector('canvas').getContext('webgpu');
const format = navigator.gpu.getPreferredCanvasFormat();
context.configure({ device, format });

// One buffer holds every particle: position (x, y) and velocity (x, y), 16 bytes each.
// The compute pass reads and writes it as storage; the render pass reads it as vertices.
const particles = device.createBuffer({
  size: count * 16,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.VERTEX,
  mappedAtCreation: true,
});
const init = new Float32Array(particles.getMappedRange());
for (let i = 0; i < count; i++) {
  init.set([Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() - 0.5, Math.random() - 0.5], i * 4);
}
particles.unmap();

const module = device.createShaderModule({
  code: /* wgsl */ `
    struct Particle { pos: vec2f, vel: vec2f }
    @group(0) @binding(0) var<storage, read_write> particles: array<Particle>;

    const dt = 1.0 / 60.0;
    const gravity = vec2f(0.0, -1.0);

    @compute @workgroup_size(64)
    fn step(@builtin(global_invocation_id) id: vec3u) {
      let i = id.x;
      if (i >= arrayLength(&particles)) { return; }
      var p = particles[i];
      p.vel += gravity * dt;
      p.pos += p.vel * dt;
      // Bounce off the edges of the canvas, which run from -1 to 1.
      if (abs(p.pos.x) > 1.0) { p.pos.x = sign(p.pos.x); p.vel.x = -p.vel.x; }
      if (abs(p.pos.y) > 1.0) { p.pos.y = sign(p.pos.y); p.vel.y = -p.vel.y; }
      particles[i] = p;
    }

    // Each particle is drawn as a small square: four corners in a triangle strip.
    @vertex
    fn vs(@builtin(vertex_index) corner: u32, @location(0) pos: vec2f) -> @builtin(position) vec4f {
      let offsets = array(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(1, 1));
      return vec4f(pos + offsets[corner] * 0.005, 0, 1);
    }

    @fragment
    fn fs() -> @location(0) vec4f {
      return vec4f(1, 0.6, 0.1, 1);
    }`,
});

const stepPipeline = device.createComputePipeline({
  layout: 'auto',
  compute: { module, entryPoint: 'step' },
});
const stepBindGroup = device.createBindGroup({
  layout: stepPipeline.getBindGroupLayout(0),
  entries: [{ binding: 0, resource: { buffer: particles } }],
});
const drawPipeline = device.createRenderPipeline({
  layout: 'auto',
  vertex: {
    module,
    entryPoint: 'vs',
    buffers: [{
      arrayStride: 16,
      stepMode: 'instance',
      attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }],
    }],
  },
  fragment: { module, entryPoint: 'fs', targets: [{ format }] },
  primitive: { topology: 'triangle-strip' },
});

// Each frame records two passes and submits them; no particle data moves.
function frame() {
  const encoder = device.createCommandEncoder();

  const compute = encoder.beginComputePass();
  compute.setPipeline(stepPipeline);
  compute.setBindGroup(0, stepBindGroup);
  compute.dispatchWorkgroups(Math.ceil(count / 64));
  compute.end();

  const render = encoder.beginRenderPass({
    colorAttachments: [{
      view: context.getCurrentTexture().createView(),
      clearValue: { r: 0, g: 0, b: 0, a: 1 },
      loadOp: 'clear',
      storeOp: 'store',
    }],
  });
  render.setPipeline(drawPipeline);
  render.setVertexBuffer(0, particles);
  render.draw(4, count);
  render.end();

  device.queue.submit([encoder.finish()]);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
</script>
```

- **One buffer, two roles.** The usage flags `STORAGE | VERTEX` let the compute shader write the buffer and the render pass read it as vertex input, one entry per instance (per copy of the square drawn). The GPU runs the frame's commands in the order they were recorded, so the render pass reads what the compute pass wrote; the WebGPU API has no barrier call (a command that makes later work wait for earlier writes) to place between them.
- **The upload happens once,** through `mappedAtCreation`, which lets JavaScript fill a new buffer before the GPU first uses it; [Moving data between CPU and GPU](/wiki/gpu/compute/data-transfer) compares the ways in.
- **The dispatch covers every particle.** `dispatchWorkgroups`, the command that runs the compute shader, launches `Math.ceil(count / 64)` workgroups of 64 invocations, and the shader returns early past the end of the array.
- **Bindings.** `@group(0) @binding(0)` declares a slot in the shader; the bind group `stepBindGroup` fills it with `particles`, and `layout: 'auto'` derives the slots from the shader. `id.x`, the x component of the built-in `global_invocation_id`, is the invocation's index across the whole dispatch, here the particle's index. [Running a compute shader](/wiki/gpu/webgpu/compute-shader) builds these up step by step.
- **The time step is fixed** at 1/60 s, while `requestAnimationFrame` follows the display's refresh rate, so a 120 Hz display doubles the speed; writing the elapsed time into a uniform buffer (a small buffer of shader parameters) each frame would fix that.

## Keeping more of the work there

- **Chain passes through buffers.** Each stage reads what the previous one wrote. Nvidia's CUDA guide recommends keeping data on the GPU even when one step would run faster on the CPU, since a slower GPU step can still come out ahead by avoiding a transfer.
- **Let the GPU decide how much work to launch.** `dispatchWorkgroupsIndirect` reads its workgroup counts from a buffer, so a pass that filters or counts elements can set the size of the next dispatch without a round trip to JavaScript. A count above the device's `maxComputeWorkgroupsPerDimension` skips the dispatch without an error.
- **Let the GPU choose what to draw.** Culling (dropping objects the camera cannot see) and draw arguments computed in compute passes feed indirect draws; [GPU-driven rendering](/wiki/gpu/compute/gpu-driven-rendering) covers it.
- **Keep video processing on the GPU.** `importExternalTexture` hands shaders a video frame, and can do so without a copy when the decoded frame is already on the same GPU; compute and render passes can then process it and draw the result. webgpufundamentals.org's histogram lessons end that way: video in, histogram computed and drawn, nothing read back.

## Devices with only WebGL

WebGL has vertex shaders, which run once per vertex, and fragment shaders, which run once per pixel drawn, but no compute shaders, so computation is expressed as rendering: a fragment shader computes one array element per pixel of a texture it renders to, or, in WebGL 2, a vertex shader writes one record per vertex into a buffer through transform feedback. [Computing with WebGL](/wiki/gpu/webgl/gpgpu) shows how.

## In this section

[Moving data between CPU and GPU](/wiki/gpu/compute/data-transfer) comes first, since data has to reach the GPU before any pass can use it: the upload paths, reading results back without stalling, and the alignment rules for copies. [Reduce, scan and sort on the GPU](/wiki/gpu/compute/parallel-primitives) builds operations that look serial, such as a sum or a sort, from parallel steps; one of them, compaction, packs the elements that pass a test into a shorter array. [GPU-driven rendering](/wiki/gpu/compute/gpu-driven-rendering) comes next because it relies on compaction: its compute passes cull objects and pack the survivors into the list the draws read, moving culling and draw submission from the CPU to the GPU. [Machine learning in the browser](/wiki/gpu/compute/machine-learning) comes last, since running a neural network on the user's GPU from a web page mostly means choosing a runtime whose compute shaders are already written; the earlier pages apply when no runtime can load the model.

## Related

- [How a GPU runs code](/wiki/gpu/execution-model): workgroups, subgroups and why divergence and memory access patterns cost what they do.
- [Running a compute shader with WebGPU](/wiki/gpu/webgpu/compute-shader): the step-by-step guide to a first compute pass and readback.
- [WebGPU best practices](/wiki/gpu/webgpu/best-practices): what else makes WebGPU code fast.
- [Vanity addresses](/wiki/economics/defi/blockchain/vanity-addresses#cpu-vs-gpu): a key search, an embarrassingly parallel job, on CPUs and GPUs.
- [Why scale worked](/wiki/ai/llm/why-scale-worked): how arranging arithmetic to run at once paid off in language models.

## Sources

- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), Candidate Recommendation Draft of 16 November 2026, fetched 20 December 2026: § 3.4.2 Memory Model, § 5.2 Buffer Mapping, § 6.4 GPUExternalTexture, § 16.1.2 Dispatch, § 19.2 GPUQueue, § 25.11 "shader-f16"
- W3C, [WebGPU Shading Language](https://www.w3.org/TR/WGSL/), Candidate Recommendation Draft of 28 November 2026, fetched 20 December 2026: § 6.2 Plain Types, § 17.7 Texture Built-in Functions
- GPU for the Web Community Group, [WebGPU Explainer](https://gpuweb.github.io/gpuweb/explainer/), draft of 18 December 2026, fetched 20 December 2026: § 3.9 Image, Video, and Canvas input
- Khronos, [WebGL 2.0 Specification](https://registry.khronos.org/webgl/specs/latest/2.0/), editor's draft of 30 June 2026, fetched 20 December 2026: reading back pixels
- Nvidia, [CUDA C++ Best Practices Guide](https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/index.html), release 13.5, last updated 3 December 2026, fetched 20 December 2026
- B. Jones, [WebGPU Render Bundle best practices](https://toji.dev/webgpu-best-practices/render-bundles) and [WebGPU Indirect Draw best practices](https://toji.dev/webgpu-best-practices/indirect-draws), toji.dev, both last updated 22 January 2024, fetched 20 December 2026
- F. Beaufort, [From WebGL to WebGPU](https://developer.chrome.com/blog/from-webgl-to-webgpu), Chrome for Developers, last updated 16 September 2025, fetched 20 December 2026
- webgpufundamentals.org, [WebGPU Compute Shaders - Image Histogram](https://webgpufundamentals.org/webgpu/lessons/webgpu-compute-shaders-histogram.html) and [Part 2](https://webgpufundamentals.org/webgpu/lessons/webgpu-compute-shaders-histogram-part-2.html), fetched 20 December 2026
- webgl2fundamentals.org, [WebGL2 GPGPU](https://webgl2fundamentals.org/webgl/lessons/webgl-gpgpu.html), fetched 20 December 2026
- MDN, [Window: requestAnimationFrame() method](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame), fetched 20 December 2026
