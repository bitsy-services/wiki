---
title: "Where WebGL and WebGPU are going"
weight: 90
---

As of December 2026, WebGL 2, from 2017, is still the newest version of WebGL. Khronos maintains it and approves the odd extension, but dropped a draft that would have added compute shaders (GPU programs that calculate rather than draw) and left them to WebGPU. New GPU capabilities reach the web through WebGPU, in pieces a program checks for before use: optional features it must request, limits it can raise, extensions to the WebGPU Shading Language (WGSL) and additions to the core API. The next ones are drafts, some with experiments behind flags: bindless resources (any texture by index), multi-draw indirect (many GPU-written draws in one call), subgroup matrices (small matrix multiplies on GPUs' matrix units) and texel buffers (compact typed buffers). Ray tracing and mesh shaders (compute-style geometry stages) are open requests without a proposal. Plan on WebGPU with a WebGL 2 fallback while the audience needs one, and detect each optional feature rather than assume it.

## How WebGPU grows

An addition to [WebGPU](/wiki/gpu/webgpu) takes one of four forms. A feature is named functionality that a program lists in `requestDevice()`; using one it did not request throws or fails validation, and a shader turns on the feature's WGSL side with a directive such as `enable f16;`. A limit, such as the largest texture size, has a guaranteed default that a program may ask to raise. A WGSL language extension needs no request: `navigator.gpu.wgslLanguageFeatures` lists those available, and a shader declares its use with `requires`. A core addition, such as the `TRANSIENT_ATTACHMENT` texture usage for render targets that can stay in on-chip [tile memory](/wiki/gpu/rendering-pipeline#tile-based-gpus), enters the specification before browsers implement it, and a program tests for it directly: `'TRANSIENT_ATTACHMENT' in GPUTextureUsage`.

Larger additions are drafted as extension documents in the gpuweb repository's `proposals/` directory, or as pull requests to the specification. Until one is merged into the specification, "WebGPU implementations must not expose extension functionality". An implementation may offer a draft behind a flag; Chrome names its experiments `chromium-experimental-…`. The W3C GPU for the Web Working Group publishes WebGPU as a Candidate Recommendation, a W3C stage "intended to gather implementation experience", and its charter planned no later stage, so the specification is revised in place. The charter also asked for "expressions of interest from at least two potential implementors" before a feature goes in. Issues are filed under numbered milestones, worked through in order: 0 and 1 are closed, and "Milestone 5+" holds "items that we're not sure when we'll get to".

## What has landed since 2023

The specification listed eleven optional features when WebGPU first shipped, in 2023, and lists 25 now. The main additions:

| Addition | What it gives |
| --- | --- |
| `subgroups`, `subgroup-size-control`, `subgroup_id` | Operations across a subgroup, the shader invocations a GPU issues one instruction at a time (a warp on Nvidia): sums, broadcasts and shuffles without going through memory |
| Compatibility mode | A restricted subset for OpenGL ES 3.1 and Direct3D 11 |
| Immediates, `var<immediate>` | Small data set between draws without a buffer, in the core API rather than as a feature: 64 bytes by default, "the size of a 4×4 matrix of f32 values" |
| `clip-distances`, `dual-source-blending`, `primitive-index` | Rendering features of Vulkan, Metal and Direct3D: user-defined clip planes, a blend that takes two outputs of one fragment shader (the per-pixel stage), and the index of the point, line or triangle being shaded |
| `texture-formats-tier1` and `tier2`, sliced 3D and unaligned compression | More formats, compressed volume textures, compressed textures of any size |
| `TRANSIENT_ATTACHMENT` | Render targets that can stay in on-chip tile memory |
| `atomic-vec2u-min-max` | 64-bit atomic minimum and maximum |

WGSL also gained language extensions such as `linear_indexing` (a compute shader run's position in its grid as one number rather than three), `swizzle_assignment` (writing some components of a vector in one statement, as in `v.xz = vec2(1,2);`) and `buffer_view` (memory a shader can read as several different types). `shader-f16` was already in the 2023 list.

## What is in progress

| Capability | What it would allow | Stage, December 2026 |
| --- | --- | --- |
| Bindless resources | A shader indexes any texture in one large table, not only those bound for a draw | Draft, Milestone 2; a Chrome experiment for textures, behind a flag |
| Multi-draw indirect | One call issues many draws whose arguments and count a compute shader wrote | Draft pull request open since 2021, Milestone 2; a Chrome experiment since 2024. A Dawn developer wrote in January 2026, "I think it is blocked on our migration to Metal Argument Buffers", and in April that the migration was "on hold" and the work "isn't currently highly prioritized" |
| Subgroup matrices | Small matrix multiplies on GPUs' matrix units | Draft based on a Chromium experiment, Milestone 3 |
| Texel buffers | Buffers read and written like a one-dimensional texture, for compact 8- and 16-bit data | Draft, Milestone 3 |
| 64-bit atomics | All atomic operations on 64-bit values | No open proposal or issue beyond the merged minimum and maximum; "no near term plans" for a 64-bit integer type |
| Ray tracing | Hardware-accelerated ray tracing | Open request since 2020, Milestone 4, no proposal; a narrower October 2026 request for WGSL ray queries, without ray-tracing pipelines, is in Milestone 3 |
| Mesh shaders | Compute-like stages that emit geometry | Open request since 2022, Milestone 4, no proposal |

wgpu, Firefox's implementation, has ray tracing and mesh shaders as experiments for native programs.

## Around WebGPU

**WebXR.** WebXR is the web's API for virtual- and augmented-reality headsets. The Immersive Web Working Group's WebXR/WebGPU Binding Module, an Editor's Draft, renders a headset session through `XRGPUBinding`, and `requestAdapter()` accepts `xrCompatible: true` for it. WebKit shipped WebGPU rendering for WebXR on visionOS in December 2025; Chrome Status, updated in October 2026, reports Meta shipping it in the Quest Browser and lists Chrome itself as "No active development".

**WebNN.** WebGPU's explainer leaves "specialized machine learning hardware" out of its goals. The Web Neural Network API (WebNN) takes a whole [neural network](/wiki/ai/neural-network) graph of standard operations and leaves the choice of device to the browser, as "an abstraction across GPU, CPU, and dedicated ML accelerator hardware" such as a neural processing unit (NPU). It can share a `GPUDevice` and hand tensors, the multi-dimensional arrays a network computes on, to WebGPU as buffers, with "no guarantee" that this is zero-copy. Edge's origin trial of it, a time-limited trial that lets registered sites use an unfinished feature, expired on 11 August 2026, and Chrome Status, last updated in April 2026, lists it as "Proposed" ([machine learning](/wiki/gpu/compute/machine-learning#status)).

**Outside the browser.** Dawn, Chromium's implementation, and wgpu also ship as libraries for native programs ([native WebGPU](/wiki/gpu/webgpu/native)).

## WebGL: new extensions, no new version

Khronos's registry lists no WebGL version after 2.0, and its obsolete WebGL 2.0 Compute draft calls WebGPU "the path forward for compute shaders on the web" ([WebGL's Status](/wiki/gpu/webgl#status)). The WebGL 2 specification is still edited, last on 30 June 2026, and extensions still advance. `WEBGL_shader_pixel_local_storage`, from contributors at Google, Mozilla, Apple and others, became community approved in August 2026. It "exposes the `ANGLE_shader_pixel_local_storage` functionality to WebGL", which gives fragment shaders a way "to load and store user-defined data associated with the pixel being covered", data that persists across the draws between `beginPixelLocalStorageWEBGL()` and `endPixelLocalStorageWEBGL()`. That serves tasks such as programmable blending, in which the shader, not fixed hardware, mixes each new colour with the one already drawn.

## What to plan for

Build on WebGPU, with a WebGL 2 path or a library while the audience needs one ([WebGL or WebGPU?](/wiki/gpu/webgl-or-webgpu)). Treat every addition as optional: ask for the lowest feature level (core or compatibility) the program supports, as the specification recommends, request only the features it has code for, and branch on the device.

```js
// Ask for the lowest feature level the program supports.
const adapter = await navigator.gpu?.requestAdapter({ featureLevel: 'compatibility' });
if (!adapter) throw new Error('No WebGPU adapter: take the WebGL 2 path');
// Request only the optional features the code below has a path for.
const requiredFeatures = ['shader-f16'].filter((name) => adapter.features.has(name));
const device = await adapter.requestDevice({ requiredFeatures });
// Branch on what this device has, never on the browser's name or version.
const f16 = device.features.has('shader-f16');
const module = device.createShaderModule({ code: `
  ${f16 ? 'enable f16;' : ''}
  alias real = ${f16 ? 'f16' : 'f32'};
  @group(0) @binding(0) var<storage, read_write> data: array<real>;
  @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
    if (id.x < arrayLength(&data)) { data[id.x] *= real(2); }
  }
` });
```

If the program also has a WebGL 2 path, skip a fallback adapter (often a slow software renderer), as [the WebGL 2 fallback](/wiki/gpu/webgl-or-webgpu#a-webgl-2-fallback) does.

Decide on compatibility mode early: it restricts the code even on capable hardware. The device above reports 0 for `maxStorageBuffersInVertexStage`, so a vertex shader cannot bind the storage buffers that compute shaders write and must receive that data as per-vertex or per-instance attributes, as in the [particle simulation](/wiki/gpu/compute). Asking for a higher `maxStorageBuffersInVertexStage` in `requiredLimits`, or adding `'core-features-and-limits'` to the request, lifts that where the hardware allows, at the cost of a second code path.

Do not schedule work on a draft; ship today's fallback:

- **Bindless:** a texture array. Brandon Jones, who implements WebGPU features in Chrome, falls back to one in his bindless demo; WebGPU guarantees only 256 layers, all the same size.
- **Multi-draw indirect:** one `drawIndirect()` per possible draw, culled ones given an instance count of zero, which Dawn's documentation says "wastes CPU and GPU resources" ([what WebGPU lacks](/wiki/gpu/compute/gpu-driven-rendering#what-webgpu-lacks)).
- **Matrix work:** subgroups, themselves an optional feature.

For a headset, render with WebGL until the WebXR/WebGPU binding is in the browsers the project targets. For a model, plan on a WebGPU runtime ([machine learning](/wiki/gpu/compute/machine-learning)) rather than on WebNN, which no browser enables by default.

## Related

- [WebGL or WebGPU?](/wiki/gpu/webgl-or-webgpu): the decision today.
- [WebGPU](/wiki/gpu/webgpu): the API, and its [Status](/wiki/gpu/webgpu#status).
- [WebGL](/wiki/gpu/webgl): the API, and its [Status](/wiki/gpu/webgl#status).
- [GPU-driven rendering](/wiki/gpu/compute/gpu-driven-rendering): what multi-draw indirect would speed up.
- [Machine learning on the GPU](/wiki/gpu/compute/machine-learning): WebGPU and WebNN for models.
- [WebGPU outside the browser](/wiki/gpu/webgpu/native): Dawn, wgpu and Node.

## Sources

- W3C GPU for the Web Working Group, [WebGPU](https://gpuweb.github.io/gpuweb/), Editor's Draft of 18 December 2026, and its versions of [5 May 2023](https://www.w3.org/TR/2023/WD-webgpu-20230505/) and [19 December 2024](https://www.w3.org/TR/2024/CR-webgpu-20241219/), read 2026-12-20
- W3C GPU for the Web Working Group, [WebGPU Shading Language](https://gpuweb.github.io/gpuweb/wgsl/), Editor's Draft of 18 December 2026, and its versions of [3 May 2023](https://www.w3.org/TR/2023/WD-WGSL-20230503/) and [19 December 2024](https://www.w3.org/TR/2024/CR-WGSL-20241219/), read 2026-12-20
- GPU for the Web Community Group, [WebGPU Explainer](https://gpuweb.github.io/gpuweb/explainer/), draft report of 18 December 2026, read 2026-12-20
- W3C, [GPU for the Web Working Group Charter](https://www.w3.org/2025/01/gpuweb-charter.html), read 2026-12-20
- gpuweb repository, [proposals index](https://github.com/gpuweb/gpuweb/blob/main/proposals/README.md) and the proposals for [bindless](https://github.com/gpuweb/gpuweb/blob/main/proposals/bindless.md), [subgroup matrices](https://github.com/gpuweb/gpuweb/blob/main/proposals/subgroup-matrix.md), [texel buffers](https://github.com/gpuweb/gpuweb/blob/main/proposals/texel-buffers.md) and [64-bit atomics](https://github.com/gpuweb/gpuweb/blob/main/proposals/atomic-64-min-max.md), read 2026-12-20
- gpuweb repository, [milestones](https://github.com/gpuweb/gpuweb/milestones), issues [#380](https://github.com/gpuweb/gpuweb/issues/380) (bindless), [#1354](https://github.com/gpuweb/gpuweb/issues/1354) and pull request [#2315](https://github.com/gpuweb/gpuweb/pull/2315) (multi-draw indirect), [#4195](https://github.com/gpuweb/gpuweb/issues/4195) (subgroup matrices), [#5334](https://github.com/gpuweb/gpuweb/issues/5334) (texel buffers), [#535](https://github.com/gpuweb/gpuweb/issues/535) (ray tracing), [#11055](https://github.com/gpuweb/gpuweb/issues/11055) (ray queries) and [#3015](https://github.com/gpuweb/gpuweb/issues/3015) (mesh shaders), read 2026-12-20
- F. Beaufort, [What's New in WebGPU](https://developer.chrome.com/docs/web-platform/webgpu/news), Chrome for Developers, the series index and its posts for Chrome 120, 131, 134, 139, 146, 149–150 and 155–156, read 2026-12-20
- F. Beaufort and C. Wallez, [What's next for WebGPU](https://developer.chrome.com/blog/next-for-webgpu), Chrome for Developers, 21 November 2024, read 2026-12-20
- B. Jones, [Experimenting with Bindless Textures in WebGPU](https://toji.dev/2026/10/06/webgpu-bindless.html), 6 October 2026, read 2026-12-20
- Dawn, [Multi Draw Indirect](https://dawn.googlesource.com/dawn/+/refs/heads/main/docs/dawn/features/multi_draw_indirect.md) and [Subgroup Matrix](https://dawn.googlesource.com/dawn/+/refs/heads/main/docs/dawn/features/subgroup_matrix.md) feature documents, read 2026-12-20
- wgpu 31.0.0 documentation, [Mesh Shading](https://wgpu.rs/doc/wgpu/documentation/extensions/mesh_shading/index.html) and [Ray Tracing](https://wgpu.rs/doc/wgpu/documentation/extensions/ray_tracing/index.html) extensions, read 2026-12-20
- Immersive Web Working Group, [WebXR/WebGPU Binding Module - Level 1](https://immersive-web.github.io/webxr-webgpu-binding/), Editor's Draft, and its [explainer](https://github.com/immersive-web/webxr-webgpu-binding/blob/main/explainer.md), read 2026-12-20
- WebKit, [WebKit Features for Safari 26.2](https://webkit.org/blog/17640/webkit-features-for-safari-26-2/), 12 December 2025, read 2026-12-20
- W3C Web Machine Learning Working Group, [Web Neural Network API](https://webmachinelearning.github.io/webnn/), Editor's Draft of 20 November 2026, read 2026-12-20
- Chrome Platform Status, [WebNN](https://chromestatus.com/feature/5176273954144256) and [WebXR/WebGPU integration](https://chromestatus.com/feature/5077077997649920), read 2026-12-20; Microsoft Edge, [WebNN origin trial](https://developer.microsoft.com/microsoft-edge/origin-trials/trials/19857284-cf52-484b-8b09-8ca50ac9dccb), read 2026-12-20
- Khronos WebGL Working Group, [WebGL specifications](https://registry.khronos.org/webgl/specs/latest/), [WebGL 2.0 Compute](https://registry.khronos.org/webgl/specs/latest/2.0-compute/) and [`WEBGL_shader_pixel_local_storage`](https://registry.khronos.org/webgl/extensions/WEBGL_shader_pixel_local_storage/) (revision 7), read 2026-12-20
- ANGLE (Almost Native Graphics Layer Engine) project, [`ANGLE_shader_pixel_local_storage`](https://chromium.googlesource.com/angle/angle/+/refs/heads/main/extensions/ANGLE_shader_pixel_local_storage.txt), the extension that `WEBGL_shader_pixel_local_storage` exposes, read 2026-12-20
- This wiki's runs of the feature-detection code under Dawn and in headless Chrome on 20 December 2026, with the harness in the repository's `scripts/gpu-probe/` (sample `future.mjs`)
