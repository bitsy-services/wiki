---
title: "WebGL best practices"
weight: 20
---

WebGL code is fast when the page never waits for the GPU and the GPU does no unneeded work, and robust when it survives losing its context. The rules that matter most:

1. Keep every call that returns a value from the GPU out of the frame loop: `getError`, `getParameter`, shader and program status queries, `checkFramebufferStatus`, and `readPixels` or `getBufferSubData` without a fence (a marker the GPU signals once earlier commands finish).
2. Compile and link every program at startup, starting all of them before checking any, and poll `KHR_parallel_shader_compile` where the browser offers it.
3. Make fewer draw calls, with instancing, texture atlases and `WEBGL_multi_draw`, and cheaper ones, with a vertex array object per mesh and uniform buffers.
4. Allocate each texture once with `texStorage2D`, fill it with `texSubImage2D`, and use compressed formats.
5. Invalidate framebuffer attachments that nothing will read again.
6. Handle context loss.
7. Leave `preserveDrawingBuffer` false and `alpha` true.
8. Size the canvas with `devicePixelRatio`, capped.

## Never make the page wait for the GPU

WebGL calls are queued and carried out later, in the browser's GPU process where it has one, so a call returns at once unless it has to report something only the GPU knows. Those calls stop the page until the answer comes back. MDN lists `getError`, `getParameter`, the shader and program queries and `checkFramebufferStatus` among them, and notes that even a basic query can take as long as a millisecond. `readPixels` into an array and `getBufferSubData` are worse: the specification calls them blocking, because they wait for all earlier rendering into their source to finish.

- Call `getError` only while debugging, behind a flag. A working page generates no errors except `OUT_OF_MEMORY` and `CONTEXT_LOST_WEBGL`, and browsers already print WebGL errors to the console as warnings, though Firefox stops describing them after 32.
- Query limits and parameters once at startup and keep the values.
- Read results back asynchronously, through a pixel buffer object and a fence; [Computing with WebGL](/wiki/gpu/webgl/gpgpu) has the code.

## Compile shaders early, all at once

Many browsers compile and link on background threads, but asking for `COMPILE_STATUS` or `LINK_STATUS` blocks until that compile or link is done. Start every compile and link before checking any; check only `LINK_STATUS`, since a compile error also fails the link; and read the shader logs only when a link has failed. The `KHR_parallel_shader_compile` extension adds `COMPLETION_STATUS_KHR`, which reports without blocking whether a program is finished, so the page can keep animating while programs build:

```js
const parallel = gl.getExtension('KHR_parallel_shader_compile');

function startProgram(vertexSource, fragmentSource) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return program;
}

async function finishProgram(program) {
  while (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    for (const shader of gl.getAttachedShaders(program)) console.error(gl.getShaderInfoLog(shader));
    throw new Error(`Program failed to link: ${gl.getProgramInfoLog(program)}`);
  }
  return program;
}
```

Every program is started before any is waited for:

```js
const shaderPairs = [[vertexSource, solidSource], [vertexSource, textureSource]];
const pending = shaderPairs.map(([vertex, fragment]) => startProgram(vertex, fragment));
const [solidProgram, textureProgram] = await Promise.all(pending.map(finishProgram));
```

Without the extension, `finishProgram` asks for `LINK_STATUS` straight away and waits for the link. If the context is lost meanwhile, the extension reports every program complete, so the loop cannot spin forever, and the `isContextLost()` test keeps the loss from being reported as a failed link.

## Draw less often

Every draw call carries overhead, and MDN advises fewer, larger draws: a thousand sprites in one `drawArrays` call rather than a thousand calls. The tools for it, and for making each draw cheaper:

- **One vertex array object per mesh, set up once.** Drawing from vertex array objects that never change is faster than editing one before every draw, because the browser can keep the results of its validation; MDN calls that saving relatively small, but reusing vertex array objects also saves `vertexAttribPointer` calls.
- **Instancing.** `drawArraysInstanced` draws many copies of a mesh in one call, each reading its own values, such as a position, from attributes that `vertexAttribDivisor` advances once per copy.
- **Texture atlases.** A change of texture ends a batch, so images packed into one texture can share a draw.
- **Uniform buffers.** A block of uniforms, the shader inputs that hold one value for a whole draw, lives in a buffer that one upload fills and one `bindBufferRange` call switches, instead of a `uniform*` call per value.
- **`WEBGL_multi_draw`.** It takes a list of draws in one call, and a vertex shader that declares `#extension GL_ANGLE_multi_draw : require` reads `gl_DrawID` to know which one it is running.

## Allocate textures once, and compress them

`texStorage2D` fixes a texture's format, size and number of mip levels (its progressively halved copies) in one allocation that cannot change; a later `texImage2D` on it fails with `INVALID_OPERATION`. `texSubImage2D` then fills it, as often as needed, without the driver redefining the storage. With `texImage2D`, MDN warns, some drivers allocate the whole chain of mip levels, a third more memory for a square texture, even when only one level is used. Images and video can upload more slowly through `texSubImage2D` than through `texImage2D`, so measure those.

GPU compressed formats take less GPU memory than a JPEG or PNG decoded into pixels, and are faster to sample, but their quality is worse than JPEG's, and MDN finds them generally acceptable only for colours, not for data such as normals or coordinates. No format works everywhere: `WEBGL_compressed_texture_s3tc` covers desktop GPUs and `WEBGL_compressed_texture_etc` mobile ones. Basis Universal files are transcoded at load time into whichever format the device has. For uncompressed textures, use `RGBA8` rather than `RGB8`: three-channel formats are often emulated with four, and `RGB8` can be slow.

## Throw away what nothing reads

[GPUs that render in tiles](/wiki/gpu/rendering-pipeline#tile-based-gpus), such as Arm's and Apple's, keep the working colour, depth and stencil values of a pass (the draws made into one framebuffer before another is bound) in tile memory inside the GPU, and write the outputs back to memory only when the pass ends, which costs bandwidth. Depth, stencil and multisampled attachments are the usual candidates for skipping that write. `gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT])` tells the driver not to store the depth buffer. Arm's guide gives two rules for when to clear or invalidate. Before binding the next framebuffer, which is where an OpenGL ES driver normally ends a pass, invalidate the attachments the pass no longer needs. When a pass starts, clear or invalidate every attachment, unless the pass builds on what the attachment already holds.

## Expect the context to be lost

A context loss that the page does not handle leaves the canvas blank until a reload. Handle `webglcontextlost` and `webglcontextrestored` as [the triangle guide](/wiki/gpu/webgl/first-triangle) does, keep resource creation in a function that can run again, and test with `WEBGL_lose_context`. Asking for `powerPreference: 'high-performance'` adds a cause: the specification lets a browser honour it, then lose the context after a while and restore it ignoring the request. In the other direction, calling `loseContext()` on a canvas that is no longer needed is the extension specification's recommended way to stop using WebGL, and browsers should free the context's GPU resources when it is called.

## Avoid settings that cost extra work

- **`preserveDrawingBuffer: false`.** By default the browser clears the drawing buffer after showing it; preserving it instead "can cause significant performance loss on some platforms," in the specification's words. To capture a frame, call `toDataURL` or `readPixels` before the function that drew it returns, as the specification suggests.
- **`alpha: true`.** With `alpha: false`, some platforms emulate a buffer without alpha at a significant cost; write an alpha of 1.0 instead, which MDN says most applications can, except those that blend with destination alpha.
- **Attribute 0 enabled as an array.** Desktop OpenGL draws nothing without it, so browsers running on it emulate the case. Give location 0 to an attribute that every draw uses.

## Size the canvas within a budget

Set the drawing buffer to the canvas's CSS size times `devicePixelRatio`, but cap the ratio. Pixels to shade grow with its square: a ratio of 3 is 9 times the pixels of the CSS size. Rendering fewer pixels than the display has and scaling them up is a common optimisation in games; the triangle guide caps the ratio at 2. Where every device pixel must match, as for a chart of thin lines, observe the canvas with a `ResizeObserver` and the `device-pixel-content-box` box option, which reports its size in device pixels exactly, and fall back to `content-box` where that option throws.

## Related

- [WebGL](/wiki/gpu/webgl): how the browser runs WebGL, which explains most of these rules, and how to enable the extensions named here.
- [Drawing a triangle with WebGL 2](/wiki/gpu/webgl/first-triangle): canvas sizing and context loss in code.
- [Computing with WebGL](/wiki/gpu/webgl/gpgpu): reading results back without blocking.
- [WebGPU best practices](/wiki/gpu/webgpu/best-practices): the same goals with WebGPU.
- [Moving data between CPU and GPU](/wiki/gpu/compute/data-transfer): uploads and readback in depth.

## Sources

- MDN, [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices), read 20 December 2026
- Khronos WebGL Working Group, [WebGL Specification](https://registry.khronos.org/webgl/specs/latest/1.0/) (1.0) and [WebGL 2.0 Specification](https://registry.khronos.org/webgl/specs/latest/2.0/), Editor's Drafts of 30 June 2026, read 20 December 2026: the drawing buffer, `powerPreference`, and blocking reads
- Khronos WebGL Working Group, [KHR_parallel_shader_compile](https://registry.khronos.org/webgl/extensions/KHR_parallel_shader_compile/) (revision 6), [WEBGL_lose_context](https://registry.khronos.org/webgl/extensions/WEBGL_lose_context/) (revision 15) and [WEBGL_multi_draw](https://registry.khronos.org/webgl/extensions/WEBGL_multi_draw/) (revision 8), read 20 December 2026
- Arm, [Arm GPU Best Practices Developer Guide](https://documentation-service.arm.com/static/67a62b17091bfc3e0a947695), issue 10, document 101897_0304_10_en, 2025, § 7.2 Efficient render passes with OpenGL ES, read 20 December 2026
- GFXFundamentals, [WebGL2 What's New](https://webgl2fundamentals.org/webgl/lessons/webgl2-whats-new.html) and [WebGL2 Resizing the Canvas](https://webgl2fundamentals.org/webgl/lessons/webgl-resizing-the-canvas.html), read 20 December 2026
- This wiki's runs of `webgl-best-practices.html`, in the repository's `scripts/gpu-probe/samples/`, in headless Chrome, 20 December 2026
