---
title: "Moving data between CPU and GPU"
weight: 10
---

Upload with `device.queue.writeBuffer` and `device.queue.writeTexture`, and give a new buffer its first contents with `mappedAtCreation: true`. Bring images and canvases into textures with `device.queue.copyExternalImageToTexture`, and video with `device.importExternalTexture`, which can skip the copy. For results, the cheapest readback is none: leave them in GPU memory for the next pass, the next batch of GPU commands. When the CPU must see one, copy it into a buffer created with `GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST` and call `mapAsync` on it without making the frame loop wait; a small pool of such buffers lets a frame start a readback whenever one is free and use the value when it arrives, and a frame that finds them all busy skips its readback.

## What each upload path copies

A GPU buffer is not JavaScript memory. In the worst case the WebGPU specification describes, data crosses through shared memory into the browser's [GPU process](/wiki/gpu/security#the-gpu-process), where the driver runs, may be copied into staging memory the driver can see, and may be copied again into GPU memory. Implementations skip the steps their process layout and the hardware let them skip.

| Path | Use it for | What gets copied |
| --- | --- | --- |
| `writeBuffer`, `writeTexture` | Data already in a typed array; per-frame updates | Copied out of the array during the call, so the array can be reused at once; usually staged by the browser, then copied in by the GPU in queue order |
| `mappedAtCreation: true` | A new buffer's initial contents, generated in place | Written straight into the buffer's mapping, saving the copy out of an array; moved to the GPU at `unmap()` |
| `copyExternalImageToTexture` | An `ImageBitmap`, image, canvas or video frame | A snapshot at the call, converted to the texture's color encoding; the texture needs `COPY_DST` and `RENDER_ATTACHMENT` usage |
| `importExternalTexture` | Video, frame after frame | Possibly nothing: an implementation can read a decoded frame already on the same GPU in place; shaders read it as a `texture_external` |

- **Start with `writeBuffer`.** The WebGPU explainer counts it as at least one copy more than mapping, but Brandon Jones, an editor of the specification, recommends it and `mappedAtCreation` as the defaults, and a ring of mapped staging buffers only once uploads prove a bottleneck.
- **Decode images first.** Fetch the file as a `Blob` and pass it to `createImageBitmap`, which decodes off the main thread; Jones warns that an `<img>` source can make the decode run synchronously during the copy.
- **Import video in the task that uses it.** An external texture imported from a `<video>` lasts only until the current task ends: the import queues a task that expires it, meant to run before any other JavaScript task. One imported from a `VideoFrame` lasts until the frame is closed. Import again each frame.

## Reading results back without waiting

A buffer the CPU can map for reading is allowed no usage besides `MAP_READ | COPY_DST`, so a result goes through a copy: a shader writes it to a storage buffer (one shaders can read and write), `copyBufferToBuffer` moves it to a readback buffer, and `mapAsync(GPUMapMode.READ)` hands that buffer's memory to JavaScript. The promise resolves only after the GPU has finished the queued work that uses the buffer, and until `unmap()` no submit (the call that hands recorded commands to the GPU) may use it.

A frame that awaits a readback therefore waits for the GPU to finish. The code below never waits. It comes from a compute-only copy of the particle simulation in [Moving computation onto the GPU](/wiki/gpu/compute) that also counts the particles below y = −0.5. The shader gains a second binding, `@group(0) @binding(1) var<storage, read_write> below: atomic<u32>;`, a counter that any number of invocations (parallel runs of the shader) can increment at once without losing a count. After the bounce it adds `if (p.pos.y < -0.5) { atomicAdd(&below, 1u); }`. The count lands in `stats`, a 4-byte buffer that the shader writes, `copyBufferToBuffer` reads and `clearBuffer` zeroes, so it needs all three usages:

```js
// The one number the CPU wants each frame, counted on the GPU.
const stats = device.createBuffer({
  size: 4,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
});
```

The compute pipeline's bind group puts the particles at binding 0 and `stats` at binding 1:

```js
const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module } });
const bindGroup = device.createBindGroup({
  layout: pipeline.getBindGroupLayout(0),
  entries: [
    { binding: 0, resource: { buffer: particles } },
    { binding: 1, resource: { buffer: stats } },
  ],
});
```

Each frame zeroes the count, runs the compute pass and, when a readback buffer is free, copies the count into it:

```js
// Readback buffers that are free to receive a copy. With three, up to three
// readbacks can be in flight; when all are busy, a frame skips its readback.
const free = [];
for (let i = 0; i < 3; i++) {
  free.push(device.createBuffer({ size: 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }));
}

function frame() {
  const encoder = device.createCommandEncoder();
  encoder.clearBuffer(stats);
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bindGroup);
  pass.dispatchWorkgroups(Math.ceil(count / 64));
  pass.end();

  const readback = free.pop();
  if (readback) {
    encoder.copyBufferToBuffer(stats, 0, readback, 0, 4);
  }
  device.queue.submit([encoder.finish()]);

  // Map only after the submit: a buffer being mapped may not be used by a submit.
  if (readback) {
    readback.mapAsync(GPUMapMode.READ).then(() => {
      const below = new Uint32Array(readback.getMappedRange())[0];
      readback.unmap();
      free.push(readback);
      showCount(below);
    });
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

- `showCount` stands for whatever the page does with the number. The full simulation records its render pass after the compute pass, in the same encoder.
- A count arrives once the GPU has finished its frame. When readbacks fall behind, frames skip theirs instead of stalling.
- The specification does not promise that maps of different buffers resolve in the order requested; tag each value with its frame if order matters.
- To read part of a large buffer, pass `mapAsync` an offset and size; where the browser has to copy mapped data between processes, it then copies only that range.

## Alignment rules for copies

| Operation | Must be a multiple of |
| --- | --- |
| `writeBuffer` | 4 bytes, for the size and the buffer offset |
| `copyBufferToBuffer` | 4 bytes, for the size and both offsets |
| `mapAsync`, `getMappedRange` | 8 bytes for the offset, 4 for the size |
| `createBuffer` with `mappedAtCreation` | 4 bytes, for the size |
| `copyBufferToTexture`, `copyTextureToBuffer` | 256 bytes for `bytesPerRow`; the format's block size (4 bytes for `rgba8unorm`) for the offset |
| `writeTexture` | No rule for `bytesPerRow` |

Reading back a texture whose rows are not a multiple of 256 bytes therefore takes padded rows. A 100-pixel-wide `rgba8unorm` texture has 400-byte rows; in the buffer each starts 512 bytes after the last, and the CPU strips the padding:

```js
// Read a texture back whose rows are not a multiple of 256 bytes: copy it into a
// buffer with padded rows, then strip the padding on the CPU.
const adapter = await navigator.gpu.requestAdapter();
const device = await adapter.requestDevice();

const width = 100;
const height = 3;
const texture = device.createTexture({
  size: [width, height],
  format: 'rgba8unorm',
  usage: GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
});
const pixels = new Uint8Array(width * height * 4).map((_, i) => i % 251);
// writeTexture takes rows of any length: here 400 bytes.
device.queue.writeTexture({ texture }, pixels, { bytesPerRow: width * 4 }, [width, height]);

// A copy between a texture and a buffer starts each row at a multiple of 256 bytes.
const bytesPerRow = Math.ceil((width * 4) / 256) * 256;
const readback = device.createBuffer({
  size: bytesPerRow * height,
  usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
});
const encoder = device.createCommandEncoder();
encoder.copyTextureToBuffer({ texture }, { buffer: readback, bytesPerRow }, [width, height]);
device.queue.submit([encoder.finish()]);

// A one-off readback, outside any frame loop, can simply wait for the map.
await readback.mapAsync(GPUMapMode.READ);
const padded = new Uint8Array(readback.getMappedRange());
const result = new Uint8Array(width * height * 4);
for (let y = 0; y < height; y++) {
  result.set(padded.subarray(y * bytesPerRow, y * bytesPerRow + width * 4), y * width * 4);
}
readback.unmap();
```

## Integrated and discrete GPUs

A discrete GPU has memory of its own, and data crosses the bus between it and the CPU. An integrated GPU uses the CPU's memory, but its buffers still have to be mapped before the CPU can see them, for reasons that include the CPU and GPU caching that memory separately. WebGPU treats every device as if the two memories were separate and leaves it to the implementation to skip copies where they are not, so the code is the same either way.

## In WebGL

WebGL uploads with `bufferSubData` and `texSubImage2D`. Its `readPixels` into an array is a stall: the WebGL 2 specification says it blocks until all earlier rendering into the framebuffer has finished, and adds a round trip to another process in multi-process browsers. The non-blocking form, in WebGL 2, reads into a pixel buffer object (a buffer bound to `PIXEL_PACK_BUFFER`), inserts a fence (a marker the GPU signals once it gets there) with `fenceSync`, polls it with `clientWaitSync` and a zero timeout, and calls `getBufferSubData` once it has signalled. A fence never signals during the task that created it, so the data arrives in a later task at the earliest; [Computing with WebGL](/wiki/gpu/webgl/gpgpu#reading-the-results-back) has the code.

## Pitfalls

Worst first.

1. **Reading a mapped range after `unmap()`.** Unmapping detaches the `ArrayBuffer`: a typed array on it then has length 0 and reads `undefined`, with no error. Copy out what you need, with `slice()`, before unmapping.
2. **Submitting work that uses a buffer while it is mapped or being mapped.** The specification requires a mapped buffer to be unmapped before work that uses it is submitted. If a bind group holds one, the whole submit fails with a validation error and nothing in it runs, compute and render passes included. Nothing is thrown: the error goes to an open [error scope](/wiki/gpu/webgpu/debugging#how-webgpu-reports-errors) or, outside every scope, to the device's `uncapturederror` event and the console. Chrome also fails a submit whose copy commands use such a buffer. That is the readback case: calling `mapAsync` before the submit that copies into the buffer, or forgetting `unmap()`. Every such submit then fails, and the next `mapAsync` on the buffer rejects.
3. **Using an external texture after it has expired.** A submit whose bind groups (the resources bound to a shader) hold an expired `GPUExternalTexture` fails validation the same way.
4. **Awaiting a readback every frame.** The CPU waits for the GPU to finish each frame before recording the next, so the two take turns instead of overlapping.
5. **Unaligned sizes and rows.** A `writeBuffer` whose size is not a multiple of 4 throws an `OperationError`. A `copyTextureToBuffer` with a `bytesPerRow` of 400 is a validation error, and the command buffer holding it fails at submit.

## Related

- [Moving computation onto the GPU](/wiki/gpu/compute): which work belongs on the GPU, and the particle simulation this page extends.
- [Running a compute shader with WebGPU](/wiki/gpu/webgpu/compute-shader): a first compute pass and its readback, step by step.
- [WebGPU best practices](/wiki/gpu/webgpu/best-practices) and [WebGL best practices](/wiki/gpu/webgl/best-practices).
- [GPU-driven rendering](/wiki/gpu/compute/gpu-driven-rendering): culling and draw arguments computed on the GPU, so they never need reading back.

## Sources

- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), Candidate Recommendation Draft of 16 November 2026, fetched 20 December 2026: § 3.4.2 Memory Model, § 3.10.2 Automatic Expiry Task Source, § 5 Buffers, § 6.4 GPUExternalTexture, § 11.2 Texel Copies, § 13.4 Buffer Copy Commands, § 13.5 Texel Copy Commands, § 19.2 GPUQueue
- GPU for the Web Community Group, [WebGPU Explainer](https://gpuweb.github.io/gpuweb/explainer/), draft of 18 December 2026, fetched 20 December 2026: § 2.2 Memory Visibility with GPUs and GPU Processes, § 3.5 Buffer Mapping, § 3.9 Image, Video, and Canvas input
- B. Jones, [WebGPU Buffer Uploads](https://toji.dev/webgpu-best-practices/buffer-uploads), toji.dev, last updated 3 February 2023, fetched 20 December 2026
- B. Jones, [WebGPU img, canvas, and video texture best practices](https://toji.dev/webgpu-best-practices/img-textures), toji.dev, last updated 8 April 2026, fetched 20 December 2026
- webgpufundamentals.org, [WebGPU Copying Data](https://webgpufundamentals.org/webgpu/lessons/webgpu-copying-data.html), fetched 20 December 2026
- Khronos, [WebGL 2.0 Specification](https://registry.khronos.org/webgl/specs/latest/2.0/), editor's draft of 30 June 2026, fetched 20 December 2026: `getBufferSubData`, reading back pixels, `clientWaitSync`, fences
- MDN, [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices), fetched 20 December 2026: non-blocking async data readback
