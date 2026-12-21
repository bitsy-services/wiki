---
title: "WebGPU outside the browser"
weight: 70
---

Yes. Two of the browsers' WebGPU engines are libraries that also run on their own: Dawn, written in C++, is Chrome's, and wgpu, written in Rust, is Firefox's. Both offer `webgpu.h`, a shared C header that maps the browser API one to one, so a native program in C, C++ or any language that can call C uses the same objects and calls; Dawn implements the header directly and wgpu through its C bindings, wgpu-native. JavaScript runtimes expose the browser API itself: in Node, the `webgpu` npm package provides Dawn, and Deno has WebGPU built in, behind a flag ([Status](#status)).

## When native WebGPU is the right choice

- **One GPU API on every platform.** Dawn runs on Direct3D 12, Metal, Vulkan and OpenGL, and wgpu natively on Vulkan, Metal, Direct3D 12 and OpenGL. The same shaders, in the [WebGPU Shading Language (WGSL)](/wiki/gpu/webgpu/wgsl), work on all of them, because each library translates WGSL for the platform: Dawn with its compiler Tint, wgpu with Naga.
- **The same program on the web.** C or C++ compiled to WebAssembly with Emscripten reaches the browser's WebGPU through Emdawnwebgpu, Dawn's version of `webgpu.h` built on the JavaScript API, switched on with `emcc --use-port=emdawnwebgpu`. Rust using wgpu, compiled for the `wasm32-unknown-unknown` target and bound to JavaScript with wasm-bindgen, "relies on the browser's own WebGPU implementation" and hands its WGSL straight to the browser; with wgpu's `webgl` feature it can run on WebGL 2 instead, as a reduced backend without compute shaders or indirect draws.
- **GPU work without a browser**: compute in scripts, servers and tests, from Node or Deno. To test a web page, the `webgpu` package's own README recommends driving a real browser with Puppeteer, since the package has none of the web platform.

## WebGPU in Node

Install the package with `npm install webgpu` and run a module with plain `node`. This one doubles eight numbers in a compute shader, a GPU program that runs outside drawing, and reads them back:

```js
// WebGPU in Node through the webgpu package: double eight numbers on the GPU.
import { create, globals } from 'webgpu';

Object.assign(globalThis, globals); // GPUBufferUsage, GPUMapMode and the rest
const gpu = create([]);

const adapter = await gpu.requestAdapter();
const device = await adapter.requestDevice();

const input = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]);
const data = device.createBuffer({
  size: input.byteLength,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
});
device.queue.writeBuffer(data, 0, input);
const readback = device.createBuffer({
  size: input.byteLength,
  usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
});

const module = device.createShaderModule({
  code: /* wgsl */ `
    @group(0) @binding(0) var<storage, read_write> data: array<f32>;
    @compute @workgroup_size(64)
    fn main(@builtin(global_invocation_id) id: vec3u) {
      if (id.x < arrayLength(&data)) {
        data[id.x] = data[id.x] * 2.0;
      }
    }`,
});
const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module } });
const bindGroup = device.createBindGroup({
  layout: pipeline.getBindGroupLayout(0),
  entries: [{ binding: 0, resource: { buffer: data } }],
});

const encoder = device.createCommandEncoder();
const pass = encoder.beginComputePass();
pass.setPipeline(pipeline);
pass.setBindGroup(0, bindGroup);
pass.dispatchWorkgroups(Math.ceil(input.length / 64));
pass.end();
encoder.copyBufferToBuffer(data, 0, readback, 0, input.byteLength);
device.queue.submit([encoder.finish()]);

await readback.mapAsync(GPUMapMode.READ);
console.log(Array.from(new Float32Array(readback.getMappedRange())));
readback.unmap();
device.destroy();
```

It prints:

```text
[
   2,  4,  6,  8,
  10, 12, 14, 16
]
```

Only the first lines are Node's. `Object.assign(globalThis, globals)` installs the classes and constants browser code expects, such as `GPUBufferUsage`, and `create()` returns the object a browser calls `navigator.gpu`. Its array takes Dawn's options: `'backend=vulkan'` picks a backend, and `'adapter=NAME'` an adapter, where an unknown name prints the list of adapters. The README warns that Node does not exit while a global variable still refers to that object, and advises deleting the reference.

The rest is the browser API unchanged, so the package is a quick way to run WebGPU code from a terminal or a test suite; the [compute shader guide](/wiki/gpu/webgpu/compute-shader) explains programs like this one step by step.

To run browser code unchanged, such as that guide's module, put the object from `create()` on Node's own `navigator`, which recent versions have ([Status](#status)), and delete it when the program is done, as the README advises. Keep the `import` and the two lines after it, and replace the rest with:

```js
Object.defineProperty(globalThis.navigator, 'gpu', { value: gpu, configurable: true });

// import() runs the module now; a static import would run it before navigator.gpu is set.
await import('./webgpu-compute-shader.mjs');

delete globalThis.navigator.gpu;
```

Saved beside the guide's `webgpu-compute-shader.mjs`, the program prints the same two lines as the browser does.

## WebGPU in Deno

Deno needs no package. Its WebGPU is off by default: turn it on with the flag under [Status](#status), and the API is in the global scope "as in the browser", its documentation says. The browser version of the doubling example above is therefore the Deno version: drop the `import` and the two lines after it, and call `navigator.gpu.requestAdapter()` in place of `gpu.requestAdapter()`. That version ran in headless Chrome in this wiki's test; for Deno, the evidence is its documentation, not a run. Deno can also draw into a native window, described below.

## Native programs

C and C++ programs include `webgpu/webgpu.h` and link Dawn, built with CMake or taken from its nightly GitHub releases, or wgpu-native, whose releases carry prebuilt libraries for Windows, macOS and Linux. Choose Dawn for code that will also ship to the web: Emdawnwebgpu, which takes it there, is Dawn's own version of `webgpu.h`, so both builds compile against Dawn's header. Choose wgpu-native where versioned releases matter: Dawn's own prebuilt libraries are nightly builds, which the release notes call best-effort and unsigned ([Status](#status)). Dawn also ships `webgpu_cpp.h`, a C++ wrapper, which Dawn does not call stable; the core of the C header is. Rust programs use the `wgpu` crate, an idiomatic Rust translation of the API rather than the C header. Other languages reach wgpu-native through bindings its README lists, among them Python, C#, Java, Go and Zig. The calls follow the JavaScript API in C form: descriptors are structs, and an asynchronous call such as requesting an adapter takes a callback and returns a future.

## What differs from the browser

- **No canvas.** The `webgpu` package has no web platform: no HTML canvas, no uploads from image or video elements. Draw into a texture created with `GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC` and copy it out with `copyTextureToBuffer()`.
- **Windows are the program's job.** A native program draws into a window through a surface. In C, `wgpuInstanceCreateSurface()` wraps a native window, from Windows, an Apple platform's Metal layer, X11, Wayland or Android, and the program asks `wgpuSurfaceGetCurrentTexture()` for each frame's texture and calls `wgpuSurfacePresent()` to show it. Deno does the same in JavaScript: `Deno.BrowserWindow.getNativeWindow()` returns a `Deno.UnsafeWindowSurface` that takes a `'webgpu'` context and needs `present()` every frame, with no `requestAnimationFrame` to schedule frames.
- **No event loop in C.** Callbacks run when the program calls `wgpuInstanceProcessEvents()` or waits with `wgpuInstanceWaitAny()`, unless it opts into spontaneous callbacks, which may fire on any thread.
- **More features.** wgpu marks more than half of its features "native only", such as arrays of textures bound at once, and Dawn gates its experimental and unsafe ones behind toggles such as `allow_unsafe_apis`, which `create()` accepts as `'enable-dawn-features=allow_unsafe_apis'`. Code that uses them will not run in a browser.
- **The same rule for limits.** A device gets the specification's default limits unless `requestDevice()` asks for more, whatever the adapter reports. A browser may also report less than the hardware has, sorting GPUs into a few bins to resist fingerprinting, as the specification allows.

## Status

As of December 2026, each from its own release page or repository:

- **Dawn** has no version numbers: it publishes a dated release almost daily on GitHub, the latest `v20261218.113410` on 19 December 2026, with prebuilt libraries for Windows, Linux, macOS, Apple's other platforms and Android, and the Emdawnwebgpu package. The release notes say these nightly builds are "provided as a best-effort service" and "not signed or guaranteed by Google or the Dawn team"; only the source at dawn.googlesource.com is official. Dawn is the WebGPU implementation in Chromium.
- **wgpu** is at 31.0.1, released 5 December 2026, and is the core of WebGPU in Firefox, Servo and Deno. It marks 54 of its 82 features "native only".
- **wgpu-native** is at 29.0.1.1, released 23 June 2026. It moved to the stable `webgpu.h` in April 2026; the webgpu-headers README, last revised in October 2025, still says it has not.
- **`webgpu.h`**, maintained in webgpu-native/webgpu-headers, was marked stable on 23 September 2025 and has no tagged releases; new features still arrive, most recently on 29 September 2026.
- **The `webgpu` npm package**, published from dawn-gpu/node-webgpu, is at 0.6.2, released 2 October 2026.
- **Node** has had a global `navigator` since 21.0.0; the code above that runs browser modules unchanged needs one.
- **Deno** is at 2.9.9, released 9 December 2026. WebGPU still needs `--unstable-webgpu`, or `"unstable": ["webgpu"]` in `deno.json`, and drawing to a native window takes a `Deno.UnsafeWindowSurface`, made from a window's native handles or, since 2.9.0, from a `deno desktop` window.
- **Emscripten** deprecated its own `-sUSE_WEBGPU` bindings in 4.0.10 and removed them in 4.0.18, in favour of `--use-port=emdawnwebgpu`.

## Related

- [WebGPU](/wiki/gpu/webgpu): the objects these libraries implement, and the [Status](/wiki/gpu/webgpu#status) of browser support.
- [Running a compute shader](/wiki/gpu/webgpu/compute-shader): a program like the Node example above, explained step by step.
- [WGSL](/wiki/gpu/webgpu/wgsl): the shading language every implementation accepts.
- [Debugging and profiling WebGPU](/wiki/gpu/webgpu/debugging): its samples ran under Dawn in Node.

## Sources

- Dawn, [README](https://github.com/google/dawn/blob/main/README.md) and [releases](https://github.com/google/dawn/releases), read 2026-12-20
- Dawn, [Emdawnwebgpu](https://dawn.googlesource.com/dawn/+/refs/heads/main/src/emdawnwebgpu/pkg/README.md), package README, read 2026-12-20
- Dawn, [Toggles.cpp](https://dawn.googlesource.com/dawn/+/refs/heads/main/src/dawn/native/Toggles.cpp), read 2026-12-20
- gfx-rs, [wgpu](https://github.com/gfx-rs/wgpu) README and [releases](https://github.com/gfx-rs/wgpu/releases), and the [`Features`](https://docs.rs/wgpu/latest/wgpu/struct.Features.html) and [`DownlevelFlags`](https://docs.rs/wgpu/latest/wgpu/struct.DownlevelFlags.html) documentation for wgpu 31.0.1, read 2026-12-20
- gfx-rs, [Running on the Web with WebGPU and WebGL](https://github.com/gfx-rs/wgpu/wiki/Running-on-the-Web-with-WebGPU-and-WebGL), wgpu wiki, last edited July 2023
- gfx-rs, [wgpu-native](https://github.com/gfx-rs/wgpu-native) README, [releases](https://github.com/gfx-rs/wgpu-native/releases) and commit history of `ffi/webgpu-headers`, read 2026-12-20
- webgpu-native, [webgpu-headers](https://github.com/webgpu-native/webgpu-headers): README, `webgpu.h` and commit history, read 2026-12-20
- dawn-gpu, [node-webgpu](https://github.com/dawn-gpu/node-webgpu), README of the `webgpu` package 0.6.2, and the [npm registry entry](https://www.npmjs.com/package/webgpu), read 2026-12-20
- Chromium issue [387965810](https://issues.chromium.org/issues/387965810), "dawn.node, crash if exiting too soon", the report behind the README's warning, read 2026-12-20
- Deno, [Unstable feature flags](https://docs.deno.com/runtime/reference/cli/unstable_flags/), [WebGPU rendering](https://docs.deno.com/runtime/desktop/webgpu/), [`Deno.UnsafeWindowSurface`](https://docs.deno.com/api/deno/~/Deno.UnsafeWindowSurface) and [releases](https://github.com/denoland/deno/releases), read 2026-12-20
- Emscripten, [ChangeLog](https://github.com/emscripten-core/emscripten/blob/main/ChangeLog.md), read 2026-12-20
- Node.js, [`navigator`](https://nodejs.org/api/globals.html#navigator) in the documentation of global objects, "added: v21.0.0", read 2026-12-20
- MDN, [`import`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/import), section "Hoisting", read 2026-12-20
- W3C GPU for the Web Working Group, [WebGPU](https://gpuweb.github.io/gpuweb/), Editor's Draft of 18 December 2026, read 2026-12-20
- This wiki's test runs, 20 December 2026: `webgpu-native-node.mjs` with plain `node` and under the harness in the repository's `scripts/gpu-probe/`, Dawn on Mesa's software Vulkan driver; `webgpu-native-browser.html`, the same program as browser code, in headless Chrome with WebGPU on SwiftShader; `webgpu-native-navigator.mjs`, which imports the compute shader guide's `webgpu-compute-shader.mjs` unchanged, with plain `node` on the same Vulkan driver
