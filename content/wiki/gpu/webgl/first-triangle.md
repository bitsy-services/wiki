---
title: "Drawing a triangle with WebGL 2"
weight: 10
---

Ask a `<canvas>` for a `webgl2` context; compile two shaders (the small programs the GPU runs) and link them into a program; copy the triangle's three corners into a buffer; describe the buffer's layout in a vertex array object; and call `drawArrays`. The vertex shader runs once for each corner, to place it, and the fragment shader once for each pixel the triangle covers, to colour it; both are written in GLSL ES 3.00, the version of the OpenGL Shading Language (GLSL) that WebGL 2 adds to WebGL 1's 1.00. The five steps below build all this as one HTML file: paste their code blocks in order into `triangle.html` and open the file in a browser. An orange triangle appears on a dark grey square 300 pixels across.

## 1. Create the page and the context

```html
<!doctype html>
<canvas id="triangle" width="300" height="300"></canvas>
<script type="module">
const canvas = document.querySelector('#triangle');
const gl = canvas.getContext('webgl2');
if (!gl) throw new Error('This browser or device does not support WebGL 2');
```

`getContext('webgl2')` returns `null` where WebGL 2 is not available ([Status](/wiki/gpu/webgl#status)). The canvas's `width` and `height` attributes set the size of its drawing buffer, the grid of pixels WebGL draws into.

## 2. Write the shaders

```js
const vertexShaderSource = `#version 300 es
layout(location = 0) in vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const fragmentShaderSource = `#version 300 es
precision highp float;
out vec4 color;
void main() {
  color = vec4(1.0, 0.6, 0.0, 1.0);
}`;
```

`#version 300 es` selects GLSL ES 3.00 and must be the very first line, so each template literal opens on the directive. The vertex shader reads each corner's x and y from an attribute, an input fed from a buffer, and writes them to `gl_Position` in clip space, where x and y run from −1 to 1 across the canvas whatever its size. `layout(location = 0)` numbers the attribute 0 for step 4. `precision highp float;` gives the fragment shader's floats 32-bit precision; a fragment shader has no default precision for `float`, and this one does not compile without it. The fragment shader writes the same colour for every pixel: red 1.0, green 0.6, blue 0.0, opaque.

## 3. Compile and link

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

The code checks only the link: a shader that failed to compile makes the link fail too, and its log then holds the compiler's message. Asking for a shader's status straight after compiling would make the page wait for the compiler, as [WebGL best practices](/wiki/gpu/webgl/best-practices) explains.

## 4. Put the corners in a buffer

```js
const vertices = new Float32Array([
   0.0,  0.5,
  -0.5, -0.5,
   0.5, -0.5,
]);
const vao = gl.createVertexArray();
gl.bindVertexArray(vao);
const buffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
gl.bindVertexArray(null);
```

The buffer holds six 32-bit floats in GPU memory: x and y for each corner. A vertex array object records how attributes read buffers. `vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)` stores in it that attribute 0 takes two floats per vertex, tightly packed from byte 0, from whichever buffer is bound to `ARRAY_BUFFER` at that moment. `enableVertexAttribArray(0)` switches the attribute from a constant value to the buffer. Binding the vertex array object again restores all of this in one call.

## 5. Draw

```js
gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
gl.clearColor(0.2, 0.2, 0.2, 1.0);
gl.clear(gl.COLOR_BUFFER_BIT);
gl.useProgram(program);
gl.bindVertexArray(vao);
gl.drawArrays(gl.TRIANGLES, 0, 3);
</script>
```

`viewport` maps clip space onto the drawing buffer. `drawingBufferWidth` is the width the browser actually allocated, which is smaller than the canvas's `width` when that is more than the GPU can take. `drawArrays(gl.TRIANGLES, 0, 3)` runs the vertex shader for vertices 0 to 2 and the fragment shader for each pixel inside the triangle they make. The browser shows the result once the script returns.

## Size the canvas for the screen

On a display whose `devicePixelRatio` is 2, the 300 × 300 buffer is shown on 600 × 600 physical pixels, stretched and blurred. Three changes size the buffer to the display:

1. Replace the canvas's `width` and `height` attributes with a CSS size: `<canvas id="triangle" style="width: 300px; height: 300px"></canvas>`.
2. Wrap steps 3 and 4 in a function `init()` that ends with `return { program, vao };`.
3. Replace step 5's code, keeping its closing `</script>`, with the code below. Its `render` function sets the drawing buffer to the CSS size times the ratio, and a `ResizeObserver` runs it whenever the canvas's CSS size changes.

```js
let scene = init();

function render() {
  const pixelRatio = Math.min(window.devicePixelRatio, 2);
  const width = Math.round(canvas.clientWidth * pixelRatio);
  const height = Math.round(canvas.clientHeight * pixelRatio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
  gl.clearColor(0.2, 0.2, 0.2, 1.0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(scene.program);
  gl.bindVertexArray(scene.vao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

new ResizeObserver(render).observe(canvas);
```

The cap of 2 is this guide's own budget, not a standard value: pixels grow with the square of the ratio, so a phone with a ratio of 3 would shade 9 times as many as the CSS size, and at the cap shades 4 times as many. This observer reports only changes of the canvas's CSS size, so when the ratio alone changes, as when the window moves to a display of another density, the buffer keeps its old size until the CSS size next changes; MDN suggests also listening for a resolution media query with `matchMedia()`.

## Survive a lost context

The browser can take the context away at any time, for example after the GPU is reset or to reclaim memory. Every buffer, shader and program becomes invalid, and the canvas receives a `webglcontextlost` event. Calling `preventDefault()` on that event asks for the context back; `webglcontextrestored` fires once the browser can restore it, and the handler rebuilds everything on the same `gl` object. Add these lines before `</script>`:

```js
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
});
canvas.addEventListener('webglcontextrestored', () => {
  scene = init();
  render();
});
```

To test the handlers, `gl.getExtension('WEBGL_lose_context')` returns an object whose `loseContext()` loses the context and whose `restoreContext()` brings it back.

## Pitfalls

Worst first; the first four fail silently.

1. **Without `preventDefault()`, a lost context stays lost.** `webglcontextrestored` never fires, and the canvas stays blank until the page is reloaded.
2. **An attribute left disabled draws nothing.** Without `enableVertexAttribArray(0)`, every vertex reads the attribute's constant default, (0, 0, 0, 1), so the three corners land on one point, and `getError()` returns `NO_ERROR`.
3. **Resizing the canvas keeps the old viewport.** Setting `canvas.width` and `canvas.height` reallocates the drawing buffer but leaves the viewport alone: a 300 × 300 canvas resized to 600 × 600 gets its triangle in the bottom-left quarter. Call `viewport` after every resize, as `render` does.
4. **A canvas without `width` and `height` attributes is 300 × 150 pixels**, however large CSS displays it, so its image is stretched until code sets the attributes.
5. **`#version 300 es` must be the shader's first line.** A template literal that starts with a line break, or a comment above the directive, fails with `#version directive must occur on the first line of the shader`.
6. **A fragment shader needs a default precision for `float`.** Without `precision highp float;` it fails with `No precision specified for (float)`.
7. **WebGL 1 and GLSL ES 3.00 do not mix.** A `webgl` context rejects `#version 300 es` with `unsupported shader version 300`, and a 3.00 shader rejects the 1.00 language's `attribute` and `gl_FragColor`, which 3.00 replaces with `in` and a declared `out` variable.

## Related

- [WebGL](/wiki/gpu/webgl): the objects a draw call reads, extensions, context loss, and the [Status](/wiki/gpu/webgl#status) of browser support.
- [WebGL best practices](/wiki/gpu/webgl/best-practices): what to do after the first triangle, from shader compilation to canvas size.
- [Computing with WebGL](/wiki/gpu/webgl/gpgpu): the same draw call used for computation.
- [Drawing a triangle with WebGPU](/wiki/gpu/webgpu/first-triangle): the same triangle with WebGL's successor.
- [The rendering pipeline](/wiki/gpu/rendering-pipeline): what happens between `drawArrays` and the pixels.

## Sources

- Khronos WebGL Working Group, [WebGL 2.0 Specification](https://registry.khronos.org/webgl/specs/latest/2.0/), Editor's Draft of 30 June 2026, read 20 December 2026
- Khronos WebGL Working Group, [WebGL Specification](https://registry.khronos.org/webgl/specs/latest/1.0/) (1.0), Editor's Draft of 30 June 2026, read 20 December 2026: the drawing buffer, the viewport, and the context lost and restored events
- Khronos WebGL Working Group, [WEBGL_lose_context](https://registry.khronos.org/webgl/extensions/WEBGL_lose_context/), revision 15, read 20 December 2026
- MDN, [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices), read 20 December 2026
- GFXFundamentals, [WebGL2 Fundamentals](https://webgl2fundamentals.org/webgl/lessons/webgl-fundamentals.html), [WebGL2 Attributes](https://webgl2fundamentals.org/webgl/lessons/webgl-attributes.html) and [WebGL2 Resizing the Canvas](https://webgl2fundamentals.org/webgl/lessons/webgl-resizing-the-canvas.html), read 20 December 2026
- This wiki's runs of `webgl-first-triangle.html` and `webgl-first-triangle-robust.html`, in the repository's `scripts/gpu-probe/samples/`, in headless Chrome, 20 December 2026
