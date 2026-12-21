---
title: "WebGL"
weight: 50
bookCollapseSection: true
---

WebGL is a JavaScript binding of OpenGL ES, a graphics API from the Khronos Group, for drawing into a `<canvas>` element. WebGL 1 follows OpenGL ES 2.0, and WebGL 2 follows OpenGL ES 3.0. A page asks the canvas for a context, an object holding a set of bindings. The code binds buffers, textures, a framebuffer and a shader program into it, and each draw call runs that program on whatever is bound at that moment. The program's shaders, small programs for the GPU, are written in the OpenGL ES form of the OpenGL Shading Language (GLSL). WebGL is still worth using where a project must run without WebGPU ([Status](#status)) or already has working WebGL code. New projects, and anything that computes, are better started in WebGPU; [WebGL or WebGPU?](/wiki/gpu/webgl-or-webgpu) weighs the choice.

## The objects a draw call reads

| Object | What it is | What a draw call takes from it |
| --- | --- | --- |
| Buffer | An array of bytes in GPU memory, such as vertex positions | The vertices and indices the vertex array object points at |
| Shader and program | A vertex shader places each vertex; a fragment shader colours each pixel a triangle covers; a program is the two linked | The code that runs, chosen with `useProgram` |
| Vertex array object | Which buffer feeds each attribute, a vertex shader input, and how, plus the index buffer | Every vertex input, restored by `bindVertexArray` |
| Uniform | A shader input with one value for the whole draw, stored in the program or, in WebGL 2, in a buffer | The values set with `uniform*` calls, or the buffers bound with `bindBufferBase` or `bindBufferRange` |
| Texture | An image, or any 2D or 3D array of values, bound to a numbered texture unit | The texture on the unit that each of the program's samplers (shader variables that read a texture) points at |
| Framebuffer | A set of textures or renderbuffers (images that can be drawn into but not read by a shader) to draw into instead of the canvas | Where the pixels go: the bound framebuffer, or the canvas when it is `null` |

The context also holds settings such as the viewport (the rectangle of pixels that drawing maps onto), blending (mixing a new colour with the one already there) and depth testing (which usually keeps the nearest surface). Every binding is global: a function that binds a different texture or framebuffer changes what every later draw reads or writes, until something binds another.

## What WebGL 2 adds

Write new WebGL code for WebGL 2, which every major browser has ([Status](#status)); this section's guides use it. WebGL 2, requested with `getContext('webgl2')`, is not entirely backwards compatible, though error-free WebGL 1 code that uses no extensions often runs unchanged. It makes standard what WebGL 1 offered as extensions, such as vertex array objects, instanced drawing (many copies of a mesh in one call), multiple render targets (one draw writing to several textures) and floating-point textures. From OpenGL ES 3.0 it adds GLSL ES 3.00, 3D textures and texture arrays, integer textures, uniform buffers, `texStorage2D` (allocating a texture once, with a format and size that cannot change), transform feedback (capturing a vertex shader's outputs into a buffer), and pixel buffer objects and fences, which together read results back without blocking.

## Extensions

An extension adds a capability some GPUs or browsers lack. `gl.getSupportedExtensions()` lists those on offer; `gl.getExtension(name)` enables one and returns an object holding any constants and functions it adds, or `null`. A supported extension does nothing until enabled. Among those a WebGL 2 context can offer:

- `EXT_color_buffer_float`, to render into floating-point textures, which the texture route of [computing with WebGL](/wiki/gpu/webgl/gpgpu) needs.
- `OES_texture_float_linear`, to filter 32-bit floating-point textures.
- `KHR_parallel_shader_compile`, to ask whether a shader has finished compiling, or a program linking, without waiting for it.
- `WEBGL_compressed_texture_s3tc`, `WEBGL_compressed_texture_etc`, `WEBGL_compressed_texture_astc` and `EXT_texture_compression_bptc`, the GPUs' compressed texture formats, of which a device may offer only some.
- `WEBGL_lose_context`, to lose the context on purpose and test recovery.

Which ones a context offers depends on the browser and the device, so code checks each for `null` before use.

## Context loss

The browser can take a context away at any time: after a GPU reset, on a power event on a mobile device, or to reclaim memory. Every object the context made becomes invalid and calls do nothing. The canvas receives a `webglcontextlost` event; if a handler calls `preventDefault()`, the browser restores the context once it can and fires `webglcontextrestored`, handing back the same context object empty, so buffers, textures and programs must be created, and extensions enabled, again. Without that handler the canvas stays blank until the page reloads. [Drawing a triangle with WebGL 2](/wiki/gpu/webgl/first-triangle) shows the handlers.

## How browsers run it

A WebGL call does not go straight to the GPU driver. The browser validates each call and shader and, where graphics run in a separate GPU process, forwards the call there, which is why a call that returns a value from the GPU makes the page wait. A translation layer then maps the calls onto the system's graphics API and rewrites the shaders to match. Often that layer is ANGLE (Almost Native Graphics Layer Engine), an open-source implementation of OpenGL ES that runs on Direct3D, OpenGL or Vulkan on Windows, on Metal on Apple's systems, and on OpenGL or Vulkan elsewhere. ANGLE is Chrome's and Firefox's default WebGL backend on Windows, and WebKit, Safari's engine, runs WebGL on ANGLE's Metal backend. What the underlying API lacks is emulated at a cost; [WebGL best practices](/wiki/gpu/webgl/best-practices) lists the cases to avoid.

## What it cannot do

WebGL 2 stops at OpenGL ES 3.0, so it has no compute shaders: no shader runs over an array without a draw, and none can write to an arbitrary location in a buffer, use atomic operations, or share memory with its other runs. Computation has to be phrased as drawing, as [Computing with WebGL](/wiki/gpu/webgl/gpgpu) shows. WebGL 2.0 Compute, an Intel-led Khronos draft that would have exposed OpenGL ES 3.1's compute shaders, was abandoned in favour of WebGPU ([Status](#status)), so compute shaders on the web are WebGPU's.

## Status

As of 20 December 2026:

- **Browsers.** WebGL 2 is on by default in every major browser: since Chrome 56 (25 January 2017) and Firefox 51 (24 January 2017), Chrome for Android 58, and Safari 15 on macOS and iOS (20 September 2021); Edge has it through Chromium. That makes it available as a fallback where [WebGPU is missing](/wiki/gpu/webgpu#status).
- **Specification.** The Khronos WebGL Working Group keeps the WebGL 1.0 and 2.0 specifications as Editor's Drafts, both last revised on 30 June 2026; the most recent numbered versions are 1.0.3 and 2.0.0.
- **No new versions; extensions continue.** The WebGL 2.0 Compute draft, last edited on 31 March 2021, records that "the decision was made to halt further expansion of the WebGL API, and instead focus the contributors' efforts on the WebGPU specification", calls itself obsolete, and names WebGPU "the path forward for compute shaders on the web". Extensions still move through the Khronos registry: `WEBGL_shader_pixel_local_storage`, which lets fragment shaders keep per-pixel data across draws, was promoted on 20 August 2026 to community approved, the stage at which the registry asks browsers to drop any vendor prefix. [Where WebGL and WebGPU are going](/wiki/gpu/future) follows both.
- **Apple's view.** Apple's Safari 26 release post says WebGPU "supersedes WebGL on macOS, iOS, iPadOS, and visionOS".

## In this section

- [Drawing a triangle with WebGL 2](/wiki/gpu/webgl/first-triangle): a first program, step by step, then canvas sizing and context loss.
- [WebGL best practices](/wiki/gpu/webgl/best-practices): what keeps WebGL code fast and robust.
- [Computing with WebGL](/wiki/gpu/webgl/gpgpu): general computation through fragment shaders and transform feedback.

## Related

- [WebGL or WebGPU?](/wiki/gpu/webgl-or-webgpu): which API a new project should use.
- [WebGPU](/wiki/gpu/webgpu): WebGL's successor, and [porting WebGL code to it](/wiki/gpu/webgpu/from-webgl).
- [The rendering pipeline](/wiki/gpu/rendering-pipeline): what happens between a draw call and the pixels.
- [Three.js, Babylon.js or the raw API?](/wiki/gpu/libraries): libraries that hide the bindings.
- [GPU security in the browser](/wiki/gpu/security): what the browser's validation protects against.

## Sources

- Khronos WebGL Working Group, [WebGL Specification](https://registry.khronos.org/webgl/specs/latest/1.0/) (1.0), Editor's Draft of 30 June 2026, and [version 1.0 of 10 February 2011](https://registry.khronos.org/webgl/specs/1.0.0/), read 20 December 2026
- Khronos WebGL Working Group, [WebGL 2.0 Specification](https://registry.khronos.org/webgl/specs/latest/2.0/), Editor's Draft of 30 June 2026, and [version 2.0.0 of 11 April 2017](https://registry.khronos.org/webgl/specs/2.0.0/), read 20 December 2026
- Khronos WebGL Working Group, [WebGL 2.0 Compute](https://registry.khronos.org/webgl/specs/latest/2.0-compute/), Editor's Draft of 31 March 2021, read 20 December 2026
- Khronos WebGL Working Group, [WebGL Extension Registry](https://registry.khronos.org/webgl/extensions/), read 20 December 2026
- Khronos WebGL Working Group, [WEBGL_shader_pixel_local_storage](https://registry.khronos.org/webgl/extensions/WEBGL_shader_pixel_local_storage/) (revision 7), and ANGLE project, [ANGLE_shader_pixel_local_storage](https://chromium.googlesource.com/angle/angle/+/refs/heads/main/extensions/ANGLE_shader_pixel_local_storage.txt), the extension it exposes, read 20 December 2026
- ANGLE project, [README](https://chromium.googlesource.com/angle/angle/+/HEAD/README.md), read 20 December 2026
- WebKit, [ANGLE and WebGL 2.0 in WebKit](https://trac.webkit.org/wiki/AngleforWebGL), talk notes on the WebKit wiki, and [bug 220076, Enable Metal ANGLE backend for WebGL](https://bugs.webkit.org/show_bug.cgi?id=220076), fixed March 2021, read 20 December 2026
- WebKit, [New WebKit Features in Safari 15](https://webkit.org/blog/11989/new-webkit-features-in-safari-15/), 26 October 2021, and [WebKit Features in Safari 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/), 15 September 2025, read 20 December 2026
- MDN, [browser-compat-data](https://github.com/mdn/browser-compat-data): the support data for [`WebGL2RenderingContext`](https://github.com/mdn/browser-compat-data/blob/main/api/WebGL2RenderingContext.json) and the [release dates](https://github.com/mdn/browser-compat-data/tree/main/browsers) of Chrome, Firefox and Safari, read 20 December 2026
- MDN, [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) and [Using WebGL extensions](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/Using_Extensions), read 20 December 2026
- GFXFundamentals, [WebGL2 Fundamentals](https://webgl2fundamentals.org/webgl/lessons/webgl-fundamentals.html), [WebGL2 What's New](https://webgl2fundamentals.org/webgl/lessons/webgl2-whats-new.html), [WebGL2 Texture Units](https://webgl2fundamentals.org/webgl/lessons/webgl-texture-units.html) and [WebGL2 GPGPU](https://webgl2fundamentals.org/webgl/lessons/webgl-gpgpu.html), read 20 December 2026
