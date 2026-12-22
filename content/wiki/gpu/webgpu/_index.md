---
title: "WebGPU"
weight: 40
bookCollapseSection: true
---

WebGPU is the web's API for using the GPU to draw and to compute, designed to map efficiently onto the native GPU APIs Vulkan, Metal and Direct3D 12. Its shaders, the programs that run on the GPU, are written in the [WebGPU Shading Language (WGSL)](/wiki/gpu/webgpu/wgsl), and unlike WebGL, the web's older GPU API, it has compute shaders, which calculate without drawing anything. A program asks `navigator.gpu` for an adapter, which stands for one GPU and its driver, and gets from it a device, which creates and owns the buffers, textures, pipelines and other objects that do the work. It describes its work ahead of time as pipelines (compiled shaders with the fixed state they run under) and bind groups (the data and images a shader uses). It records commands that use them into command buffers and submits those to the device's queue, which hands them to the GPU. Which browsers ship it is under [Status](#status); [outside the browser](/wiki/gpu/webgpu/native) it runs in Node, Deno and native programs through the Dawn and wgpu libraries.

## The objects

| Object | What it is for |
| --- | --- |
| `GPUAdapter` | One GPU and its driver, as the browser offers it: reports features and limits, and creates one device |
| `GPUDevice` | Creates and owns the buffers, textures, pipelines and other objects that do the work; when it is lost, they all stop working |
| `GPUQueue` | `device.queue`: runs submitted command buffers, and takes direct writes to buffers and textures |
| `GPUBuffer` | A block of GPU memory addressed by byte offset, for vertices, shader inputs and outputs, and copies |
| `GPUTexture`, `GPUTextureView` | An image in one, two or three dimensions, often stored in a layout chosen for the GPU; a view selects the part and format a shader or pass uses |
| `GPUSampler` | How a shader filters a texture and what it reads past the texture's edges |
| `GPUShaderModule` | WGSL code, checked when it is created, holding entry points, the functions a pipeline can run |
| `GPURenderPipeline`, `GPUComputePipeline` | Entry points plus the state they run under, such as the vertex layout, blending and output formats for drawing |
| `GPUBindGroupLayout`, `GPUPipelineLayout` | The shape of a pipeline's resource slots: what kind of resource sits at each `@group` and `@binding` of its shaders |
| `GPUBindGroup` | The actual buffers, textures and samplers that fill one group's slots |
| `GPUCommandEncoder`, `GPURenderPassEncoder`, `GPUComputePassEncoder` | Record copies, and passes of draws or dispatches (compute-shader launches), into a command buffer |
| `GPUCommandBuffer` | A finished recording, submitted to the queue once |
| `GPUCanvasContext` | `canvas.getContext('webgpu')`: supplies the texture each frame draws into, and shows it on the page |

## How a frame moves through them

A program creates its long-lived objects once, at startup: the device, shader modules, pipelines, buffers, textures and bind groups. Each frame then writes the values that changed, such as a camera matrix, into buffers with `device.queue.writeBuffer()`. It takes this frame's texture from the canvas context, creates a command encoder, and begins a render pass that draws into that texture. For each object it sets a pipeline and bind groups and draws. It ends the pass, finishes the encoder into a command buffer and submits it. The browser shows the texture when it next renders the page, and the next frame gets a new one. A computation has the same shape, with a compute pass and dispatches in place of a render pass and draws.

The design moves the costly work to creation time. Shader compilation, which the specification calls expensive, belongs to creating the module and the pipeline, though it may finish only when the pipeline is first used. A pipeline's state and a bind group's resources are checked when they are created. A draw or dispatch then checks little more than that the bound groups and vertex buffers fit the pipeline and that its counts and ranges are within limits. Each dispatch, and each render pass as a whole, is also checked for resources used in conflicting ways. Every check costs something: browsers keep the GPU driver in a separate process that validates each command a page sends, and the specification's explainer notes that some applications make "tens of thousands of calls per frame".

## Errors

Most mistakes do not throw. A call that creates an object returns at once, and its checks run later in the GPU process. If one fails, the object is invalid and an error is reported asynchronously. An error scope, opened with `device.pushErrorScope()` and read with `popErrorScope()`, catches it; without one, the browser may fire an `uncapturederror` event on the device, and the specification says it should also show the error to developers, for example as a console warning, unless a listener calls `event.preventDefault()`. Anything created from an invalid object is invalid in turn, as is a command buffer that uses one; the specification calls this contagious invalidity. One mistake can therefore produce a run of errors, and the first is the one to read. A device can also be lost, after a driver crash for example; `device.lost` then resolves, error scopes and `uncapturederror` stop reporting, most calls appear to succeed, and `mapAsync()` rejects. [Debugging and profiling WebGPU](/wiki/gpu/webgpu/debugging) covers both.

## Features and limits

A feature is optional functionality, such as `shader-f16` (16-bit floats in WGSL) or `timestamp-query` (timing GPU work). `adapter.features` lists those on offer. A feature works on a device only if `requestDevice()` listed it in `requiredFeatures`, listed a feature that needs it, or the adapter enables it by default; using any other is an error. A limit is a number, such as the widest texture or the largest buffer. Every limit has a default that every adapter supports or betters, and a device gets the defaults unless `requiredLimits` asks for better values, up to what `adapter.limits` reports; asking for more than that makes `requestDevice()` reject. A device requested without `requiredLimits` therefore allows buffers of at most 256 MiB, the default `maxBufferSize`, even on an adapter that offers more. Code written to the defaults, with no optional features, works with any adapter that a plain `requestAdapter()` returns. A page can instead ask for `featureLevel: 'compatibility'`: lower default limits and stricter rules, a subset of WebGPU that MDN says can run on older graphics APIs such as OpenGL ES 3.1 and Direct3D 11.

## Where it runs

In a browser, pages and workers can use WebGPU only in secure contexts, served over HTTPS or from the local machine; elsewhere `navigator.gpu` is undefined. Each browser engine has one implementation: Chromium's is Dawn, Firefox's is built on wgpu, and Safari's is WebKit's own, written on Metal. Each translates WGSL into what the native API takes: Dawn with its Tint compiler, for Direct3D 12, Metal, Vulkan and, in compatibility mode, OpenGL ES; wgpu with its Naga translator; and WebKit with its own compiler, for Metal. Dawn and wgpu are also native libraries, which is how WebGPU runs in Node, Deno and desktop programs: see [WebGPU outside the browser](/wiki/gpu/webgpu/native). [Status](#status) lists which browsers ship it, and since which versions.

## Status

As of 20 December 2026:

- **Specification.** WebGPU and WGSL are W3C Candidate Recommendations. The GPU for the Web Working Group published the first public drafts of both on 18 May 2021 and a Candidate Recommendation Snapshot of each on 19 December 2024, and has published only Candidate Recommendation Drafts since: WebGPU's latest is dated 16 November 2026 and WGSL's 28 November 2026. WebGPU's status section says the group "expects to demonstrate implementation of each feature in at least two deployed browsers on top of modern GPU system APIs."
- **Chrome, Edge and other Chromium browsers.** On by default on Windows, macOS and ChromeOS since Chrome 113 (2 May 2023). On Android 12 and later with ARM, Qualcomm or Intel GPUs since 121 (23 January 2024), and on Android 16 and later with Imagination GPUs since 139 (5 August 2025); other Android GPUs, Samsung's Xclipse among them, are not yet covered. On Linux with Intel Gen12 or newer GPUs since 144 (13 January 2026), and with Nvidia drivers 535.183.01 or newer under Wayland since 147 (7 April 2026). Other Linux set-ups need command-line flags, and Windows on ARM64 a flag (`chrome://flags/#enable-unsafe-webgpu`).
- **Compatibility mode.** Since Chrome 146 (10 March 2026) a page can call `requestAdapter({ featureLevel: "compatibility" })` to run a restricted subset of WebGPU on devices that only have OpenGL ES 3.1, starting with Android. On hardware that supports full WebGPU the adapter offers the `core-features-and-limits` feature, and a device created without it keeps compatibility mode's extra validation rules and lower default limits.
- **Firefox.** On by default on Windows since 141 (22 July 2025) and on Macs with Apple Silicon since 145, at first only on macOS 26 and, since 147 (13 January 2026), on every supported macOS version. Firefox 148 made WebGPU available in service workers. As of Firefox 162 (8 December 2026) it is not on by default on Linux, on Intel Macs or on Android: Linux and Intel Macs have it on by default only in Nightly builds; Android has it only in Beta and Nightly, behind an `about:config` setting.
- **Safari.** On by default from Safari 26 (15 September 2025) on macOS Tahoe 26, iOS 26, iPadOS 26 and visionOS 26. Safari 26 on an earlier macOS does not expose it: in the words of a WebKit engineer, `navigator.gpu` "requires macOS Tahoe, iOS 26, visionOS 26 or later". Apple's release post calls WebGPU "preferred for new sites and web apps" on its platforms.
- **What that leaves out.** Firefox on Linux, Intel Macs and Android; Safari on macOS and iOS releases before 26; Chrome on Windows on ARM64, on Android before 12 (before 16 with Imagination GPUs) and on Android GPUs outside the list above, and on Linux outside Intel Gen12 or newer and Nvidia under Wayland. That includes Linux under WSL on Windows with Ubuntu's packages, whatever the GPU: WSL hands Linux the GPU as a Direct3D 12 device, for which Ubuntu has no Vulkan driver ([The GPU in WSL](/wiki/microsoft/wsl/gpu)). A page meant for every visitor still detects WebGPU and falls back, for example to [WebGL 2](/wiki/gpu/webgl#status), which every major browser has.

## In this section

- [Drawing a triangle with WebGPU](/wiki/gpu/webgpu/first-triangle) is the first program, a page that draws on a canvas.
- [Running a compute shader](/wiki/gpu/webgpu/compute-shader) squares an array on the GPU and reads the result back.
- [WGSL](/wiki/gpu/webgpu/wgsl) teaches the shading language, especially to readers who know the OpenGL Shading Language (GLSL).
- [WebGPU best practices](/wiki/gpu/webgpu/best-practices) lists what makes working code fast and robust.
- [Debugging and profiling WebGPU](/wiki/gpu/webgpu/debugging) is for code that is wrong or slow.
- [Porting WebGL to WebGPU](/wiki/gpu/webgpu/from-webgl) maps WebGL's concepts and calls onto WebGPU's.
- [WebGPU outside the browser](/wiki/gpu/webgpu/native) runs the same API in Node, Deno and native applications.

## Related

- [GPU Programming](/wiki/gpu): the section's map.
- [WebGL or WebGPU?](/wiki/gpu/webgl-or-webgpu): which one a new project should use.
- [How a GPU runs code](/wiki/gpu/execution-model): why a GPU is fast at some work and slow at other work.
- [The rendering pipeline](/wiki/gpu/rendering-pipeline): what happens between a draw call and pixels on the screen.
- [WebGL](/wiki/gpu/webgl): the older API, which WebGPU does not replace everywhere yet.
- [Moving computation onto the GPU](/wiki/gpu/compute): which work belongs on the GPU, and how to keep it there.
- [GPU security in the browser](/wiki/gpu/security): what a page can do with the GPU, and what stops it.
- [Where WebGL and WebGPU are going](/wiki/gpu/future): what is coming next.

## Sources

- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), Candidate Recommendation Draft of 16 November 2026, read 20 December 2026: the abstract and sections 3 (fundamentals: objects, asynchrony, invalidity, timelines, adapters, devices, features and limits), 4 (initialization), 5 to 21 for the objects, and 22 (errors and debugging); checked against the [Editor's Draft](https://gpuweb.github.io/gpuweb/) of 18 December 2026
- GPU for the Web Community Group, [WebGPU Explainer](https://gpuweb.github.io/gpuweb/explainer/), draft report of 18 December 2026, edited by K. Ninomiya, C. Wallez and D. Malyshau: sections 1.2 (goals), 2.1 (sandboxed GPU processes), 3.2.1 (invalidity) and 3.3 (errors)
- MDN, [WebGPU API](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API) and [`GPUDevice.lost`](https://developer.mozilla.org/en-US/docs/Web/API/GPUDevice/lost), read 20 December 2026
- Dawn, [README](https://github.com/google/dawn/blob/main/README.md), [Dawn overview](https://github.com/google/dawn/blob/main/docs/dawn/overview.md) and [Platform and API support](https://github.com/google/dawn/blob/main/docs/support.md), read 20 December 2026
- wgpu, [README](https://github.com/gfx-rs/wgpu/blob/trunk/README.md) and [Naga README](https://github.com/gfx-rs/wgpu/blob/trunk/naga/README.md), read 20 December 2026
- dawn-gpu, [node-webgpu README](https://github.com/dawn-gpu/node-webgpu#readme), for the `webgpu` package on npm, read 20 December 2026
- WebKit, [`Source/WebGPU`](https://github.com/WebKit/WebKit/tree/main/Source/WebGPU) in WebKit's source, including the WGSL compiler's [Metal code generator](https://github.com/WebKit/WebKit/blob/main/Source/WebGPU/WGSL/Metal/MetalCodeGenerator.h) and [`Buffer.mm`](https://github.com/WebKit/WebKit/blob/main/Source/WebGPU/WebGPU/Buffer.mm), read 20 December 2026
- W3C, [WebGPU publication history](https://www.w3.org/standards/history/webgpu/), [WGSL publication history](https://www.w3.org/standards/history/WGSL/) and [WebGPU Shading Language](https://www.w3.org/TR/WGSL/), Candidate Recommendation Draft of 28 November 2026, read 20 December 2026
- GPU for the Web, [Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status), the implementers' status page on the working group's wiki, last edited 2 October 2026 by K. Ninomiya, an editor of the specification, read 20 December 2026
- F. Beaufort, What's New in WebGPU for [Chrome 144](https://developer.chrome.com/blog/new-in-webgpu-144), [Chrome 146](https://developer.chrome.com/blog/new-in-webgpu-146) and [Chrome 147-148](https://developer.chrome.com/blog/new-in-webgpu-147-148), Chrome for Developers blog, read 20 December 2026
- Mozilla, Firefox release notes for [141](https://www.firefox.com/en-US/firefox/141.0/releasenotes/), [145](https://www.firefox.com/en-US/firefox/145.0/releasenotes/), [147](https://www.firefox.com/en-US/firefox/147.0/releasenotes/), [148](https://www.firefox.com/en-US/firefox/148.0/releasenotes/) and [162](https://www.firefox.com/en-US/firefox/162.0/releasenotes/), and those for 149 to 161, which do not mention WebGPU, read 20 December 2026
- WebKit, [WebKit Features in Safari 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/), and [bug 299237](https://bugs.webkit.org/show_bug.cgi?id=299237), comment 3 by M. Wyrzykowski, 21 September 2025, read 20 December 2026
- MDN, [browser-compat-data](https://github.com/mdn/browser-compat-data/tree/main/browsers), release dates of Chrome, Firefox and Safari, read 20 December 2026
