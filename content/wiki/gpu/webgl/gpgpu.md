---
title: "Computing with WebGL"
weight: 30
---

WebGL has no compute shaders, so a computation is written as a draw. The input array goes into a texture. Drawing one triangle that covers the whole output runs a fragment shader once per pixel, and each run computes one result into a floating-point texture attached to a framebuffer, the object that redirects drawing from the canvas into textures; `readPixels` copies the results to JavaScript, or the next pass reads that texture as its input. WebGL 2 has a second route, transform feedback, which captures a vertex shader's outputs into a buffer, one record per vertex. Both routes compute each output independently of the others; work in which the GPU's threads cooperate belongs in [WebGPU's compute shaders](/wiki/gpu/webgpu/compute-shader). Use transform feedback for a flat list of records, such as particles, and on devices without `EXT_color_buffer_float`, the extension that rendering into floating-point textures needs; use the texture route for data laid out in two dimensions, such as an image.

## What it needs

The texture route needs three settings; only the first fails with an error when missing:

- **WebGL 2 with `EXT_color_buffer_float` enabled.** WebGL 2 samples float textures without it but cannot render into them: a framebuffer with an `RGBA32F` texture attached reports `FRAMEBUFFER_INCOMPLETE_ATTACHMENT` until `getExtension('EXT_color_buffer_float')` has been called, even in a browser that supports the extension. Without it, integer formats such as `RGBA32I` still render, and `floatBitsToInt` and `intBitsToFloat` carry floats through them.
- **`NEAREST` filtering.** Filtering a 32-bit float texture, blending neighbouring texels (a texture's elements) when a read falls between them, needs `OES_texture_float_linear`. Without it, a float texture left on the default filters counts as incomplete, and every read of it, `texelFetch` included, returns (0, 0, 0, 1). Data needs no filtering: set both filters to `NEAREST` and read with `texelFetch`, which takes integer texel coordinates.
- **`highp` samplers.** A `sampler2D`, a shader variable that reads a 2D texture, defaults to `lowp` precision, and on iOS a `lowp` sampler returns low-precision samples of a float texture; declare `uniform highp sampler2D`.

[Transform feedback](#the-transform-feedback-route) does not need `EXT_color_buffer_float`, because it writes 32-bit floats into buffers on any WebGL 2 device; the other two settings apply to it only when its vertex shader reads a float texture.

## One pass

The example advances 1,024 particles ten steps. Each texel of a 32 × 32 `RGBA32F` texture holds one particle as four floats, x, y, vx and vy, so each invocation of the fragment shader, its run for one pixel, updates one particle:

```js
const gl = document.createElement('canvas').getContext('webgl2');
if (!gl) throw new Error('This browser or device does not support WebGL 2');
if (!gl.getExtension('EXT_color_buffer_float')) {
  throw new Error('This device cannot render to floating-point textures');
}

const size = 32;
const state = new Float32Array(size * size * 4);
for (let i = 0; i < size * size; i++) {
  state.set([i, 0, (i % 5) - 2, 1], i * 4);
}

const vertexShaderSource = `#version 300 es
layout(location = 0) in vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const fragmentShaderSource = `#version 300 es
precision highp float;
uniform highp sampler2D particles;
uniform float dt;
out vec4 next;
void main() {
  vec4 p = texelFetch(particles, ivec2(gl_FragCoord.xy), 0);
  next = vec4(p.xy + p.zw * dt, p.zw);
}`;
```

`particles` and `dt` are uniforms, shader inputs that hold one value for a whole draw: `particles` reads the state texture, and `dt` is the time step. `gl_FragCoord.xy` is the position of the pixel being computed, (0.5, 0.5) for the first, so `ivec2(gl_FragCoord.xy)` is the index of this invocation's particle. The shaders compile and link as in [the triangle guide](/wiki/gpu/webgl/first-triangle):

```js
function compileShader(type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

const vertexShader = compileShader(gl.VERTEX_SHADER, vertexShaderSource);
const fragmentShader = compileShader(gl.FRAGMENT_SHADER, fragmentShaderSource);
const program = gl.createProgram();
gl.attachShader(program, vertexShader);
gl.attachShader(program, fragmentShader);
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
  console.error('vertex shader log:', gl.getShaderInfoLog(vertexShader));
  console.error('fragment shader log:', gl.getShaderInfoLog(fragmentShader));
  throw new Error(`Program failed to link: ${gl.getProgramInfoLog(program)}`);
}
```

The triangle with corners at (−1, −1), (3, −1) and (−1, 3) covers the whole clip-space square from −1 to 1, so the draw produces exactly one fragment, one candidate pixel, for each output texel:

```js
// One triangle that covers the whole viewport.
const vao = gl.createVertexArray();
gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
```

## Iterating: read one texture, write the other

WebGL refuses a draw that samples the texture it is rendering into: the feedback loop generates `INVALID_OPERATION` and nothing is drawn. The state therefore lives in two textures, each attached to its own framebuffer, and each step reads one, writes the other, and swaps them:

```js
// Two state textures, each the colour attachment of its own framebuffer.
const textures = [];
const framebuffers = [];
for (let i = 0; i < 2; i++) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, size, size);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  textures.push(texture);
  framebuffers.push(framebuffer);
}
gl.bindTexture(gl.TEXTURE_2D, textures[0]);
gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RGBA, gl.FLOAT, state);

// Each step reads one texture and writes the other, then they swap.
gl.useProgram(program);
gl.uniform1f(gl.getUniformLocation(program, 'dt'), 0.5);
gl.viewport(0, 0, size, size);
let current = 0;
for (let step = 0; step < 10; step++) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffers[1 - current]);
  gl.bindTexture(gl.TEXTURE_2D, textures[current]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  current = 1 - current;
}
```

Textures are bound to numbered texture units, and `particles` reads unit 0 without being told to: a sampler uniform starts at 0, and `bindTexture` binds to unit 0 until `activeTexture` selects another. A second input texture needs `gl.activeTexture(gl.TEXTURE1)` before its `bindTexture`, and `gl.uniform1i` to point its sampler at unit 1.

The viewport is the size of the textures; the canvas is never drawn to. JavaScript does not wait for the ten draws: they queue up for the GPU, and only a readback waits for them to finish.

## Reading the results back

`readPixels` copies the bound framebuffer into a `Float32Array`, four floats per texel, with format `RGBA` and type `FLOAT`; from a float framebuffer, the usual `RGBA` and `UNSIGNED_BYTE` fails with `INVALID_OPERATION`. The call blocks until the GPU has finished every queued step, and where WebGL runs in a separate GPU process it adds a round trip to that process:

```js
// Synchronous readback: the call waits for the GPU to finish the steps.
gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffers[current]);
const result = new Float32Array(size * size * 4);
gl.readPixels(0, 0, size, size, gl.RGBA, gl.FLOAT, result);
```

The asynchronous version has `readPixels` write into a pixel buffer object, a buffer bound to `PIXEL_PACK_BUFFER`, so the copy stays on the GPU. It then inserts a fence, a sync object that is signalled once the GPU has finished the commands issued before it, and polls it with `clientWaitSync` and a timeout of 0. The code cannot simply wait: a fence is never signalled during the task that created it, and a browser may cap `clientWaitSync`'s timeout at zero. So it polls, giving the event loop a turn between polls. `getBufferSubData` then copies the finished buffer into JavaScript:

```js
async function readPixelsAsync(x, y, width, height, output) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, output.byteLength, gl.STREAM_READ);
  gl.readPixels(x, y, width, height, gl.RGBA, gl.FLOAT, 0);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  let status;
  while ((status = gl.clientWaitSync(sync, 0, 0)) === gl.TIMEOUT_EXPIRED) {
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  gl.deleteSync(sync);
  if (status === gl.WAIT_FAILED) throw new Error('Waiting for the GPU failed');
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
  gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, output);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.deleteBuffer(buffer);
  return output;
}

const asyncResult = await readPixelsAsync(0, 0, size, size, new Float32Array(size * size * 4));
```

Cheaper than either is not reading back: draw the particles straight from the texture, or hand it to the next computation ([moving data between CPU and GPU](/wiki/gpu/compute/data-transfer)).

## The transform feedback route

Transform feedback writes the values of a vertex shader's `out` variables into buffers. The particle step becomes a vertex shader that reads each particle as a vertex from one buffer and writes its next state into another, with `RASTERIZER_DISCARD` enabled so that no fragment runs. Its output is a one-dimensional array of any length, where the texture route needs a two-dimensional layout. The code below runs the same particles as a flat array. It is a module of its own: it creates the context as the texture route does, without the `EXT_color_buffer_float` check, and compiles the shaders the same way:

```js
const count = 1024;
const state = new Float32Array(count * 4);
for (let i = 0; i < count; i++) {
  state.set([i, 0, (i % 5) - 2, 1], i * 4);
}

const vertexShaderSource = `#version 300 es
layout(location = 0) in vec4 particle;
uniform float dt;
out vec4 next;
void main() {
  next = vec4(particle.xy + particle.zw * dt, particle.zw);
}`;

const fragmentShaderSource = `#version 300 es
precision highp float;
out vec4 color;
void main() {
  color = vec4(0.0);
}`;
```

The fragment shader never runs but is needed to link. After compiling, `transformFeedbackVaryings` names the outputs to capture, before the link:

```js
const program = gl.createProgram();
gl.attachShader(program, vertexShader);
gl.attachShader(program, fragmentShader);
gl.transformFeedbackVaryings(program, ['next'], gl.SEPARATE_ATTRIBS);
gl.linkProgram(program);
```

Two buffers alternate as in the texture route, each read through its own vertex array object:

```js
// Two buffers, each with a vertex array object that reads it.
const buffers = [];
const vaos = [];
for (let i = 0; i < 2; i++) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, state, gl.DYNAMIC_COPY);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  buffers.push(buffer);
  vaos.push(vao);
}
gl.bindVertexArray(null);
gl.bindBuffer(gl.ARRAY_BUFFER, null);

// Each step draws the particles as points from one buffer into the other.
gl.useProgram(program);
gl.uniform1f(gl.getUniformLocation(program, 'dt'), 0.5);
gl.enable(gl.RASTERIZER_DISCARD);
let current = 0;
for (let step = 0; step < 10; step++) {
  gl.bindVertexArray(vaos[current]);
  gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, buffers[1 - current]);
  gl.beginTransformFeedback(gl.POINTS);
  gl.drawArrays(gl.POINTS, 0, count);
  gl.endTransformFeedback();
  gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
  current = 1 - current;
}
gl.disable(gl.RASTERIZER_DISCARD);
gl.bindVertexArray(null);
```

The `bindBuffer(gl.ARRAY_BUFFER, null)` before the loop matters: WebGL refuses a buffer bound for capture and anywhere else at once, so without it the steps that write the buffer last bound to `ARRAY_BUFFER` fail with `INVALID_OPERATION`, and the results come out wrong without an exception. `getBufferSubData` reads the result back, blocking like `readPixels` unless the code first waits for a fence to pass, as `readPixelsAsync` does:

```js
// Synchronous readback of the latest buffer.
const result = new Float32Array(count * 4);
gl.bindBuffer(gl.ARRAY_BUFFER, buffers[current]);
gl.getBufferSubData(gl.ARRAY_BUFFER, 0, result);
gl.bindBuffer(gl.ARRAY_BUFFER, null);
```

## The limits

- **Each invocation writes only its own output.** A fragment shader cannot write to another pixel, and invocations have no atomic operations and no memory they share. Those came with compute shaders in OpenGL ES 3.1, which WebGL never adopted: the WebGL 2.0 Compute draft that would have exposed them was halted in favour of WebGPU.
- **Few outputs per invocation.** A fragment shader writes to at most `MAX_DRAW_BUFFERS` colour attachments, which WebGL 2 guarantees to be at least 4, each four values wide.
- **Single precision at most.** `highp` float is a 32-bit float, `double` is a reserved word, and some mobile devices can render only into 16-bit float textures, whose largest value is 65,504.
- **Sizes.** A texture side is at most `MAX_TEXTURE_SIZE`, which is only guaranteed to be 2,048.
- **A long draw can [lose the context](/wiki/gpu/webgl/best-practices#expect-the-context-to-be-lost).** An operating system that sees the GPU stop responding resets it, and the browser loses the context, so each pass has to stay short.

## Who computes this way

TensorFlow.js's WebGL backend works this way: it stores tensors, the multi-dimensional arrays a model computes on, as textures and runs an operation as a fragment shader drawn over two triangles that cover the output, except that some operations whose inputs are all small and still on the CPU run there instead. On WebGL 2, its asynchronous `data()` reads results back through a pixel buffer object and a fence, and its documentation recommends `data()` over the blocking `dataSync()`. Each operation pays a fixed cost to run its shader, which is why the same documentation says its WebAssembly backend can outperform WebGL on tiny models.

Move to WebGPU when an algorithm needs what these limits rule out: atomics, shared memory or writes to arbitrary locations in a buffer. [Parallel primitives](/wiki/gpu/compute/parallel-primitives) shows the algorithms built on them. [Moving computation onto the GPU](/wiki/gpu/compute) covers which work belongs on the GPU at all.

## Related

- [WebGL](/wiki/gpu/webgl): what WebGL can and cannot do, and the extensions this page needs.
- [Drawing a triangle with WebGL 2](/wiki/gpu/webgl/first-triangle): the context, shaders and vertex array object this page builds on.
- [WebGL best practices](/wiki/gpu/webgl/best-practices): synchronous calls, texture allocation and context loss.
- [Running a compute shader with WebGPU](/wiki/gpu/webgpu/compute-shader): the same kind of work with real compute shaders.
- [Machine learning in the browser](/wiki/gpu/compute/machine-learning): runtimes that run models on WebGPU, with a WebAssembly fallback.

## Sources

- Khronos WebGL Working Group, [WebGL 2.0 Specification](https://registry.khronos.org/webgl/specs/latest/2.0/), Editor's Draft of 30 June 2026, read 20 December 2026: `readPixels`, `getBufferSubData`, sync objects and transform feedback
- Khronos WebGL Working Group, [WebGL Specification](https://registry.khronos.org/webgl/specs/latest/1.0/) (1.0), Editor's Draft of 30 June 2026, read 20 December 2026: feedback loops and defence against denial of service
- Khronos WebGL Working Group, [WebGL 2.0 Compute](https://registry.khronos.org/webgl/specs/latest/2.0-compute/), Editor's Draft of 31 March 2021, read 20 December 2026
- Khronos WebGL Working Group, [EXT_color_buffer_float](https://registry.khronos.org/webgl/extensions/EXT_color_buffer_float/) (revision 8) and [OES_texture_float_linear](https://registry.khronos.org/webgl/extensions/OES_texture_float_linear/) (revision 5), read 20 December 2026
- Khronos, [OpenGL ES 3.0 reference page for glGet](https://registry.khronos.org/OpenGL-Refpages/es3.0/html/glGet.xhtml), read 20 December 2026: minimum values of `MAX_DRAW_BUFFERS` and `MAX_TEXTURE_SIZE`
- MDN, [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices), read 20 December 2026: asynchronous readback, float render targets and precision
- GFXFundamentals, [WebGL2 GPGPU](https://webgl2fundamentals.org/webgl/lessons/webgl-gpgpu.html), read 20 December 2026
- TensorFlow.js, [Platform and environment](https://www.tensorflow.org/js/guide/platform_environment), read 20 December 2026, and the WebGL backend's source, [`tfjs-backend-webgl/src`](https://github.com/tensorflow/tfjs/tree/master/tfjs-backend-webgl/src) (`backend_webgl.ts`, `flags_webgl.ts`, `gpgpu_context.ts`, `gpgpu_util.ts`), read 20 December 2026
- This wiki's runs of `webgl-gpgpu.html` and `webgl-gpgpu-transform-feedback.html`, in the repository's `scripts/gpu-probe/samples/`, in headless Chrome, 20 December 2026
