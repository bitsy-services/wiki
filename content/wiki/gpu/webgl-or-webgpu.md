---
title: "WebGL or WebGPU?"
weight: 30
---

Start a new project on WebGPU, and add a WebGL 2 path only if it must run on devices or browsers without WebGPU, which the [WebGPU status](/wiki/gpu/webgpu#status) lists. Only WebGPU has compute shaders, GPU programs that calculate rather than draw; it also spends less CPU time per draw, and new GPU features arrive in it, while WebGL has had no new version since 2017 ([WebGL status](/wiki/gpu/webgl#status)). The choice flips to WebGL 2 for a modest rendering job that must reach older phones and laptops whose graphics drivers lack Vulkan, Metal and Direct3D 12, and for a working WebGL code base that needs no computation. [A library such as Three.js](/wiki/gpu/libraries) defers the choice by drawing through either.

## What only WebGPU has

**Compute.** A compute shader runs once for each point of a grid, and a storage buffer is GPU memory that a shader can read and write at any index. WebGL 2 has neither, so [computation in WebGL](/wiki/gpu/webgl/gpgpu) means encoding data as textures for fragment shaders (the per-pixel stage) or capturing the output of vertex shaders (the per-vertex stage) with transform feedback: possible, says the WebGPU explainer, "but it is sub-optimal and much more difficult". For [moving work onto the GPU](/wiki/gpu/compute), this settles it.

**Cheaper draws.** WebGL sets state one call at a time and checks it at every draw; its specification lists draw-time errors for mismatched attribute types and out-of-range indices. WebGPU compiles shaders and fixed-function state such as blending into a pipeline, gathers the buffers and textures a shader uses into a bind group, and validates both when they are created; commands are recorded into command buffers and submitted together. In the explainer's words, "WebGPU's drawing commands are individually cheaper than WebGL's." A render bundle, a sequence of draws "encoded once" and replayed in later passes, cuts the cost further; Babylon.js's snapshot rendering uses bundles to save JavaScript time, not GPU time, on WebGPU only.

**Work decided on the GPU.** Indirect draws and compute dispatches take their counts from a GPU buffer, so a compute shader can write the draw arguments without a round trip through JavaScript ([GPU-driven rendering](/wiki/gpu/compute/gpu-driven-rendering)). WebGL 2 has no indirect calls.

**Readback that resolves a promise.** `mapAsync()`, which hands a GPU buffer's contents to JavaScript, returns a promise. WebGL 2's `readPixels()` and `getBufferSubData()` are "a blocking operation", which the specification suggests avoiding by reading into a buffer on the GPU first and waiting on a fence, a marker the GPU passes once earlier work is done. WebGL 2 can therefore read back without blocking, but only through a polling loop the program writes itself ([Computing with WebGL](/wiki/gpu/webgl/gpgpu#reading-the-results-back), [data transfer](/wiki/gpu/compute/data-transfer)).

**Errors.** WebGL's `getError()` returns a numeric code and, in the WebGPU explainer's words, "is synchronous, incurring a round-trip". WebGPU reports error messages asynchronously, either to an error scope, which reports one of the errors raised between `pushErrorScope()` and `popErrorScope()`, or as an event; shader compiler messages come as objects carrying a line and column, where WebGL's compiler log is a single string ([debugging](/wiki/gpu/webgpu/debugging)).

**Newer hardware.** Optional features reach hardware that WebGL has no extension for. Subgroups are one: groups of a shader's runs that a GPU issues one instruction at a time (a warp on Nvidia), which can share values without going through memory. An explicit 16-bit float type in shaders is another ([what has landed](/wiki/gpu/future#what-has-landed-since-2023)).

## What WebGL keeps

**Reach.** WebGL 2 is modelled on OpenGL ES 3.0, while core WebGPU is built on Direct3D 12, Metal and Vulkan, and the explainer lists support for hardware without general-purpose computation, "like older mobile phones GPUs or even older desktop GPUs", among WebGPU's non-goals. An opt-in compatibility mode, designed for OpenGL ES 3.1 and Direct3D 11, reaches some devices without those newer APIs ([where it runs](/wiki/gpu/webgpu#status)).

**Maturity.** WebGL 1.0 dates from 2011 and WebGL 2 from 2017, so fifteen years of tutorials, libraries and answered questions target it.

**Less code for a small job.** `getContext('webgl2')` returns at once, with a drawing buffer that has depth and antialiasing by default. WebGPU awaits an adapter (a GPU the browser offers) and a device (the program's own handle to it), needs its canvas context configured, and leaves depth and multisampled textures to the program.

**WebXR.** The web's API for headsets was built to render through WebGL; rendering with WebGPU needs a separate binding ([what is coming](/wiki/gpu/future#around-webgpu)), so a headset project starts on WebGL until that binding is in the browsers it targets.

## Side by side

| | WebGL 2 | WebGPU |
| --- | --- | --- |
| Modelled on | OpenGL ES 3.0 | Direct3D 12, Metal, Vulkan |
| Compute shaders, storage buffers | No | Yes |
| State | Global, checked at each draw | Pipelines and bind groups, mostly validated at creation |
| Commands | Issued call by call | Recorded, then submitted; bundles replay |
| Counts from a GPU buffer | No | Indirect draws and dispatches |
| Readback | Blocks unless fenced | `mapAsync()` promise |
| GPU timing | Optional extension | Optional feature |

## Porting later, or not at all

WebGPU's shaders are written in the WebGPU Shading Language ([WGSL](/wiki/gpu/webgpu/wgsl)) rather than the OpenGL Shading Language (GLSL) ES 3.00, so a port rewrites them, reorganises state into pipelines and bind groups, and matches canvas defaults such as antialiasing and alpha ([from WebGL](/wiki/gpu/webgpu/from-webgl)). A port that makes the same draw calls is not guaranteed to be faster. Brandon Jones, who implements WebGPU features in Chrome, wrote in 2024 that with equal workloads "you may ... still find that the WebGPU code is slower than expected". He gave one possible cause, "a poorly optimized path in our implementation", while WebGPU was "still relatively new". A library avoids the port for code written against it: Three.js's `WebGPURenderer` "tries to use a WebGPU backend if the browser supports WebGPU" and otherwise draws with WebGL 2, though custom materials built on `ShaderMaterial`, `RawShaderMaterial` or `onBeforeCompile()`, and post-processing built on `EffectComposer`, must be rewritten for it ([libraries](/wiki/gpu/libraries)).

## A WebGL 2 fallback

```js
async function initGpu(canvas) {
  const adapter = await navigator.gpu?.requestAdapter();
  // A fallback adapter, often a software renderer, is slow: skip it while WebGL 2 is an option.
  if (adapter && !adapter.info?.isFallbackAdapter) {
    const device = await adapter.requestDevice();
    const context = canvas.getContext('webgpu');
    context.configure({ device, format: navigator.gpu.getPreferredCanvasFormat() });
    return { api: 'webgpu', device, context };
  }
  const gl = canvas.getContext('webgl2');
  if (gl) return { api: 'webgl2', gl };
  throw new Error('Neither WebGPU nor WebGL 2 is available');
}
```

- `navigator.gpu` exists only in secure contexts (HTTPS pages and localhost), and `requestAdapter()` "never rejects" but can resolve to `null`; both cases fall through to WebGL 2.
- The specification defines a fallback adapter by its "significant performance caveats", and the explainer says `isFallbackAdapter` exists "so applications with fallback paths (like WebGL or 2D canvas) can avoid slow software implementations".
- A canvas keeps the first kind of context it is given and returns `null` for any other, so `'webgpu'` is requested only once a device exists.
- A program written within compatibility mode's limits can pass `{ featureLevel: 'compatibility' }` to `requestAdapter()` and keep devices that would otherwise take the WebGL 2 path ([what to plan for](/wiki/gpu/future#what-to-plan-for)).

## When neither is needed

The Canvas 2D API covers "animation, game graphics, data visualization, photo manipulation, and real-time video processing", CSS animations of `transform` and `opacity` are "handled by the compositor alone" (the browser stage that assembles the page from layers already on the GPU), and a `<video>` element plays video. WebGL and WebGPU earn their cost when the work needs shaders of its own.

## Related

- [WebGPU](/wiki/gpu/webgpu): the API's objects, and its [Status](/wiki/gpu/webgpu#status).
- [WebGL](/wiki/gpu/webgl): how it works, and its [Status](/wiki/gpu/webgl#status).
- [From WebGL to WebGPU](/wiki/gpu/webgpu/from-webgl): what changes in a port.
- [Libraries](/wiki/gpu/libraries): Three.js, Babylon.js and the rest.
- [Where WebGL and WebGPU are going](/wiki/gpu/future): features in progress.
- [Pushing work onto the GPU](/wiki/gpu/compute): what compute shaders are for.

## Sources

- W3C GPU for the Web Working Group, [WebGPU](https://gpuweb.github.io/gpuweb/), Editor's Draft of 18 December 2026, read 2026-12-20
- GPU for the Web Community Group, [WebGPU Explainer](https://gpuweb.github.io/gpuweb/explainer/), draft report of 18 December 2026, read 2026-12-20
- Khronos WebGL Working Group, [WebGL 2.0 Specification](https://registry.khronos.org/webgl/specs/latest/2.0/), editor's draft of 30 June 2026, and its [Web IDL](https://registry.khronos.org/webgl/specs/latest/2.0/webgl2.idl), read 2026-12-20
- Khronos WebGL Working Group, [WebGL Specification, Version 1.0](https://registry.khronos.org/webgl/specs/1.0.0/) (10 February 2011), [WebGL 2 Specification, Version 2.0.0](https://registry.khronos.org/webgl/specs/2.0.0/) (11 April 2017) and the [WebGL 1.0 Web IDL](https://registry.khronos.org/webgl/specs/latest/1.0/webgl.idl), for the context defaults, read 2026-12-20
- Khronos WebGL Working Group, [WebGL 2.0 Compute](https://registry.khronos.org/webgl/specs/latest/2.0-compute/), editor's draft marked obsolete, read 2026-12-20
- Khronos, [WebGL Extension Registry](https://registry.khronos.org/webgl/extensions/), read 2026-12-20
- HTML Living Standard, [the canvas element](https://html.spec.whatwg.org/multipage/canvas.html), read 2026-12-20
- Immersive Web Working Group, [WebXR/WebGPU binding explainer](https://github.com/immersive-web/webxr-webgpu-binding/blob/main/explainer.md), read 2026-12-20
- B. Jones, [WebGPU/WebGL performance comparison best practices](https://toji.dev/webgpu-best-practices/webgl-performance-comparison), updated 4 June 2024, read 2026-12-20
- Babylon.js documentation, [WebGPU Snapshot Rendering](https://doc.babylonjs.com/setup/support/webGPU/webGPUOptimization/webGPUSnapshotRendering), read 2026-12-20
- F. Beaufort, [WebGPU is now supported in major browsers](https://web.dev/blog/webgpu-supported-major-browsers), web.dev, 25 November 2025, for snapshot rendering's use of render bundles, read 2026-12-20
- Three.js documentation, [WebGPURenderer](https://threejs.org/docs/pages/WebGPURenderer.html), and the manual's [WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer.html) page, read 2026-12-20
- MDN, [Canvas API](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API), read 2026-12-20
- web.dev, [Stick to compositor-only properties and manage layer count](https://web.dev/articles/stick-to-compositor-only-properties-and-manage-layer-count), read 2026-12-20
- This wiki's run of the fallback in headless Chrome on 20 December 2026, with the harness in the repository's `scripts/gpu-probe/` (sample `webgl-or-webgpu.html`)
