---
title: "Drawing a triangle with WebGPU"
weight: 10
---

Write one HTML file holding a `<canvas>` and a module script. The script asks the browser for the GPU, compiles two shaders, the small programs the GPU runs to place the triangle's corners and colour its pixels, and records commands that clear the canvas and draw. The file below also redraws at the right resolution when the canvas is resized. Save it as `triangle.html`, run `python3 -m http.server` in its folder, and open `http://localhost:8000/triangle.html` in a browser that has WebGPU ([Status](/wiki/gpu/webgpu#status)). An orange triangle appears on a dark blue background.

## The file

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>WebGPU triangle</title>
<style>
  html, body { margin: 0; height: 100%; }
  canvas { display: block; width: 100%; height: 100%; }
</style>
<canvas></canvas>
<script type="module">
const canvas = document.querySelector('canvas');

// 1. Get a device, or say on the page why there is none.
const adapter = await navigator.gpu?.requestAdapter();
if (!adapter) {
  document.body.textContent = 'This page needs WebGPU, which is not available here.';
  throw new Error('WebGPU is not available.');
}
const device = await adapter.requestDevice();
device.lost.then((info) => console.error(`WebGPU device lost: ${info.message}`));

// 2. Connect the canvas to the device.
const context = canvas.getContext('webgpu');
const format = navigator.gpu.getPreferredCanvasFormat();
context.configure({ device, format });

// 3. One shader module with a vertex and a fragment entry point.
const module = device.createShaderModule({
  code: /* wgsl */ `
    @vertex
    fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
      let positions = array(vec2f(0.0, 0.5), vec2f(-0.5, -0.5), vec2f(0.5, -0.5));
      return vec4f(positions[i], 0.0, 1.0);
    }

    @fragment
    fn fs() -> @location(0) vec4f {
      return vec4f(1.0, 0.5, 0.0, 1.0);
    }
  `,
});

// 4. The render pipeline: which shaders run, and the format they draw into.
const pipeline = device.createRenderPipeline({
  layout: 'auto',
  vertex: { module, entryPoint: 'vs' },
  fragment: { module, entryPoint: 'fs', targets: [{ format }] },
});

// 5. Record a render pass that clears the canvas and draws three vertices.
function render() {
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginRenderPass({
    colorAttachments: [{
      view: context.getCurrentTexture().createView(),
      clearValue: { r: 0.1, g: 0.1, b: 0.2, a: 1 },
      loadOp: 'clear',
      storeOp: 'store',
    }],
  });
  pass.setPipeline(pipeline);
  pass.draw(3);
  pass.end();
  device.queue.submit([encoder.finish()]);
}

// 6. Give the canvas one pixel per device pixel, and draw again on each resize.
new ResizeObserver(([entry]) => {
  const max = device.limits.maxTextureDimension2D;
  const width = Math.round(entry.contentBoxSize[0].inlineSize * devicePixelRatio);
  const height = Math.round(entry.contentBoxSize[0].blockSize * devicePixelRatio);
  canvas.width = Math.max(1, Math.min(width, max));
  canvas.height = Math.max(1, Math.min(height, max));
  render();
}).observe(canvas);
</script>
```

## Step by step

The style sheet stretches the canvas over the window; how many pixels it holds is set separately, in step 6.

1. **Get a device.** `navigator.gpu` is WebGPU's starting point. It is undefined in a browser without WebGPU and on a page that is not a secure context, such as one served over plain HTTP from another machine. Its `requestAdapter()` returns an adapter, the browser's handle on one GPU and its driver, or `null` when it cannot or chooses not to offer one, as in a browser that has WebGPU but no GPU it will use. The `?.` folds both failures into one check, which puts a message on the page. `requestDevice()` with no arguments returns a device, the object that creates everything else, with the default limits, which every adapter supports.
2. **Connect the canvas.** `getContext('webgpu')` gives the canvas's WebGPU context, and `configure()` ties it to the device and sets the format of its textures, the images the GPU draws for it. `getPreferredCanvasFormat()` returns `'rgba8unorm'` or `'bgra8unorm'`, whichever the system displays most efficiently.
3. **Write the shaders.** A shader is a function the GPU runs many times in parallel: the vertex shader once per vertex, the fragment shader once per pixel the triangle covers. Both are entry points, functions a pipeline can start, in one module of [WebGPU Shading Language (WGSL)](/wiki/gpu/webgpu/wgsl) code. `vs` receives `vertex_index`, which runs 0, 1, 2 for a draw of three vertices, and returns that vertex's position in [clip space](/wiki/gpu/rendering-pipeline#what-the-vertex-shader-must-output), as (x, y, z, w); the GPU divides x and y by w, so with w = 1, as here, they run from −1 to 1 across the canvas, y pointing up. `fs` returns the colour for location 0, the first colour target: orange, as red, green, blue and alpha between 0 and 1. Three positions that never change can live in the shader itself; a mesh loaded or computed at run time would come from a vertex buffer, GPU memory the pipeline reads vertices from.
4. **Create the pipeline.** A render pipeline fixes which entry points run and the state they run under. `targets` gives the format of each colour attachment, the textures the fragment shader writes, and must match the canvas's. `layout: 'auto'` derives the pipeline's resource layout from the shaders, which here read no buffers or textures. Creating the module and the pipeline compiles the shaders, which is expensive, so both are done once, at startup. The compilation may finish only when the pipeline is first used; `await device.createRenderPipelineAsync()` takes that wait at startup instead, as [WebGPU best practices](/wiki/gpu/webgpu/best-practices#create-objects-once-at-load-time) recommends.
5. **Record and submit a render pass.** `getCurrentTexture()` returns the texture the canvas will show next, and `createView()` makes a view of it, the handle a pass draws through, which can also select part of a texture. The render pass, a run of drawing commands, draws into that view. `loadOp: 'clear'` fills it with `clearValue` first, and `storeOp: 'store'` keeps what is drawn. `draw(3)` runs the vertex shader three times; the GPU fills the triangle between the three positions and runs the fragment shader for each pixel inside it. `end()` closes the pass, `finish()` turns the recording into a command buffer, and `submit()` hands it to the GPU. The browser shows the texture when it next renders the page.
6. **Size the canvas.** A canvas's `width` and `height` attributes set how many pixels it has, 300 by 150 by default, whatever its size on the page, and the texture from `getCurrentTexture()` has exactly that size. `devicePixelRatio` is the number of screen pixels per CSS pixel: at 2, a canvas 800 CSS pixels wide covers 1,600 screen pixels and needs 1,600 of its own. The `ResizeObserver` reports the canvas's CSS size once at the start and again on every change; the callback scales it, rounds it, and clamps it between 1 and the device's `maxTextureDimension2D`, since `getCurrentTexture()` fails validation for a size of zero or above that limit. A change of `devicePixelRatio` alone, as when the window moves to a screen of another density, leaves the CSS size unchanged, so the observer does not fire and the canvas keeps its old pixel count until the next resize. Setting either attribute, even to its current value, discards the canvas's contents, so the callback draws again. An animation would draw in a `requestAnimationFrame()` loop instead, and its next `getCurrentTexture()` would return a texture of the new size.

## When the device is lost

A device can stop working while the page runs: a driver crash or update, a shader that runs too long, or the browser reclaiming resources can each lose it, and so does `device.destroy()`. `device.lost` is a promise that then resolves with a `reason`, `'destroyed'` after `destroy()` and `'unknown'` otherwise, and a `message` meant for people, not code. Everything created from the device stops working with it. The file only logs the loss. To recover, request a new adapter and device, configure the canvas with the new device, and create the shader module and the pipeline again; [Debugging and profiling WebGPU](/wiki/gpu/webgpu/debugging) covers how.

## Pitfalls

Worst first.

1. **WebGPU exists only in secure contexts.** A page loaded over plain HTTP from anything but a loopback address such as `localhost`, for example by a phone on the local network opening `http://192.168.1.20:8000/triangle.html`, has no `navigator.gpu` and draws nothing. Serve over HTTPS, or test from `localhost`.
2. **`requestAdapter()` can resolve to `null`.** Code that calls `requestDevice()` on the result without checking throws a `TypeError`, and the page stays blank. Check for `null`, as step 1 does.
3. **A canvas texture lasts one frame at most.** The browser destroys the texture from `getCurrentTexture()` when it shows it, and may do so as soon as the task that got it ends. Code that keeps that texture, or a view of it, and draws into it in a later frame gets a validation error, `Destroyed texture [...] used in a submit.` in Chrome, and the canvas keeps showing the first frame. Call `getCurrentTexture()` in each frame, in the task that draws.
4. **The canvas has its own pixel count.** Drawn without step 6's sizing, the canvas keeps its default 300 by 150 pixels, which the browser stretches to the canvas's size on the page. There is no error, only blurred edges, worse on high-density displays.

## Related

- [WebGPU](/wiki/gpu/webgpu): the objects this page uses, and which browsers have WebGPU.
- [Running a compute shader](/wiki/gpu/webgpu/compute-shader): the same steps for a computation with no canvas.
- [The rendering pipeline](/wiki/gpu/rendering-pipeline): what happens between `draw(3)` and the pixels.
- [WGSL](/wiki/gpu/webgpu/wgsl): the shading language the shaders are written in.
- [Drawing a triangle with WebGL 2](/wiki/gpu/webgl/first-triangle): the same triangle through WebGL 2.
- [Debugging and profiling WebGPU](/wiki/gpu/webgpu/debugging): reading validation errors, and recovering from device loss.

## Sources

- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), Candidate Recommendation Draft of 16 November 2026, read 20 December 2026: sections 2.2.4 (compilation caches, on the cost of compiling), 3.3 (coordinate systems), 4.1 to 4.4 (`navigator.gpu`, `requestAdapter()`, `requestDevice()`), 10 and 10.3.1 (when pipeline creation finishes, and `createRenderPipelineAsync()`), 17.1.1.3 (load and store operations), 21 (canvas rendering) and 22.1 (device loss); checked against the [Editor's Draft](https://gpuweb.github.io/gpuweb/) of 18 December 2026
- W3C, [WebGPU Shading Language](https://www.w3.org/TR/WGSL/), Candidate Recommendation Draft of 28 November 2026, read 20 December 2026: the `vertex_index` and `position` built-in values
- MDN, [WebGPU API](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API), [`GPU.requestAdapter()`](https://developer.mozilla.org/en-US/docs/Web/API/GPU/requestAdapter), [`GPUDevice.lost`](https://developer.mozilla.org/en-US/docs/Web/API/GPUDevice/lost), [the canvas element](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/canvas), [`Window.devicePixelRatio`](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio) and [Secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts), read 20 December 2026
- G. Tavares, [WebGPU Fundamentals](https://webgpufundamentals.org/webgpu/lessons/webgpu-fundamentals.html) and [WebGPU Resizing the Canvas](https://webgpufundamentals.org/webgpu/lessons/webgpu-resizing-the-canvas.html), webgpufundamentals.org, read 20 December 2026
- B. Jones, [WebGPU Device Loss best practices](https://toji.dev/webgpu-best-practices/device-loss), toji.dev, read 20 December 2026; Jones is an editor of the WebGPU specification
- This wiki's runs of the page in headless Chrome with WebGPU on SwiftShader, 20 December 2026, made with the harness in the repository's `scripts/gpu-probe/`: the triangle's centre and the canvas's corners read back as the triangle's and the clear colour, the canvas got 1,600 by 1,200 pixels at a `devicePixelRatio` of 2, and probes of a non-secure origin, Chrome without WebGPU enabled, a reused canvas texture, canvas sizes of 0 and 8,193 pixels, a canvas left at its default size, and a change of `devicePixelRatio` without a resize
