---
title: "WebGPU best practices"
weight: 40
---

The rules that matter most for fast, robust WebGPU code:

- Create pipelines (compiled shaders) and bind groups (the resources a shader reads) once, at load time, compiling with `createRenderPipelineAsync()` and `createComputePipelineAsync()`.
- Upload with `queue.writeBuffer()` and `queue.writeTexture()`, and never wait inside a frame to map a buffer (open it to JavaScript) or to read results back.
- Group a shader's resources by how often they change, and pick each object's data out of one shared buffer with an offset per draw.
- Make fewer calls per frame: one call for many copies of a mesh (instancing), recorded draws replayed (render bundles), draw counts read from a GPU buffer (indirect draws).
- Start each render pass with `loadOp: 'clear'` unless it needs an earlier pass's output, and end with `storeOp: 'discard'` for textures nothing reads afterwards.
- Ship compressed textures.
- Request only the optional features and limits the code uses.
- Call `destroy()` on buffers and textures as soon as they are no longer needed.
- Plan for having no GPU, and for losing it.

## Create objects once, at load time

A pipeline bundles shaders, written in the [WebGPU Shading Language (WGSL)](/wiki/gpu/webgpu/wgsl), with the fixed settings they run under, and creating one compiles the shaders for the platform. `createRenderPipeline()` returns at once, but the specification warns that if compilation "takes a long time, this can incur a stall" anywhere up to the first `submit()` that uses the pipeline. The asynchronous versions resolve only "when the created pipeline is ready to be used without additional delay", and the specification prefers them "whenever possible".

A bind group is the set of buffers, textures and samplers (texture filtering settings) a shader reads, bound with one `setBindGroup()` call; its layout declares their types. It points at resources rather than copying them: "Bind groups do not create snapshots of the resources," in the words of Brandon Jones, one of the specification's editors. One created at load time stays correct while the app rewrites the buffers behind it, whereas creating them per frame allocates per frame; in Safari "creating a bind group also creates a new `MTLBuffer`" (Apple). To share a bind group between pipelines, declare its layout explicitly and build each pipeline's layout from it: one made by `layout: 'auto'` belongs to its own pipeline, and its bind groups work with no other.

## Upload with writeBuffer, and never wait inside a frame

`queue.writeBuffer()` copies an `ArrayBuffer` into a GPU buffer by whatever path the browser judges best, and `queue.writeTexture()` does the same for a texture. Jones calls `writeBuffer()` "always a safe fallback", and the preferred path for WebAssembly, which would otherwise copy out of its own memory first. Mapping, which gives JavaScript direct access to a buffer's memory, waits by design: `mapAsync()` resolves once the browser can "ensure the GPU finished using the GPUBuffer", so awaiting a mapping in the frame loop makes the CPU wait for the GPU every frame. A ring of staging buffers, typically two or three (Jones), avoids the wait: each is written while mapped, copied into the real buffer on the GPU, then mapped again. The ring is worth its complexity only when `writeBuffer()` shows up as the bottleneck.

Readbacks are the same: read results a frame or more later, or leave them on the GPU for the next pass ([moving data](/wiki/gpu/compute/data-transfer)). The cheapest upload is none: data a program can compute, like the positions in the section's [particle simulation](/wiki/gpu/compute#a-particle-simulation-that-never-leaves-the-gpu), can be generated and advanced in GPU memory by a [compute shader](/wiki/gpu/webgpu/compute-shader), a GPU program that runs outside drawing.

## Group resources by how often they change

A pipeline can use four bind groups by default (`maxBindGroups`). With data split by rate of change, per frame (camera, time) in group 0, per material in group 1, per object in group 2, each draw rebinds only the group that changed; Jones puts the least frequently changing group first, since "the underlying native APIs may have preferences".

For per-object data, one uniform buffer (read-only shader constants) holding every object's data can serve them all through a single bind group whose layout sets `hasDynamicOffset`, each draw passing its object's byte offset to `setBindGroup()`, as Apple's WebGPU engineers recommend. Each offset must be a multiple of `minUniformBufferOffsetAlignment`, 256 bytes unless the device asked for less, so each object's slot is padded to 256 bytes; an offset of 32 fails with `Dynamic Offset[0] (32) is not 256 byte aligned`. From a sample that draws three objects:

```wgsl
    struct Frame { scale: vec2f, offset: vec2f }
    struct Object { position: vec2f, size: f32, color: vec4f }
    @group(0) @binding(0) var<uniform> frame: Frame;
    @group(1) @binding(0) var<uniform> object: Object;
```

```js
// Once, at load time: layouts, the pipeline, buffers and bind groups.
const frameLayout = device.createBindGroupLayout({
  label: 'per-frame',
  entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: {} }],
});
const objectLayout = device.createBindGroupLayout({
  label: 'per-object',
  entries: [{
    binding: 0,
    visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
    buffer: { hasDynamicOffset: true },
  }],
});
const pipeline = await device.createRenderPipelineAsync({
  label: 'objects',
  layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, objectLayout] }),
  vertex: { module },
  fragment: { module, targets: [{ format }] },
  depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
});
// Each object's 32 bytes start at a multiple of the alignment (256 by default).
const stride = device.limits.minUniformBufferOffsetAlignment;
const objectData = new Float32Array(objects.length * stride / 4);

const frameBuffer = device.createBuffer({
  label: 'per-frame data',
  size: 16,
  usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
});
const objectBuffer = device.createBuffer({
  label: 'per-object data',
  size: objects.length * stride,
  usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
});
const frameGroup = device.createBindGroup({
  layout: frameLayout,
  entries: [{ binding: 0, resource: { buffer: frameBuffer } }],
});
const objectGroup = device.createBindGroup({
  layout: objectLayout,
  entries: [{ binding: 0, resource: { buffer: objectBuffer, size: 32 } }],
});
```

The per-object bind group binds one object's 32 bytes (`size: 32`), a window that each draw's offset moves; binding the whole buffer fails at the first non-zero offset. Each frame writes each buffer once and picks objects by offset:

```js
// Every frame: one write per buffer, then one setBindGroup() per object.
objects.forEach((o, i) => objectData.set([...o.position, o.size, 0, ...o.color], i * stride / 4));
device.queue.writeBuffer(frameBuffer, 0, new Float32Array([1, 1, 0, 0]));
device.queue.writeBuffer(objectBuffer, 0, objectData);
```

```js
pass.setPipeline(pipeline);
pass.setBindGroup(0, frameGroup);
for (let i = 0; i < objects.length; i++) {
  pass.setBindGroup(1, objectGroup, [i * stride]);
  pass.draw(3);
}
```

## Make fewer calls per frame

Every command costs CPU time before the GPU sees it. In Chrome a `draw()` goes from JavaScript into C++, crosses to a separate GPU process, is validated there and only then becomes a native API command (Jones). Three tools cut the calls:

- **Instancing** draws many copies of one mesh in one call, each copy reading its own data from a storage buffer (one shaders can index and write) by its `instance_index`. WebGPU Fundamentals recommends it for "hundreds or more of the same thing".
- **Render bundles** record draw commands once and replay them with `executeBundles()`; validation happens "once, when the bundle is created, instead of every time it runs" (Apple). A bundle pays off only when it runs more than once: one rebuilt and run once per frame may cost more than drawing directly. Each bundle must set its own pipeline and bind groups. Bundles cut CPU time only, so they do not speed up an app whose frames wait on the GPU.
- **Indirect draws** (`drawIndirect()`, `drawIndexedIndirect()`) read their vertex and instance counts from a buffer a compute shader can write, which is how culling, skipping what the camera cannot see, moves to the GPU ([GPU-driven rendering](/wiki/gpu/compute/gpu-driven-rendering)). Keep all indirect arguments in one buffer: Chrome validates indirect draws on the GPU, grouped by indirect buffer, and the current source of Dawn, Chrome's WebGPU engine, does so on Direct3D 12, Metal and Vulkan. In a scene Jones profiled on Direct3D 12, 412 draws in 412 buffers spent about 3 of the pass's 6 milliseconds on validation, and just over 10 µs in one buffer.

## Choose what each pass loads and stores

Many mobile GPUs, and Apple's, render the screen one tile at a time in on-chip memory ([the rendering pipeline](/wiki/gpu/rendering-pipeline#tile-based-gpus)). A render pass is a run of draws into the same attachments, the textures it draws into; its `loadOp` decides whether each attachment is read from memory into the tile at the start, and `storeOp` whether the tile is written back at the end. The specification: "On some GPU hardware (primarily mobile), `"clear"` is significantly cheaper because it avoids loading data from main memory into tile-local memory." Arm estimates the bandwidth of loading or storing an uncompressed attachment as width × height × bytes per pixel × frames per second; for a 1920 × 1080 target with 4 bytes per pixel at 60 frames per second that is about 498 million bytes, 475 MiB, a second.

Use `'clear'` unless the pass draws over an earlier pass's output, and `'discard'` for attachments nothing reads afterwards, which Apple calls "typically the correct action" for depth and stencil attachments (per-pixel distance and mask textures). A texture used only inside one pass can also carry `TRANSIENT_ATTACHMENT`, a hint the specification defines for textures "only used within a render pass"; it requires a `'clear'` load and a `'discard'` store, and no usage besides `RENDER_ATTACHMENT`:

```js
// A depth buffer that nothing reads after the pass.
const depth = device.createTexture({
  size: [canvas.width, canvas.height],
  format: 'depth24plus',
  usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TRANSIENT_ATTACHMENT,
});
```

```js
const pass = encoder.beginRenderPass({
  colorAttachments: [{
    view: context.getCurrentTexture().createView(),
    clearValue: [0.1, 0.1, 0.1, 1],
    loadOp: 'clear',
    storeOp: 'store',
  }],
  depthStencilAttachment: {
    view: depth.createView(),
    depthClearValue: 1,
    depthLoadOp: 'clear',
    depthStoreOp: 'discard',
  },
});
```

## Ship compressed textures

An uncompressed `rgba8unorm` texture spends 64 bytes on each 4 × 4 block of texels (texture pixels); `bc7-rgba-unorm` and `astc-4x4-unorm` store the same block in 16 bytes, and `bc1-rgba-unorm` in 8, and compressed textures also "upload faster" (Jones). The formats are optional features, but the specification guarantees every adapter one family: block compression (BC), or both ETC2 and Adaptive Scalable Texture Compression (ASTC). Ship each texture as one Basis Universal file, a format built to be transcoded, and transcode it at load time to whichever family `adapter.features` lists (`'texture-compression-bc'`, `'texture-compression-etc2'` or `'texture-compression-astc'`), requesting that feature.

## Request only what you use

Optional features and limits above the defaults exist only if `requestDevice()` asks for them. The specification notes that enabling a feature or a better limit "may have a performance impact", and that asking only for what is needed improves portability. A request the adapter cannot meet fails outright: an unsupported feature rejects with a `TypeError`, a limit beyond the adapter's with an `OperationError`. Read `adapter.features` and `adapter.limits` first, and keep a path for devices without them.

## Destroy what you no longer need

A buffer or texture holds its GPU memory until it is destroyed or garbage-collected, and collection can come late: the specification warns that a parent object, such as the device or a texture with views, may stay alive "until all child objects of that interface have also been garbage collected". `destroy()` releases it predictably, and is safe straight after the last `submit()` that uses the resource, because the browser reclaims the memory only "once all previously submitted operations using it are complete".

## Plan for no GPU and for losing it

`navigator.gpu` is missing outside secure contexts (pages served over HTTPS or from `localhost`) and in browsers without WebGPU, and `requestAdapter()`, which picks a GPU, may resolve to `null`, so an app's first lines choose a fallback. Later the device, the app's connection to that GPU, can be lost, to a driver crash, a reset after a long-running shader or a change of GPU, and everything made from it is gone. If nothing listens, the canvas goes black or freezes, or compute work stops. [Debugging WebGPU](/wiki/gpu/webgpu/debugging) has a handler that starts over with a new adapter and device.

## Related

- [WebGPU](/wiki/gpu/webgpu): the objects these rules are about, and the [Status](/wiki/gpu/webgpu#status) of browser support.
- [Debugging and profiling WebGPU](/wiki/gpu/webgpu/debugging): finding what is wrong or slow, and handling a lost device.
- [Moving data to and from the GPU](/wiki/gpu/compute/data-transfer): uploads and readbacks without stalls.
- [GPU-driven rendering](/wiki/gpu/compute/gpu-driven-rendering): culling and draw submission on the GPU, with indirect draws.
- [The rendering pipeline](/wiki/gpu/rendering-pipeline): where load and store operations sit, and tile-based GPUs.
- [WebGL best practices](/wiki/gpu/webgl/best-practices): the same questions for WebGL.

## Sources

- W3C GPU for the Web Working Group, [WebGPU](https://gpuweb.github.io/gpuweb/), Editor's Draft of 18 December 2026, checked against the [Candidate Recommendation Draft](https://www.w3.org/TR/webgpu/) of 16 November 2026; read 2026-12-20
- B. Jones, [WebGPU Best Practices](https://toji.dev/webgpu-best-practices/) on toji.dev: [Bind Groups](https://toji.dev/webgpu-best-practices/bind-groups) (April 2023), [Buffer Uploads](https://toji.dev/webgpu-best-practices/buffer-uploads) (February 2023), [Render Bundles](https://toji.dev/webgpu-best-practices/render-bundles) (January 2024), [Indirect Draws](https://toji.dev/webgpu-best-practices/indirect-draws) (January 2024), [Image Textures](https://toji.dev/webgpu-best-practices/img-textures) (updated 2026) and [Device Loss](https://toji.dev/webgpu-best-practices/device-loss) (October 2024); read 2026-12-20
- Apple, [Unlock GPU computing with WebGPU](https://developer.apple.com/videos/play/wwdc2025/236/), session 236 of the 2025 Worldwide Developers Conference, transcript read 2026-12-20
- Apple, [Setting load and store actions](https://developer.apple.com/documentation/metal/setting-load-and-store-actions), Metal documentation, read 2026-12-20
- Arm, [Appropriate use of render pass attachments](https://github.com/KhronosGroup/Vulkan-Samples/tree/main/samples/performance/render_passes), in the Khronos Vulkan Samples, read 2026-12-20
- WebGPU Fundamentals, [WebGPU Speed and Optimization](https://webgpufundamentals.org/webgpu/lessons/webgpu-optimization.html), read 2026-12-20
- Dawn, [RenderEncoderBase.cpp](https://dawn.googlesource.com/dawn/+/refs/heads/main/src/dawn/native/RenderEncoderBase.cpp) and [IndirectDrawValidationEncoder.cpp](https://dawn.googlesource.com/dawn/+/refs/heads/main/src/dawn/native/IndirectDrawValidationEncoder.cpp), read 2026-12-20
- This wiki's test runs, 20 December 2026: `webgpu-best-practices-bind-groups.html` in headless Chrome with WebGPU on SwiftShader, with the harness in the repository's `scripts/gpu-probe/`
