---
title: "GPU-driven rendering"
weight: 30
---

A compute pass, a batch of compute-shader work, tests every object's bounding sphere, a sphere enclosing the object, against the camera's view and appends the survivors to a list in a storage buffer, GPU memory that shaders can write, counting them into the arguments of an indirect draw. The render pass, where the drawing happens, then calls `drawIndirect`, which reads its vertex and instance counts from that buffer when the GPU executes it. The CPU never looks at an object: each frame it resets the counts, dispatches the culling and replays the same few draws, one per mesh, so its work stops growing with the number of objects. The same compute pass can choose each object's level of detail, a coarser mesh for a more distant object. It can also drop objects hidden behind others, given a depth pyramid: a chain of shrinking copies of the depth buffer, which holds the depth of the nearest surface drawn at each pixel.

## Indirect draws read their counts from a buffer

`drawIndirect(buffer, offset)` takes the four arguments of `draw()` from a buffer, as 32-bit unsigned integers, 16 bytes in all: vertexCount, instanceCount (how many copies, or instances, of the mesh to draw), firstVertex and firstInstance. `drawIndexedIndirect` reads five, 20 bytes: indexCount, instanceCount, firstIndex, a signed baseVertex and firstInstance. The offset must be a multiple of 4, and the buffer needs the `INDIRECT` usage, plus `STORAGE` so that a compute shader can write it. The GPU reads the values when the draw executes, not when it is encoded, so a draw recorded once picks up new counts every frame.

firstInstance must be 0 unless the device has the optional `indirect-first-instance` feature; without it, a draw whose firstInstance is not 0 does nothing. The feature matters because the vertex shader's `instance_index` starts at firstInstance, so with it several draws can each read their own part of one list.

## Cull with a bounding sphere

Each object carries a bounding sphere, a centre and radius that enclose its mesh. The view frustum, the truncated pyramid the camera sees, is bounded by six planes, and Gribb and Hartmann showed in 2001 that they come straight from the view-projection matrix, which takes world positions to [clip space](/wiki/gpu/rendering-pipeline#what-the-vertex-shader-must-output), the coordinates the GPU clips against. For a shader that multiplies the matrix by a column vector, as the example's does, each is the fourth row plus or minus one of the first three, except the near plane, which is the third row alone because WebGPU's depth range, like Direct3D's, starts at 0. `frustumPlanes` in the example does this, then scales each plane so that `dot(plane.xyz, p) + plane.w` is the signed distance from point `p` to the plane, positive inside. A sphere that is more than its radius outside any plane cannot be seen. The test never drops a visible object; near the frustum's edges and corners it keeps a few invisible ones.

## Append the survivors with atomicAdd

A surviving object claims a slot with `atomicAdd(&draws[lod].instanceCount, 1u)`, which adds one to the draw's instance count and returns the count before the addition: the object's index in the list of visible objects. An atomic operation reads, modifies and writes as one indivisible step, so no two invocations get the same slot. The vertex shader reads `objects[visible[instance_index]]`, so instance i of the draw is the i-th survivor. Each frame begins by writing the initial arguments back with `writeBuffer`, setting the counts to zero. The survivors' order can change from run to run, which opaque objects drawn with a depth test do not notice; where order matters, [compact with a scan](/wiki/gpu/compute/parallel-primitives), which keeps the original order.

## The example

The program culls four objects: a near one, a farther one, one outside the view and one beyond the last level of detail. The draws are recorded once into a [render bundle](/wiki/gpu/webgpu/best-practices#make-fewer-calls-per-frame), a recording of draw commands that can be replayed every frame, and each reads its buffers through a bind group, the set of buffers bound to its shaders. In the run behind this page the arguments after culling were `[48, 1, 0, 0, 12, 1, 0, 0]`, one instance of each mesh, and the canvas showed the two survivors and nothing where the distant object would have been.

```html
<!doctype html>
<canvas width="256" height="256"></canvas>
<script type="module">
const adapter = await navigator.gpu.requestAdapter();
const device = await adapter.requestDevice();
const canvas = document.querySelector('canvas');
const context = canvas.getContext('webgpu');
const format = navigator.gpu.getPreferredCanvasFormat();
context.configure({ device, format });

// Each object: bounding-sphere centre x, y, z and radius, then colour r, g, b, a.
const objects = new Float32Array([
  -2, 0, -4, 1, 1, 0, 0, 1, // near: fine mesh
  4, 4, -16, 1, 0, 1, 0, 1, // farther: coarse mesh
  30, 0, -5, 1, 0, 0, 1, 1, // outside the view: culled
  0, -12, -60, 4, 1, 1, 0, 1, // beyond the last level of detail: culled
]);
const objectCount = objects.length / 8;

// Perspective projection for WebGPU's 0..1 depth range, from a camera at
// the origin looking down -z, column-major as WGSL's mat4x4f expects.
function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, far / (near - far), -1,
    0, 0, (near * far) / (near - far), 0,
  ]);
}

// The six frustum planes are sums and differences of the matrix's rows,
// scaled so that dot(plane.xyz, p) + plane.w is the distance of point p
// from the plane, positive on the inside.
function frustumPlanes(m) {
  const row = (r) => [m[r], m[4 + r], m[8 + r], m[12 + r]];
  const [x, y, z, w] = [row(0), row(1), row(2), row(3)];
  const planes = [
    w.map((v, i) => v + x[i]), // left
    w.map((v, i) => v - x[i]), // right
    w.map((v, i) => v + y[i]), // bottom
    w.map((v, i) => v - y[i]), // top
    z, // near: WebGPU's depth range starts at 0
    w.map((v, i) => v - z[i]), // far
  ];
  return planes.flatMap((p) => p.map((v) => v / Math.hypot(p[0], p[1], p[2])));
}

const viewProj = perspective(Math.PI / 2, canvas.width / canvas.height, 0.1, 100);
const camera = new Float32Array(44); // matches struct Camera below
camera.set(viewProj, 0);
camera.set(frustumPlanes(viewProj), 16);
camera.set([0, 0, 0], 40); // camera position

// A regular polygon in the xy-plane as a triangle list, its corners on the
// unit circle so that it stays inside the bounding sphere.
function polygon(sides) {
  const v = [];
  for (let i = 0; i < sides; i++) {
    const a = (2 * Math.PI * i) / sides;
    const b = (2 * Math.PI * (i + 1)) / sides;
    v.push(0, 0, Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b));
  }
  return new Float32Array(v);
}
const lods = [polygon(16), polygon(4)]; // fine and coarse meshes

// One block of indirect draw arguments per level of detail: vertexCount,
// instanceCount, firstVertex, firstInstance. The cull pass counts instances.
const drawArgs = new Uint32Array([
  lods[0].length / 2, 0, 0, 0,
  lods[1].length / 2, 0, 0, 0,
]);

function buffer(data, usage) {
  const b = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(b, 0, data);
  return b;
}
const objectBuffer = buffer(objects, GPUBufferUsage.STORAGE);
const cameraBuffer = buffer(camera, GPUBufferUsage.UNIFORM);
const meshes = lods.map((mesh) => buffer(mesh, GPUBufferUsage.VERTEX));
// COPY_SRC only so that the arguments can be copied out to check the culling.
const drawBuffer = buffer(drawArgs,
  GPUBufferUsage.INDIRECT | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
// One list of visible object indices per level of detail. Each list starts
// at a multiple of 256 bytes, the default minStorageBufferOffsetAlignment.
const capacity = Math.ceil(objectCount / 64) * 64;
const visibleBuffer = device.createBuffer({ size: 2 * capacity * 4, usage: GPUBufferUsage.STORAGE });

const shared = /* wgsl */ `
  struct Object { center: vec3f, radius: f32, color: vec4f }
  struct Camera { viewProj: mat4x4f, planes: array<vec4f, 6>, position: vec3f }
`;

const cullModule = device.createShaderModule({
  code: shared + /* wgsl */ `
    struct DrawArgs {
      vertexCount: u32,
      instanceCount: atomic<u32>,
      firstVertex: u32,
      firstInstance: u32,
    }
    const LOD0_END = 10.0; // beyond this distance, use the coarse mesh
    const LOD1_END = 40.0; // beyond this distance, draw nothing

    @group(0) @binding(0) var<uniform> camera: Camera;
    @group(0) @binding(1) var<storage, read> objects: array<Object>;
    @group(0) @binding(2) var<storage, read_write> draws: array<DrawArgs, 2>;
    @group(0) @binding(3) var<storage, read_write> visible: array<u32>;

    @compute @workgroup_size(64)
    fn cull(@builtin(global_invocation_id) id: vec3u) {
      let i = id.x;
      if (i >= arrayLength(&objects)) {
        return;
      }
      let obj = objects[i];
      // Culled if the sphere lies wholly outside any of the six planes.
      for (var p = 0u; p < 6u; p++) {
        let plane = camera.planes[p];
        if (dot(plane.xyz, obj.center) + plane.w < -obj.radius) {
          return;
        }
      }
      let d = distance(obj.center, camera.position);
      if (d > LOD1_END) {
        return;
      }
      let lod = select(0u, 1u, d > LOD0_END);
      // Claim the next slot in this level's list and count the instance.
      let slot = atomicAdd(&draws[lod].instanceCount, 1u);
      visible[lod * (arrayLength(&visible) / 2u) + slot] = i;
    }`,
});

const drawModule = device.createShaderModule({
  code: shared + /* wgsl */ `
    @group(0) @binding(0) var<uniform> camera: Camera;
    @group(0) @binding(1) var<storage, read> objects: array<Object>;
    @group(0) @binding(2) var<storage, read> visible: array<u32>; // one level's list

    struct Varyings {
      @builtin(position) position: vec4f,
      @location(0) color: vec4f,
    }

    @vertex
    fn vs(@location(0) corner: vec2f,
          @builtin(instance_index) instance: u32) -> Varyings {
      let obj = objects[visible[instance]];
      let world = obj.center + vec3f(corner * obj.radius, 0.0);
      return Varyings(camera.viewProj * vec4f(world, 1.0), obj.color);
    }

    @fragment
    fn fs(v: Varyings) -> @location(0) vec4f {
      return v.color;
    }`,
});

const cullPipeline = device.createComputePipeline({
  layout: 'auto',
  compute: { module: cullModule },
});
const drawPipeline = device.createRenderPipeline({
  layout: 'auto',
  vertex: {
    module: drawModule,
    buffers: [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] }],
  },
  fragment: { module: drawModule, targets: [{ format }] },
});

const cullGroup = device.createBindGroup({
  layout: cullPipeline.getBindGroupLayout(0),
  entries: [
    { binding: 0, resource: { buffer: cameraBuffer } },
    { binding: 1, resource: { buffer: objectBuffer } },
    { binding: 2, resource: { buffer: drawBuffer } },
    { binding: 3, resource: { buffer: visibleBuffer } },
  ],
});
const drawGroups = [0, 1].map((lod) => device.createBindGroup({
  layout: drawPipeline.getBindGroupLayout(0),
  entries: [
    { binding: 0, resource: { buffer: cameraBuffer } },
    { binding: 1, resource: { buffer: objectBuffer } },
    { binding: 2, resource: { buffer: visibleBuffer, offset: lod * capacity * 4, size: capacity * 4 } },
  ],
}));

// The draws never change, only their arguments do, so record them once.
const bundleEncoder = device.createRenderBundleEncoder({ colorFormats: [format] });
bundleEncoder.setPipeline(drawPipeline);
for (let lod = 0; lod < 2; lod++) {
  bundleEncoder.setVertexBuffer(0, meshes[lod]);
  bundleEncoder.setBindGroup(0, drawGroups[lod]);
  bundleEncoder.drawIndirect(drawBuffer, lod * 16);
}
const bundle = bundleEncoder.finish();

// Call once per frame, after writing any camera change to cameraBuffer.
function frame() {
  device.queue.writeBuffer(drawBuffer, 0, drawArgs); // instance counts back to 0
  const encoder = device.createCommandEncoder();
  const cull = encoder.beginComputePass();
  cull.setPipeline(cullPipeline);
  cull.setBindGroup(0, cullGroup);
  cull.dispatchWorkgroups(Math.ceil(objectCount / 64));
  cull.end();
  const pass = encoder.beginRenderPass({
    colorAttachments: [{
      view: context.getCurrentTexture().createView(),
      clearValue: { r: 0.2, g: 0.2, b: 0.2, a: 1 },
      loadOp: 'clear',
      storeOp: 'store',
    }],
  });
  pass.executeBundles([bundle]);
  pass.end();
  device.queue.submit([encoder.finish()]);
}
frame();

</script>
```

## Choose the level of detail in the same pass

The cull shader already has each survivor's distance from the camera, so it also picks the mesh: a 16-sided polygon within 10 units, a 4-sided one to 40, nothing beyond. Each level of detail has its own vertex buffer, its own block of indirect arguments and its own part of the visible list. Without `indirect-first-instance`, each level's draw gets its own bind group, covering only that level's part of the list. Each part must start at a multiple of `minStorageBufferOffsetAlignment`, 256 bytes by default, which is why `capacity` rounds up to 64 entries. With the feature, one bind group can serve every level, and each draw's firstInstance points at its part.

## Skip hidden objects with a depth pyramid

An object inside the frustum can still be hidden behind nearer ones. A depth pyramid, or hierarchical Z map, is a chain of ever smaller copies of the depth buffer in which, as Daniel Rákos describes it, each texel (texture element) holds "the maximum depth of all corresponding texels" in the next larger level: the farthest surface in that patch of screen. To test an object, project its bounds to a screen rectangle that encloses them. Graham Wihlidal's GDC 2016 talk on culling in compute warns that "spheres become ellipsoids under projection", so a sphere's rectangle must enclose an ellipse, not a circle. Read the 2×2 block of texels that covers the rectangle at the level where it is at most one texel across, and compare the farthest of them with the object's nearest point. If the object is farther, something covers it. With reversed depth, where far is 0, the pyramid keeps minimums instead.

This frame's depth does not exist until the frame is drawn, so use RedLynx's two-phase occlusion culling, which Sebastian Aaltonen presented in the SIGGRAPH 2015 talk "GPU-Driven Rendering Pipelines":

1. Cull against the pyramid built from the previous frame's depth, and draw the objects that pass.
2. Rebuild the pyramid from the depth those draws wrote.
3. Retest the objects step 1 rejected against the new pyramid, and draw those now visible, which the slides call false negatives.

Step 3 draws what the old depth wrongly hid, so an object coming into view is drawn in the same frame. The price is a second cull pass and a pyramid rebuild every frame; [What it costs](#what-it-costs) gives RedLynx's figures for both phases.

## What WebGPU lacks

Vulkan and Direct3D 12 can, on hardware that supports it, issue many indirect draws in one call and read the number of draws from a buffer as well, so the GPU decides how many draws there are. WebGPU's `drawIndirect` performs exactly one draw; [What is coming next](/wiki/gpu/future) covers the proposal to add multi-draw indirect. Until then, the fallback is the example's: record one `drawIndirect()` per possible draw, one per combination of pipeline and mesh, and let the cull pass leave the instance count of each culled draw at zero. Where the meshes are too many for a draw each, merge them so that one draw covers many. Split every mesh into clusters of exactly 64 vertices, each a triangle strip (every vertex after the first two adds a triangle), and have the vertex shader fetch each cluster's vertices from a shared buffer. RedLynx's benchmark did this on a DirectX 11 path without multi-draw and rendered 250,000 separately moving objects, from more than 10,000 meshes, with "only two DrawInstancedIndirect calls"; Assassin's Creed Unity used multi-draw indirect instead.

## What it costs

However many objects there are, each frame the CPU writes 32 bytes of draw arguments, plus the camera when it moves, encodes one dispatch and replays one render bundle. What grows is the number of draws in the bundle, one per pipeline and mesh, and the GPU's share: the cull pass runs one invocation per object every frame, visible or not. In RedLynx's benchmark, on an Xbox One at 1080p, culling and level-of-detail selection for 250,000 objects took 0.28 ms of GPU time in the first phase and 0.26 ms in the second, cluster culling another 0.13 ms and building the pyramid 0.06 ms, against 1.60 ms of drawing and 2.3 ms in all; the CPU time was 0.2 ms on one core. Read the counts back, as `COPY_SRC` allows, only to debug: waiting for them makes the CPU wait for the GPU.

## Related

- [Reduce, scan and sort on the GPU](/wiki/gpu/compute/parallel-primitives): ordered compaction, and the atomics used here.
- [Moving computation onto the GPU](/wiki/gpu/compute): which other work moves to the GPU, and why.
- [The rendering pipeline](/wiki/gpu/rendering-pipeline): what happens between a draw call and pixels.
- [Data transfer](/wiki/gpu/compute/data-transfer): why reading results back stalls.
- [WebGPU best practices](/wiki/gpu/webgpu/best-practices): render bundles and the rest of the CPU-side costs.
- [What is coming next](/wiki/gpu/future): multi-draw indirect and other proposals.

## Sources

- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), Candidate Recommendation Draft, 16 November 2026: `drawIndirect` and `drawIndexedIndirect` (§17.2.1), triangle strips (§10.3.2), bundles (§18), the `indirect-first-instance` feature (§25.10), limits (§3.6.2), bind group layout rules (§8.1.1). Read 2026-12-20.
- W3C, [WebGPU Shading Language](https://www.w3.org/TR/WGSL/), Candidate Recommendation Draft, 28 November 2026: `instance_index` (§13.3.1.1.6), atomic functions (§17.8). Read 2026-12-20.
- D. Rákos, [Hierarchical-Z map based occlusion culling](https://www.rastergrid.com/blog/2010/10/hierarchical-z-map-based-occlusion-culling/), RasterGrid blog, October 2010; read 2026-12-20.
- G. Gribb and K. Hartmann, [Fast Extraction of Viewing Frustum Planes from the World-View-Projection Matrix](https://www.gamedevs.org/uploads/fast-extraction-viewing-frustum-planes-from-world-view-projection-matrix.pdf), 15 June 2001; read 2026-12-20.
- U. Haar and S. Aaltonen, [GPU-Driven Rendering Pipelines](http://advances.realtimerendering.com/s2015/aaltonenhaar_siggraph2015_combined_final_footer_220dpi.pdf), Advances in Real-Time Rendering in Games course, SIGGRAPH 2015; read 2026-12-20.
- G. Wihlidal, [Optimizing the Graphics Pipeline with Compute](https://www.gdcvault.com/play/1023109/Optimizing-the-Graphics-Pipeline-With), GDC 2016; slide text read in the [author's upload](https://www.slideshare.net/slideshow/optimizing-the-graphics-pipeline-with-compute-gdc-2016/59747720), 2026-12-20.
- GPU for the Web Working Group, issues [1354](https://github.com/gpuweb/gpuweb/issues/1354) and [5175](https://github.com/gpuweb/gpuweb/issues/5175) and pull request [2315](https://github.com/gpuweb/gpuweb/pull/2315) on multi-draw indirect, read 2026-12-20.
- This wiki's run of the sample `compute-gpu-driven-rendering.html` in the repository's `scripts/gpu-probe/`, 20 December 2026.
