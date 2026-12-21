---
title: "The rendering pipeline"
weight: 20
---

A draw call sends vertices through a fixed sequence of stages. Vertex fetch reads each vertex's attributes, such as its position and colour, from buffers. The vertex shader computes where the vertex lands, as a position in clip space (the coordinates the hardware clips against), plus any values to hand on. Primitive assembly joins the vertices into triangles, lines or points; clipping cuts away whatever lies outside the visible volume; dividing by w (the position's fourth component, which carries its depth for perspective) and the viewport transform turn positions into pixel coordinates. Rasterization finds the pixels each triangle covers and interpolates the vertex shader's outputs across them. The fragment shader computes a colour for each covered pixel. Last, the depth test (which usually keeps the nearest surface), the stencil test (a per-pixel mask) and blending (mixing with the colour already there) decide what reaches the render target, the texture or canvas being drawn. Of these stages, [WebGL](/wiki/gpu/webgl) and [WebGPU](/wiki/gpu/webgpu) let the programmer write only the vertex and fragment shaders. The others are fixed-function hardware, which the code configures but does not program: with calls such as `gl.enable(gl.CULL_FACE)` in WebGL, and in WebGPU with the descriptors of the render pipeline (the compiled shaders with the fixed state they run under) and of the render pass (a batch of draws into the same textures).

## The stages

```text
vertex buffers → vertex fetch → VERTEX SHADER → primitive assembly → clipping
  → divide by w, viewport transform → rasterization → FRAGMENT SHADER
  → depth and stencil tests → blending → render target
```

- **The vertex shader** runs roughly once per vertex. GPUs cache its results, and the WebGPU specification guarantees neither that a repeated vertex index runs again nor that a vertex runs only once, so a shader must not count on how often it runs.
- **Clipping** can split a triangle that crosses the edge of the visible volume into a polygon with new vertices, whose outputs are interpolated from the originals.
- **Rasterization** turns each pixel whose centre lies inside the triangle into a fragment, the input to one invocation (one run) of the fragment shader. With multisampling, which tests several points per pixel to smooth edges, a pixel becomes a fragment if any of its points is inside. Outputs are interpolated with perspective correction unless the shader asks for screen-linear or flat values. Fragments are shaded in 2×2 blocks, so that neighbouring pixels can compare values, which is how texture sampling picks a mip level (a copy of the texture at reduced size). Where a triangle covers part of a block, the rest of the block runs as helper invocations whose results are thrown away, so a triangle covering a single pixel still costs four invocations.
- **The fragment shader** returns colours, or executes `discard` to drop the fragment.

## What the vertex shader must output

One value is required: the clip-space position, a four-component vector marked `@builtin(position)` in the [WebGPU Shading Language (WGSL)](/wiki/gpu/webgpu/wgsl), or `gl_Position` in WebGL's GLSL (OpenGL Shading Language). The hardware clips each primitive to the volume where x, y and z lie between −w and w (z from 0 to w in WebGPU), then divides x, y and z by w to get normalized device coordinates, which run from −1 to 1 across the viewport. Putting each point's depth along the viewing direction into w is what makes distant things smaller. A w of zero is what WGSL calls a dynamic error, one that happens while the shader runs: nothing reports it, and the specification does not say what is drawn.

Every other output, such as a colour or texture coordinates, is interpolated across the primitive and arrives as a fragment shader input. In the fragment shader, `@builtin(position)` holds the fragment's position in pixels, not an interpolated clip-space value.

## Conventions that differ between WebGL and WebGPU

These mismatches raise no error; they draw the wrong picture.

| | WebGL 2 | WebGPU |
| --- | --- | --- |
| Depth kept in normalized device coordinates | −1 to 1 (0 to 1 with the `EXT_clip_control` extension) | 0 to 1 |
| y in normalized device coordinates | up | up |
| Origin of pixel positions and readback rows | bottom-left, y up | top-left, y down |
| Front face by default | counterclockwise | counterclockwise |
| Back-face culling by default | off | off |

Running the same triangles through both APIs shows:

- **Depth.** A WebGL projection matrix, which maps camera-space positions to clip space, maps the near plane (the closest distance it keeps) to −1, and WebGPU clips everything below 0. With the near plane at 1 and the far plane (the farthest distance kept) at 100, geometry between 1 and 1.98 units in front of the camera vanished in WebGPU and drew in WebGL. Use a projection that maps depth to 0 to 1.
- **Rows.** The same clip-space positions produce the same image, but WebGL's `readPixels` returns the bottom row first and WebGPU's `copyTextureToBuffer` the top row. A texture rendered into and then sampled at the same coordinates comes out upside down in one API relative to the other.
- **Winding.** A triangle whose vertices run counterclockwise on screen is front-facing in both; the clockwise one disappears only once culling is turned on.

## When the depth test runs

The order above puts the depth test after the fragment shader, but WebGPU's specification lets it run first: unless the shader writes `@builtin(frag_depth)`, the depth comparison is made before the shader runs, and a fragment that fails may skip the shader, provided the shader writes no storage buffer or texture. A shader that writes its own depth therefore loses the early test: the value to compare exists only after it runs. With `discard`, the test can still run early, but whether the fragment survives is known only after shading; Arm's guide for its Mali GPUs says in § 10.12 that discard forces depth and stencil updates to happen late, and advises minimizing it. Drawing opaque objects front to back lets the early test reject hidden fragments before they are shaded.

## What the web APIs leave out

WebGPU has three shader stages: vertex, fragment and compute. WebGL 2 has two; its interface defines shader types only for `VERTEX_SHADER` and `FRAGMENT_SHADER`. Vulkan, a native graphics API, also lists tessellation, geometry, task and mesh stages, which generate geometry on the GPU between the application's buffers and the rasterizer. Neither web API has them. In WebGPU their work moves into a [compute shader](/wiki/gpu/webgpu/compute-shader), which runs outside the pipeline in its own pass and writes buffers that a later render pass reads as vertices, as in [the particle simulation](/wiki/gpu/compute#a-particle-simulation-that-never-leaves-the-gpu); [GPU-driven rendering](/wiki/gpu/compute/gpu-driven-rendering) extends this to the draw calls themselves.

## Tile-based GPUs

Apple's GPUs and Arm's Mali GPUs are tile-based. They first work out which triangles touch each small screen region, or tile, then shade each tile in tile memory on the chip, whose bandwidth Apple describes as many times that of device memory, and write the finished tile to memory once. Apple's GPUs also defer shading until all of a tile's geometry is known, so that they shade, in Apple's words, "only the visible primitives".

On such a GPU, how much data moves between memory and the chip depends on the load and store operations a render pass sets for its attachments, the textures it draws into. `loadOp: "load"` copies the attachment's previous contents from memory into tile memory, while `"clear"`, which the WebGPU specification notes is "significantly cheaper" on "some GPU hardware (primarily mobile)", does not. `storeOp: "discard"` skips writing the attachment back. It suits a depth buffer needed only during the pass, and a multisampled attachment, whose samples are resolved to one colour per pixel before the tile is written. WebGL, like the OpenGL ES it follows, has no render pass objects. Arm's guide notes that OpenGL ES drivers infer passes from framebuffer bindings, and advises clearing or invalidating every attachment when one starts, unless the pass builds on its previous contents; in WebGL the calls are `gl.clear()` and, in WebGL 2, `gl.invalidateFramebuffer()`. [WebGPU best practices](/wiki/gpu/webgpu/best-practices) covers the rest.

## Related

- [How a GPU runs code](/wiki/gpu/execution-model): what the hardware does with the invocations each stage starts.
- [Drawing a triangle with WebGPU](/wiki/gpu/webgpu/first-triangle) and [with WebGL 2](/wiki/gpu/webgl/first-triangle): the two programmable stages in complete programs.
- [Porting WebGL to WebGPU](/wiki/gpu/webgpu/from-webgl): the conventions above, and everything else that changes in a port.
- [Running a compute shader](/wiki/gpu/webgpu/compute-shader): the stage outside the pipeline.
- [Where WebGL and WebGPU are going](/wiki/gpu/future): mesh shaders, an open request with no proposal yet.

## Sources

- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), Candidate Recommendation Draft of 16 November 2026, fetched 20 December 2026: § 3.3 Coordinate Systems, § 10.3.2 Primitive State, § 17.1.1.3 Load & Store Operations, § 23.2 Rendering
- W3C, [WebGPU Shading Language](https://www.w3.org/TR/WGSL/), Candidate Recommendation Draft of 28 November 2026, fetched 20 December 2026: § 2.2 Errors, § 13.1 Shader Stages, § 13.3.1.1 Built-in Inputs and Outputs, § 13.3.1.4 Interpolation, § 15.4 Fragment Shaders and Helper Invocations, § 15.6.2 Derivatives
- Khronos, [WebGL 2.0 Specification](https://registry.khronos.org/webgl/specs/latest/2.0/) and [WebGL 1.0 Specification](https://registry.khronos.org/webgl/specs/latest/1.0/), fetched 20 December 2026
- Khronos, [WebGL EXT_clip_control Extension Specification](https://registry.khronos.org/webgl/extensions/EXT_clip_control/), WebGL extension #51, revision 2 of 6 November 2023, read 20 December 2026
- Khronos, [OpenGL ES 3.0 reference pages](https://registry.khronos.org/OpenGL-Refpages/es3.0/): `glDepthRangef`, `glViewport`, `glFrontFace`, `glCullFace`, fetched 20 December 2026
- Khronos, [VkShaderStageFlagBits](https://registry.khronos.org/vulkan/specs/latest/man/html/VkShaderStageFlagBits.html) and [VK_EXT_mesh_shader](https://registry.khronos.org/vulkan/specs/latest/man/html/VK_EXT_mesh_shader.html), Vulkan reference pages, fetched 20 December 2026
- Apple, [Tailor your apps for Apple GPUs and tile-based deferred rendering](https://developer.apple.com/documentation/metal/tailor-your-apps-for-apple-gpus-and-tile-based-deferred-rendering), fetched 20 December 2026
- Apple, [Setting load and store actions](https://developer.apple.com/documentation/metal/setting-load-and-store-actions), fetched 20 December 2026
- Arm, [Arm GPU Best Practices Developer Guide](https://documentation-service.arm.com/static/67a62b17091bfc3e0a947695), issue 10, 31 January 2025, fetched 20 December 2026: § 3.4 draw call render order, § 7.2–7.4 render passes and multisampling, § 10.12 discards
- This wiki's run of `scripts/gpu-probe/samples/rendering-pipeline-conventions.html` in headless Chrome, 20 December 2026: depth range, rows, sampling and winding in both APIs
