---
title: "Porting WebGL to WebGPU"
weight: 60
---

Porting WebGL code to WebGPU changes the programming model more than the syntax. WebGL's global state, which `bind*`, `enable` and `uniform*` calls change before each draw, becomes objects created up front: a render pipeline fixes the shaders and the drawing state, and bind groups attach buffers and textures to it. Uniforms become bytes in buffers, the OpenGL Shading Language (GLSL) becomes the [WebGPU Shading Language (WGSL)](/wiki/gpu/webgpu/wgsl), and calls that answered at once, such as `getError()` and `readPixels()`, become promises. Port in this order: get a WebGPU device drawing beside the WebGL code, move buffers and textures, then shaders and pipelines, then framebuffers, which become render passes, and check the four conventions that change the picture without an error: depth range, y direction, canvas alpha and sRGB. If Three.js or Babylon.js does the drawing, switch to its WebGPU renderer instead; with Three.js, that means rewriting any custom materials and post-processing, which may not yet be worth it ([below](#a-staged-port)).

## What maps to what

| WebGL | WebGPU |
| --- | --- |
| `canvas.getContext('webgl2')` | `navigator.gpu.requestAdapter()` for a GPU, `adapter.requestDevice()` for the device that creates everything else, then `canvas.getContext('webgpu').configure({ device, format })` |
| a program, plus `enable()`, `blendFunc()`, `depthFunc()`, `cullFace()` | a render pipeline from `device.createRenderPipeline()`: shaders, vertex layout, primitive type, culling, depth test, blending and target formats, fixed at creation |
| `uniform*()` calls and uniform blocks | a uniform buffer written with `queue.writeBuffer()` and attached through a bind group |
| `vertexAttribPointer()`, vertex array objects | the pipeline's `vertex.buffers` layout, and `setVertexBuffer()` before a draw |
| framebuffer objects and `clear()` | a render pass, a run of draws begun by `beginRenderPass()` with its attachments and `loadOp: 'clear'` |
| `texImage2D()` | `queue.writeTexture()` for bytes, `queue.copyExternalImageToTexture()` for images, video and canvases |
| `readPixels()` | `copyTextureToBuffer()`, then `buffer.mapAsync()` |
| `getError()` | `pushErrorScope()` and `popErrorScope()`, or the device's `uncapturederror` event |
| `finish()` | `device.queue.onSubmittedWorkDone()` |
| transform feedback | a [compute shader](/wiki/gpu/webgpu/compute-shader) writing a storage buffer, a buffer shaders can write |
| `getParameter()` for limits | `adapter.limits`; a value better than the default (higher for a maximum, lower for an alignment) has to be requested in `requestDevice({ requiredLimits })` |

## Four differences that change the picture

### Depth range

WebGL keeps the points whose [clip-space](/wiki/gpu/rendering-pipeline#what-the-vertex-shader-must-output) z lies between −w and w; WebGPU keeps 0 to w. Clip space is where the vertex shader's output position lives, before the division by w. A standard WebGL perspective matrix used unchanged puts everything nearer than 2·near·far/(near + far) at negative z, and WebGPU clips it away: with near 1 and far 10, a quad 1.5 units from the camera vanishes and one 1.9 units away draws. Fix the matrix once, where it is built:

```js
// WebGPU clips z to 0..w: rewrite the z row so that clip z becomes (z + w) / 2.
function fixDepthRange(m) {
  for (let col = 0; col < 4; col++) {
    m[col * 4 + 2] = (m[col * 4 + 2] + m[col * 4 + 3]) / 2;
  }
  return m;
}

const projection = fixDepthRange(perspective(Math.PI / 3, aspect, 1, 10));
```

`perspective()` is whatever builds the column-major WebGL matrix today. The rewrite maps −w..w onto 0..w for perspective and orthographic matrices alike.

### Y direction

Clip space, and the normalized device coordinates it becomes after the division by w, have y pointing up in both APIs. Pixel coordinates, which the viewport transform produces, start at the top-left with y pointing down in WebGPU, and at the bottom-left with y pointing up in WebGL. Check five places:

- **Viewport and scissor.** `setViewport()` and `setScissorRect()` measure from the top.
- **Fragment position.** `@builtin(position).y` counts down where `gl_FragCoord.y` counted up.
- **Render targets.** A render pass writes the top of the picture into a texture's first rows, where WebGL writes the bottom: a draw into the top half of an 8-row texture fills rows 0 to 3 in WebGPU and rows 4 to 7 in WebGL. A full-screen pass that computes texture coordinates as `pos * 0.5 + 0.5`, which is right in WebGL, therefore samples a WebGPU render target upside down; `vec2f(pos.x, -pos.y) * 0.5 + 0.5` is right.
- **Read-backs.** Drop any row flip from read-back code, since `copyTextureToBuffer()` returns the top row first, and step through rows by its `bytesPerRow`, a multiple of 256.
- **Uploads.** Both APIs store an uploaded image's top row first, and `UNPACK_FLIP_Y_WEBGL` becomes `flipY: true` in the source of `copyExternalImageToTexture()`; `writeTexture()` has no flip, so reverse typed-array rows in JavaScript.

### Canvas alpha

A WebGL canvas has an alpha channel holding premultiplied alpha by default, so a transparent clear shows the page behind it. A WebGPU canvas defaults to `alphaMode: 'opaque'`, which ignores alpha, and the same clear shows black. Ask for premultiplied alpha when configuring the canvas:

```js
context.configure({ device, format, alphaMode: 'premultiplied' });
```

WebGPU has no unpremultiplied mode. A WebGL page created with `premultipliedAlpha: false` has to multiply its colour by alpha in the last shader, keeping each channel at or below alpha: the specification leaves the compositing of larger values undefined.

### sRGB

Colours come out the same when texture formats map one to one: WebGL's `RGBA8` is `rgba8unorm`, and `SRGB8_ALPHA8`, which decodes to linear values when sampled, is `rgba8unorm-srgb`. `getPreferredCanvasFormat()` returns `rgba8unorm` or `bgra8unorm`, which display what the shader writes unchanged, as WebGL's canvas does. A canvas cannot be configured with an `-srgb` format; to have the GPU encode linear output for display, render through an `-srgb` view, which reads the same memory as an sRGB format:

```js
context.configure({ device, format, viewFormats: [`${format}-srgb`] });
const view = context.getCurrentTexture().createView({ format: `${format}-srgb` });
```

The pipeline that draws into the view must name the same `-srgb` format in its `targets`. Then delete any gamma encoding the WebGL shader did by hand. A shader that writes `pow(0.5, 1.0 / 2.2)` for a linear mid-grey shows 186 of 255 in WebGL; through an `-srgb` view it shows 222, encoded twice, while writing plain 0.5 shows 188.

## Shaders

Translate the shaders by hand, one at a time, and keep WGSL as the source from then on. Neither Naga nor Tint, the shader translators of wgpu and Chromium, takes WebGL's GLSL as written. Naga reads GLSL only with Vulkan's rules, and its parser accepts `#version 440`, `450` or `460` but not `300 es`. Tint reads WGSL and SPIR-V, the binary intermediate language Khronos specifies for Vulkan, OpenGL and OpenCL, but no GLSL. glslang, the Khronos reference front end that compiles GLSL to SPIR-V, refuses an ES shader below version 310 with `ES shaders for SPIR-V require version 310 or higher`. Both automatic routes, Naga from Vulkan-style GLSL and glslang to SPIR-V for Tint, start with the edits a hand translation makes anyway: a newer `#version`, loose uniforms moved into blocks, and `binding` numbers on every resource.

## What has no direct equivalent

- **The default framebuffer.** `getCurrentTexture()` hands out a new canvas texture each frame, starting as transparent black; depth and multisampled textures are yours to create. There is no `preserveDrawingBuffer`: to keep a picture across frames, render into your own texture and draw it to the canvas, or copy it after configuring the canvas with `usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST`.
- **Wide lines and large points.** WebGPU draws lines one pixel wide and points as one pixel, with no `lineWidth()` or `gl_PointSize`; draw each segment or point as two triangles placed by the vertex shader. WebGL guaranteed only width 1.
- **`generateMipmap()`.** Fill each level yourself with a render or compute pass that downsamples the level above.
- **State queries.** Nothing answers what is bound or whether blending is on, because pipelines are immutable and pass state ends with the pass; track it in your own code. Bindings and vertex inputs are numbers, with no `getUniformLocation()`, so keep the numbers in WGSL and JavaScript in step.
- **Resizing.** A buffer's or texture's size, usage and format are fixed; where WebGL code called `bufferData()` or `texImage2D()` again, create a new object.

## A staged port

1. Keep WebGL as the fallback. Use WebGPU only when `navigator.gpu` exists, `requestAdapter()` returns an adapter, and `adapter.info.isFallbackAdapter` is false, since a software adapter may be slower than hardware WebGL. Which browsers qualify is under [status](/wiki/gpu/webgpu#status).
2. Put both behind one renderer interface and port resource creation: buffers, textures, samplers.
3. Port the shaders, and group the uniforms into buffers by how often they change (per frame, per material, per object), with a bind group each.
4. Create every pipeline at load time, one per combination of shaders and state the WebGL code switched between.
5. Turn framebuffers into render pass descriptors, apply the four fixes above, and compare screenshots from the two renderers.
6. Move computation that WebGL did through [workarounds](/wiki/gpu/webgl/gpgpu), such as rendering into float textures or transform feedback, to compute shaders.

If Three.js or Babylon.js draws for you, switch to its WebGPU renderer instead; [choosing a library](/wiki/gpu/libraries) compares them. Three.js's `WebGPURenderer` falls back to WebGL 2 by itself, but supports neither custom materials built on `ShaderMaterial`, `RawShaderMaterial` or `onBeforeCompile()` nor post-processing built on `EffectComposer`. Its manual says those materials must be ported to node materials and the Three.js Shading Language (TSL), written in JavaScript, and that post-processing effects are now written in TSL, in a new post-processing stack. A project that uses either can stay on `WebGLRenderer` until a WebGPU feature, such as compute, is worth that rewrite. Babylon.js's `WebGPUEngine` needs only an asynchronous `initAsync()`.

## Related

- [WebGPU](/wiki/gpu/webgpu): the objects named above, and the [status](/wiki/gpu/webgpu#status) of implementations.
- [WGSL](/wiki/gpu/webgpu/wgsl): the shading language, with a GLSL-to-WGSL table.
- [The rendering pipeline](/wiki/gpu/rendering-pipeline#conventions-that-differ-between-webgl-and-webgpu): the depth and y conventions of both APIs in one table, beside the ones they share.
- [Drawing a triangle with WebGPU](/wiki/gpu/webgpu/first-triangle): the WebGPU setup from scratch.
- [WebGL or WebGPU?](/wiki/gpu/webgl-or-webgpu): whether a project should move at all.
- [WebGPU best practices](/wiki/gpu/webgpu/best-practices): a straight port can run slower than the WebGL original until its data is reorganized.
- [Debugging and profiling WebGPU](/wiki/gpu/webgpu/debugging): error scopes and labels in practice.

## Sources

- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), Candidate Recommendation Draft of 16 November 2026, read 2026-12-20: coordinate systems, primitive clipping and rasterization, canvas configuration and alpha modes, `-srgb` formats, copies, error scopes
- W3C, [WebGPU Shading Language](https://www.w3.org/TR/WGSL/), Candidate Recommendation Draft of 28 November 2026, read 2026-12-20: the `position` built-in
- W3C, [WebGPU Explainer](https://gpuweb.github.io/gpuweb/explainer/), read 2026-12-20: why WebGPU replaced `getError()` with error scopes, and fallback adapters
- Khronos, [WebGL 1.0 Specification](https://registry.khronos.org/webgl/specs/latest/1.0/), read 2026-12-20: context attributes, `UNPACK_FLIP_Y_WEBGL`, the drawing buffer
- Khronos, OpenGL ES 3 reference pages: [`glDepthRangef`](https://registry.khronos.org/OpenGL-Refpages/es3.0/html/glDepthRangef.xhtml), [`glLineWidth`](https://registry.khronos.org/OpenGL-Refpages/es3.0/html/glLineWidth.xhtml), [`glReadPixels`](https://registry.khronos.org/OpenGL-Refpages/es3.0/html/glReadPixels.xhtml), [`gl_FragCoord`](https://registry.khronos.org/OpenGL-Refpages/es3.0/html/gl_FragCoord.xhtml), read 2026-12-20
- F. Beaufort (Google), [From WebGL to WebGPU](https://developer.chrome.com/docs/web-platform/webgpu/from-webgl-to-webgpu), Chrome for Developers, published 19 September 2023, updated 16 September 2025, read 2026-12-20
- WebGPU Fundamentals, [WebGPU from WebGL](https://webgpufundamentals.org/webgpu/lessons/webgpu-from-webgl.html), read 2026-12-20
- gfx-rs, [Naga README](https://github.com/gfx-rs/wgpu/blob/trunk/naga/README.md) and the GLSL front end's [`parser.rs`](https://github.com/gfx-rs/wgpu/blob/trunk/naga/src/front/glsl/parser.rs), read 2026-12-20 (read, not run)
- Google, [Dawn README](https://github.com/google/dawn/blob/main/README.md) and [Tint architecture](https://github.com/google/dawn/blob/main/docs/tint/arch.md), read 2026-12-20
- Khronos, glslang [README](https://github.com/KhronosGroup/glslang/blob/main/README.md) and [`ShaderLang.cpp`](https://github.com/KhronosGroup/glslang/blob/main/glslang/MachineIndependent/ShaderLang.cpp), read 2026-12-20 (read, not run)
- Khronos, [SPIR-V Registry](https://registry.khronos.org/SPIR-V/) and the [`GL_KHR_vulkan_glsl`](https://github.com/KhronosGroup/GLSL/blob/main/extensions/khr/GL_KHR_vulkan_glsl.txt) extension, read 2026-12-20
- three.js, [WebGPURenderer](https://threejs.org/docs/pages/WebGPURenderer.html) in the API documentation and [WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer.html) in the manual, read 2026-12-20
- Babylon.js, [WebGPU Support](https://doc.babylonjs.com/setup/support/webGPU), read 2026-12-20
- This wiki's test runs, 20 December 2026: the depth fix and the row order of a WebGPU render under Dawn in Node (`scripts/gpu-probe/samples/webgpu-from-webgl.mjs`); canvas alpha, sRGB views and copies into a canvas texture in headless Chrome (`scripts/gpu-probe/samples/webgpu-from-webgl-canvas.html`); `readPixels()` against `copyTextureToBuffer()` row order in headless Chrome (`scripts/gpu-probe/samples/webgpu-from-webgl-rows.html`)
