---
title: "Running a compute shader"
weight: 20
---

Put the input in a storage buffer, a block of GPU memory that shaders can read and write. Write a compute shader, a function in the [WebGPU Shading Language (WGSL)](/wiki/gpu/webgpu/wgsl) that the GPU runs many copies of at once, and have each copy, called an invocation, handle one element. Dispatch enough [workgroups](/wiki/gpu/execution-model#workgroups-and-subgroups), the fixed-size groups in which invocations are launched, to cover the array. Then copy the result into a second buffer that JavaScript can map, that is, read directly, and await `mapAsync()` before reading it. The module below squares 1,000 numbers that way and checks the answer.

## The program

```js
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
```

Save it as `webgpu-compute-shader.mjs`, and beside it an `index.html` that loads it:

```html
<!doctype html>
<script type="module" src="webgpu-compute-shader.mjs"></script>
```

Run `python3 -m http.server` in the folder, open `http://localhost:8000/` in a browser that has WebGPU ([Status](/wiki/gpu/webgpu#status)), and look in the developer console:

```text
first eight: 0, 1, 4, 9, 16, 25, 36, 49
all correct: true
```

A 404 error for `favicon.ico` comes from the server, which has no icon to send, not from the program.

Outside a browser, the same module runs in Node once a WebGPU library supplies `navigator.gpu` and the constants `GPUBufferUsage` and `GPUMapMode`; see [WebGPU outside the browser](/wiki/gpu/webgpu/native#webgpu-in-node).

## Step by step

1. **Get a device.** `navigator.gpu` is WebGPU's starting point, undefined in a browser without WebGPU or outside a secure context (HTTPS or the local machine). `requestAdapter()` returns an adapter, the browser's handle on one GPU, or `null` where the browser has WebGPU but no GPU it will use; the `?.` turns both failures into one check. `requestDevice()` returns a device, the object that creates the buffers, shaders and pipelines below. A computation needs no canvas.
2. **Put the input in a storage buffer.** `createBuffer()` allocates `size` bytes of GPU memory, filled with zeros, and `usage` lists everything the buffer may be used for: `STORAGE` lets a shader read and write it, `COPY_DST` lets `writeBuffer()` fill it, `COPY_SRC` lets the result be copied out. `writeBuffer()` copies the array's bytes when it is called, so the array can be reused at once. A `label` names the object in error messages.
3. **Write the shader.** `@group(0) @binding(0)` names the slot JavaScript fills in step 4: binding 0 of bind group 0, a numbered set of resources attached together. `var<storage, read_write> data: array<f32>` declares what goes there, an array of 32-bit floats whose length comes from the bound buffer, here 1,000 elements. `@compute @workgroup_size(64)` makes `main` an entry point, a function a pipeline can start, that runs in workgroups of 64 invocations. Each invocation receives `global_invocation_id`, its position in the whole grid of invocations (workgroup number × 64 + its place in the workgroup), and squares the element at that index.
   - **The bounds check.** Workgroups are launched whole, so 1,000 elements take 16 workgroups, 1,024 invocations, and the last 24 have no element. `if (i < arrayLength(&data))` stops them; pitfall 1 shows what happens without it.
   - **The workgroup size.** Start with 64, the size webgpufundamentals.org recommends unless there is a reason to choose another; by default a workgroup may hold at most 256 invocations. [How a GPU runs code](/wiki/gpu/execution-model) explains why the size matters.
4. **Create the pipeline and bind the buffer.** `createComputePipeline()` turns the entry point into a pipeline, the compiled form the GPU runs. Its asynchronous version, `await device.createComputePipelineAsync()`, resolves only once the pipeline is ready to use without further delay, and the specification prefers it whenever possible. With `layout: 'auto'`, WebGPU derives the binding layout from the resources the shader uses, and `getBindGroupLayout(0)` returns the part for `@group(0)`. A bind group supplies the actual resources for one group's slots, here `data` at binding 0. A bind group made from an automatic layout works only with the pipeline it came from. Two pipelines can still share a buffer, each through a bind group of its own; to use one bind group with several pipelines, create the layouts explicitly ([WebGPU best practices](/wiki/gpu/webgpu/best-practices#create-objects-once-at-load-time)).
5. **Dispatch, then copy.** `beginComputePass()` opens a compute pass, a run of dispatch commands, and `dispatchWorkgroups(Math.ceil(input.length / 64))` launches the 16 workgroups. After the pass, `copyBufferToBuffer()` copies the result into `readback` in the same command buffer, the recording that `submit()` hands to the GPU. The copy is needed because JavaScript can map only a buffer with `MAP_READ`, and `MAP_READ` may be combined with no usage but `COPY_DST`. WebGPU's explainer gives the background: where a buffer's memory is placed depends on whether the CPU will map it, and for now mappable buffers serve only to transfer data.
6. **Wait, then read.** `mapAsync(GPUMapMode.READ)` returns a promise that resolves once the GPU has finished the submitted work that uses the buffer. `getMappedRange()` then returns the contents as an `ArrayBuffer`, which `unmap()` detaches, leaving every view over it empty, so the program copies it with `slice(0)` first. A readback makes the program wait for the GPU and may copy the data again on its way to the page, so read results once, at the end, not after every step: [Moving data between CPU and GPU](/wiki/gpu/compute/data-transfer).

## Pitfalls

Worst first.

1. **Without the bounds check, the results can be wrong with no error.** WebGPU never lets a shader write outside its buffer, but an out-of-bounds store may land elsewhere in the same buffer or be dropped, and part of the dispatch may be discarded with it. Run without the check, the program got every element right on one software GPU driver. On another, in Chrome, the last element came back as `Infinity` instead of 998,001: the surplus invocations read and wrote element 999, squaring it again and again.
2. **More than 65,535 workgroups in one dimension fails.** That is the default `maxComputeWorkgroupsPerDimension`; at 64 invocations per workgroup, arrays of more than 4,194,240 elements exceed it. The dispatch then fails validation, with `Dispatch workgroup count X (65536) exceeds max compute workgroups per dimension (65535).` in Chrome; nothing in the command buffer runs, and the readback holds zeros. Dispatch in two dimensions, `dispatchWorkgroups(x, y)`, and in the shader compute the index as `id.x + id.y * x * 64`, reading `x` from `@builtin(num_workgroups)`.
3. **`MAP_READ` combines only with `COPY_DST`.** `createBuffer()` with `MAP_READ | STORAGE` does not throw. It returns an invalid buffer and reports a validation error, and each later use of the buffer fails too; in Chrome the messages are `If a buffer usage contains BufferUsage::MapRead the only other allowed usage is BufferUsage::CopyDst.` and `is invalid due to a previous error`. Fix the first error; the rest follow from it.
4. **Reading before `mapAsync()` resolves throws.** Until the promise resolves, `getMappedRange()` throws an `OperationError`. Await it.

## Related

- [WebGPU](/wiki/gpu/webgpu): adapters, devices, pipelines and bind groups, and which browsers have WebGPU.
- [Drawing a triangle with WebGPU](/wiki/gpu/webgpu/first-triangle): the same start, drawing on a canvas.
- [How a GPU runs code](/wiki/gpu/execution-model): workgroups, invocations, and why the workgroup size matters.
- [Moving computation onto the GPU](/wiki/gpu/compute): which work belongs on the GPU.
- [Moving data between CPU and GPU](/wiki/gpu/compute/data-transfer): uploads and readbacks without stalls.
- [Reduce, scan and sort on the GPU](/wiki/gpu/compute/parallel-primitives): computations whose invocations depend on each other.
- [Computing with WebGL](/wiki/gpu/webgl/gpgpu): the same job without compute shaders.

## Sources

- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), Candidate Recommendation Draft of 16 November 2026, read 20 December 2026: sections 2.1.4 (out-of-bounds access in shaders), 3.4.1 (timelines), 3.6.2 (limits), 5 (buffers and buffer mapping), 10.1.1 (default pipeline layout), 10.2.1 (`createComputePipelineAsync()`), 16.1.2 (dispatch) and 19.2 (`writeBuffer()`); checked against the [Editor's Draft](https://gpuweb.github.io/gpuweb/) of 18 December 2026
- W3C, [WebGPU Shading Language](https://www.w3.org/TR/WGSL/), Candidate Recommendation Draft of 28 November 2026, read 20 December 2026: sections 6.5.7 (out-of-bounds access), 12.15 (`workgroup_size`), 13.3.1 (built-in values), 15.3 (compute shaders and workgroups) and 17.4.1 (`arrayLength`)
- GPU for the Web Community Group, [WebGPU Explainer](https://gpuweb.github.io/gpuweb/explainer/), draft report of 18 December 2026, edited by K. Ninomiya, C. Wallez and D. Malyshau: section 3.5 (buffer mapping)
- MDN, [WebGPU API](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API) and [`GPUBuffer.mapAsync()`](https://developer.mozilla.org/en-US/docs/Web/API/GPUBuffer/mapAsync), read 20 December 2026
- G. Tavares, [WebGPU Fundamentals](https://webgpufundamentals.org/webgpu/lessons/webgpu-fundamentals.html) and [WebGPU Compute Shader Basics](https://webgpufundamentals.org/webgpu/lessons/webgpu-compute-shaders.html), webgpufundamentals.org, read 20 December 2026
- This wiki's runs of the program, 20 December 2026, made with the harness in the repository's `scripts/gpu-probe/`: under Dawn on Mesa's lavapipe software Vulkan driver, and in headless Chrome with WebGPU on SwiftShader; probes of each pitfall on both; and a two-dimensional dispatch over 5,000,000 elements under Dawn
