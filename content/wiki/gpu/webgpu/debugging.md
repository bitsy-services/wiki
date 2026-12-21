---
title: "Debugging and profiling WebGPU"
weight: 50
---

Start with five moves: give every WebGPU object a `label`, because error messages quote it; listen for the device's `uncapturederror` event; bracket suspect code with `device.pushErrorScope()` and `device.popErrorScope()`; when a shader fails to compile, read `module.getCompilationInfo()`; and handle `device.lost`. For speed, measure how long each pass takes on the GPU with timestamp queries, since JavaScript timers cannot see GPU work.

## Symptoms

| Symptom | Usual causes |
| --- | --- |
| Blank canvas | an early error made an object invalid and every command using it failed, so fix the first message; `getCurrentTexture()` called before an `await`, which lets its texture expire; nothing submitted; the device was lost |
| Black or wrong drawing | a vertex format in the pipeline that does not match the buffer, or uniforms never written; return a solid color from the fragment shader to tell a vertex problem from a fragment one |
| Every object drawn with the last object's data | several `writeBuffer()` calls to one buffer between draws: they all run before the command buffer does |
| Flicker | `canvas.width` or `height` assigned, or `configure()` called, after the frame was drawn: either replaces the canvas image with transparent black, even at an unchanged size |
| Stutter | pipelines created at first use; `mapAsync()` or `onSubmittedWorkDone()` awaited inside the frame; bind groups and buffers created per frame |
| Device lost | see [device loss](#device-loss) |

## How WebGPU reports errors

A WebGPU call that breaks a rule rarely throws: most checks run later, generally in the browser's GPU process, so the call returns an object anyway and the error arrives without a JavaScript stack trace. An error scope collects the errors of one kind raised while it is open: `pushErrorScope(filter)` opens one, and `popErrorScope()` closes the innermost and resolves to an error it caught, or `null`. An error goes to the innermost open scope whose filter matches: `'validation'` for breaking an API rule, `'out-of-memory'` for an allocation that did not fit, `'internal'` for a failure the implementation could not express otherwise, such as a shader too complex for the device. An error outside every scope fires `uncapturederror` on the device, an event the browser may throttle, and is also printed to the console unless the listener calls `event.preventDefault()`. Pipelines made with `createRenderPipelineAsync()` or `createComputePipelineAsync()` report failure differently: the promise rejects with a `GPUPipelineError`, which no error scope or `uncapturederror` listener sees, so catch the rejection.

A failed call returns an invalid object, and every later call that uses it fails too, so fix the first message:

```js
// Catch a validation error with an error scope, then use the invalid object.
const adapter = await navigator.gpu.requestAdapter();
const device = await adapter.requestDevice();

device.pushErrorScope('validation');
// MAP_READ may only be combined with COPY_DST, so this buffer is invalid.
const particles = device.createBuffer({
  label: 'particles',
  size: 4096,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.MAP_READ,
});
const first = await device.popErrorScope();
if (first) console.log(`${first.constructor.name}: ${first.message}`);

const layout = device.createBindGroupLayout({
  label: 'simulation layout',
  entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }],
});
device.pushErrorScope('validation');
device.createBindGroup({
  label: 'simulation inputs',
  layout,
  entries: [{ binding: 0, resource: { buffer: particles } }],
});
const second = await device.popErrorScope();
if (second) console.log(`${second.constructor.name}: ${second.message}`);
```

Dawn, the implementation in Chrome and in Node's `webgpu` package, printed the same text in both:

```text
GPUValidationError: Buffer usages (BufferUsage::(MapRead|Storage)) is invalid. If a buffer usage contains BufferUsage::MapRead the only other allowed usage is BufferUsage::CopyDst.
 - While calling [Device].CreateBuffer([BufferDescriptor ""particles""]).

GPUValidationError: [Invalid Buffer "particles"] is invalid due to a previous error.
 - While validating entries[0] against { binding: 0, visibility: ShaderStage::Compute, buffer: {type: BufferBindingType::Storage, minBindingSize: 0, hasDynamicOffset: 0} }.
 - While validating [BindGroupDescriptor ""simulation inputs""] against [BindGroupLayout "simulation layout"]
 - While calling [Device].CreateBindGroup([BindGroupDescriptor ""simulation inputs""]).
```

A bad command recorded into an encoder surfaces only at `encoder.finish()`, and the message lists the debug groups, named with `pushDebugGroup()`, that were open. A dynamic offset (a per-draw or per-dispatch offset into a bound buffer) off its 256-byte alignment gave:

```text
GPUValidationError: Dynamic Offset[0] (32) is not 256 byte aligned.
 - While encoding [ComputePassEncoder "simulate"].SetBindGroup(0, [BindGroup "objects"], 1, ...).
 - While finishing [CommandEncoder (unlabeled)].

Debug group stack:
 > "update particles"
 > "frame"
```

## Shader compilation errors

A [WebGPU Shading Language (WGSL)](/wiki/gpu/webgpu/wgsl) error makes `createShaderModule()` raise a validation error. `getCompilationInfo()` then returns each compiler message with its `type` (`'error'`, `'warning'` or `'info'`), its position as `lineNum` and `linePos`, and the `offset` and `length` of the code it points at. Lines and positions count from 1; both are 0 when a message has no position:

```js
const code = /* wgsl */ `
@group(0) @binding(0) var<storage, read_write> positions: array<vec2f>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  positions[id.x] = positions[id.x] + vec3f(0.0, -0.1, 0.0);
}`;

device.pushErrorScope('validation');
const module = device.createShaderModule({ label: 'simulate', code });
const error = await device.popErrorScope();
if (error) {
  const lines = code.split('\n');
  for (const m of (await module.getCompilationInfo()).messages) {
    console.log(`${m.type} at ${m.lineNum}:${m.linePos}: ${m.message}`);
    if (m.lineNum > 0) { // 0 means the message has no position in the code
      console.log(lines[m.lineNum - 1]);
      console.log(' '.repeat(m.linePos - 1) + '^'.repeat(Math.max(m.length, 1)));
    }
  }
}
```

Dawn's message, shortened here, also lists the five `+` operators it tried:

```text
error at 6:21: no matching overload for 'operator + (vec2<f32>, vec3<f32>)'
...
  positions[id.x] = positions[id.x] + vec3f(0.0, -0.1, 0.0);
                    ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
```

Lines count from the start of the `code` string, so this template's leading line break puts the first WGSL line on line 2.

## Device loss

When the GPU or its driver cannot go on, the device is lost: `device.lost` resolves with a `reason`, `'destroyed'` after the page's own `device.destroy()` and `'unknown'` for everything else, and a `message` for people. After that nothing reports errors, and the specification lets most calls "appear to succeed", so an unhandled loss looks like a page that stopped drawing.

Causes include a driver crash, memory exhaustion on hardware that cannot recover from it, and work that runs too long: Windows resets a GPU that cannot finish or be preempted within its timeout detection and recovery (TDR) period, two seconds by default, and Chrome's own watchdog, with a longer timeout, kills the GPU process when it stops responding. The browser may also revoke a device at any time, more readily on a `'high-performance'` adapter, to switch to a lower-power GPU.

Recovery means a new adapter (the object standing for one GPU), a new device, and every resource created again. The adapter must be new: under the current specification a second `requestDevice()` on the old one rejects with `OperationError: ... adapter is "consumed"`. Brandon Jones, an editor of the specification, says in his device-loss guide of October 2024 that such a call returns a lost device instead.

```js
// A missing adapter falls back; a lost device starts over with a new adapter.
async function start() {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) {
    console.log('No WebGPU adapter: show the fallback instead.');
    return null;
  }
  const device = await adapter.requestDevice();
  device.lost.then((info) => {
    console.warn(`WebGPU device lost (${info.reason}): ${info.message}`);
    if (info.reason !== 'destroyed') start();
  });
  // Create this device's buffers, textures, pipelines and bind groups here,
  // and point the frame loop at it.
  return device;
}

const device = await start();
```

To test it, let the handler restart on `'destroyed'` too, for example while a variable of your own is set, then call `device.destroy()`. Jones also crashes Chrome's GPU process by opening `about:gpucrash` in another tab, and warns that repeated crashes make Chrome refuse new adapters: to the page until it reloads, to every page for two minutes, and, after too many crashes, until the browser restarts.

## Tools

| Tool | Runs on | Shows |
| --- | --- | --- |
| WebGPU Inspector, by Brendan Duncan | browser extension | every live GPU object, frame captures with buffers, textures and state, a shader debugger, recordings that replay as one HTML file |
| WebGPU Dev Extension | Chrome extension | where in JavaScript some errors began, exceptions at most failing encoder calls, the whole shader beside its errors, GPU memory in use |
| PIX | Windows, Chrome's Direct3D 12 backend | GPU captures and per-command timing |
| RenderDoc | Windows, Chrome's Direct3D 12 backend only | a GPU capture of every WebGPU frame |
| Xcode's Metal debugger | macOS | GPU captures, from a Chrome build Xcode can attach to |

Spector.js captures WebGL only. PIX takes `--disable-gpu-sandbox --disable-gpu-watchdog`, plus `--enable-dawn-features=use_user_defined_labels_in_backend,use_user_defined_debug_markers_in_backend` to pass labels and debug groups through, and `WinPixEventRuntime.dll` copied into Chrome's version folder. RenderDoc needs `--no-sandbox --disable-gpu-sandbox --disable-direct-composition --gpu-startup-dialog --enable-dawn-features=enable_renderdoc_process_injection`, launched from a Command Prompt after `set RENDERDOC_HOOK_EGL=0`, and injection into the GPU process the dialog names. Xcode needs `MTL_CAPTURE_ENABLED=1`, `--disable-gpu-sandbox` and the same two `--enable-dawn-features` toggles, and in Jones's experience Chrome hangs after each capture. Captures show the native commands WebGPU became, among the browser's own; labels make them readable.

## Timestamp queries

The optional `'timestamp-query'` feature has the GPU write a timestamp in nanoseconds into a query set, an array of query results, at the start and end of a pass, for the program to resolve into a buffer and read back:

```js
const adapter = await navigator.gpu.requestAdapter();
if (!adapter.features.has('timestamp-query')) {
  throw new Error('this adapter has no timestamp-query feature');
}
const device = await adapter.requestDevice({ requiredFeatures: ['timestamp-query'] });
```

Then, timing one step of the [particle simulation](/wiki/gpu/compute#a-particle-simulation-that-never-leaves-the-gpu):

```js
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
```

In a frame loop, copy into the readback buffer only while its `mapState` is `'unmapped'`, and read the result whenever the mapping resolves.

The specification lowers the precision on purpose, since a fine clock is a tool for [timing attacks](/wiki/gpu/security): every timestamp is rounded as the High Resolution Time specification rounds `performance.now()` on a page without cross-origin isolation, to 100 µs or coarser, with jitter allowed (by default Chrome rounds each down to a multiple of 65,536 ns, about 66 µs; see [coarse timers](/wiki/gpu/security#coarse-timers)). Cross-origin isolation, an opt-in set by two HTTP response headers, lets `performance.now()` reach 5 µs ([the clock](/wiki/cs/cache-side-channels#the-clock)) but does not refine GPU timestamps, because the GPU process is typically shared between sites. Values are implementation-defined, and a counter reset can put an end before its start, a sample the specification says "can safely be discarded". Time passes that last well over 100 µs, or average many frames.

A timestamp also measures only its pass: work the browser adds around it, such as Chrome's validation of indirect draws, is not counted. WebGPU Fundamentals timed two ways of building mipmaps, a texture's smaller copies: timestamps rated a compute pass five times faster, yet a render pass kept more textures updated at 60 frames per second, so confirm a gain in frame rate.

## Related

- [WebGPU best practices](/wiki/gpu/webgpu/best-practices): the habits that prevent most of these problems.
- [WebGPU](/wiki/gpu/webgpu): the objects named in the messages, and the [Status](/wiki/gpu/webgpu#status) of browser support.
- [WGSL](/wiki/gpu/webgpu/wgsl): the language the compiler messages are about.
- [Moving data to and from the GPU](/wiki/gpu/compute/data-transfer): reading results back without stalling.
- [What a web page can do with the GPU](/wiki/gpu/security): why timers are coarse.
- [WebGPU outside the browser](/wiki/gpu/webgpu/native): the Node package these samples ran under.

## Sources

- W3C GPU for the Web Working Group, [WebGPU](https://gpuweb.github.io/gpuweb/), Editor's Draft of 18 December 2026, checked against the [Candidate Recommendation Draft](https://www.w3.org/TR/webgpu/) of 16 November 2026; read 2026-12-20
- W3C, [High Resolution Time](https://w3c.github.io/hr-time/), Editor's Draft of 6 November 2026, read 2026-12-20
- B. Jones, [WebGPU Error Handling best practices](https://toji.dev/webgpu-best-practices/error-handling) (June 2024), [WebGPU Device Loss best practices](https://toji.dev/webgpu-best-practices/device-loss) (October 2024), [Indirect Draw best practices](https://toji.dev/webgpu-best-practices/indirect-draws) (January 2024), [Profiling WebGPU with PIX](https://toji.dev/webgpu-profiling/pix) (January 2024), [Profiling WebGPU with RenderDoc](https://toji.dev/webgpu-profiling/renderdoc) (November 2025) and [Profiling WebGPU with Xcode's Metal Debugger](https://toji.dev/webgpu-profiling/xcode) (March 2025), toji.dev, read 2026-12-20
- Dawn, [Debugging Dawn](https://github.com/google/dawn/blob/main/docs/dawn/debugging.md) and [Debug Markers](https://github.com/google/dawn/blob/main/docs/dawn/debug_markers.md), read 2026-12-20
- WebGPU Fundamentals, [WebGPU Debugging and Errors](https://webgpufundamentals.org/webgpu/lessons/webgpu-debugging.html) and [WebGPU Timing Performance](https://webgpufundamentals.org/webgpu/lessons/webgpu-timing.html), read 2026-12-20
- Microsoft, [Windows Display Driver Model support for timeout detection and recovery](https://learn.microsoft.com/en-us/windows-hardware/drivers/display/timeout-detection-and-recovery), updated 5 November 2025, read 2026-12-20
- Chromium, [gpu_watchdog_thread.h](https://chromium.googlesource.com/chromium/src/+/main/gpu/ipc/service/gpu_watchdog_thread.h) and [gpu_watchdog_timeout.h](https://chromium.googlesource.com/chromium/src/+/main/gpu/ipc/common/gpu_watchdog_timeout.h), read 2026-12-20
- Chromium, [webgpu_decoder_impl.cc](https://chromium.googlesource.com/chromium/src/+/main/gpu/command_buffer/service/webgpu_decoder_impl.cc), and Dawn, [Constants.h](https://dawn.googlesource.com/dawn/+/refs/heads/main/src/dawn/common/Constants.h) and [QueryHelper.cpp](https://dawn.googlesource.com/dawn/+/refs/heads/main/src/dawn/native/QueryHelper.cpp): the timestamp rounding Chrome turns on by default and its 65,536 ns mask, read from the code, 2026-12-20
- B. Duncan, [WebGPU Inspector](https://github.com/brendan-duncan/webgpu_inspector), README read 2026-12-20
- [WebGPU Dev Extension](https://github.com/greggman/webgpu-dev-extension), README read 2026-12-20
- BabylonJS, [Spector.js](https://github.com/BabylonJS/Spector.js), README read 2026-12-20
- This wiki's test runs, 20 December 2026, with the harness in the repository's `scripts/gpu-probe/`: `webgpu-debugging-error-scope.mjs`, `webgpu-debugging-compilation-info.mjs`, `webgpu-debugging-device-loss.mjs` and `webgpu-debugging-timestamps.mjs` under Dawn in Node, the error-scope code and an `uncapturederror` listener in headless Chrome
