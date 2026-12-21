// Backs content/wiki/gpu/webgpu/from-webgl.md. Two conventions that change // probe
// the picture rather than raise an error, run under Dawn: // probe
// 1. Depth: a WebGL projection matrix puts clip z in -w..w, and WebGPU clips // probe
//    z below 0, so near geometry vanishes until the matrix is fixed. // probe
// 2. Rows: WebGPU writes NDC y = +1 to texel row 0, so a full-screen pass // probe
//    that computes uv = pos * 0.5 + 0.5 as in WebGL samples upside down. // probe
//   node scripts/gpu-probe/dawn.mjs scripts/gpu-probe/samples/webgpu-from-webgl.mjs // probe
const adapter = await navigator.gpu.requestAdapter(); // probe
const device = await adapter.requestDevice(); // probe
const size = 8; // probe

// A typical WebGL perspective matrix, column-major: clip z from -w to w. // probe
function perspective(fovY, aspect, near, far) { // probe
  const f = 1 / Math.tan(fovY / 2); // probe
  return new Float32Array([ // probe
    f / aspect, 0, 0, 0, // probe
    0, f, 0, 0, // probe
    0, 0, (far + near) / (near - far), -1, // probe
    0, 0, (2 * far * near) / (near - far), 0, // probe
  ]); // probe
} // probe

// WebGPU clips z to 0..w: rewrite the z row so that clip z becomes (z + w) / 2.
function fixDepthRange(m) {
  for (let col = 0; col < 4; col++) {
    m[col * 4 + 2] = (m[col * 4 + 2] + m[col * 4 + 3]) / 2;
  }
  return m;
}

const target = (format = 'rgba8unorm') => device.createTexture({ size: [size, size], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING }); // probe
async function rowsOf(texture) { // probe
  const buffer = device.createBuffer({ size: 256 * size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); // probe
  const encoder = device.createCommandEncoder(); // probe
  encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: 256 }, [size, size]); // probe
  device.queue.submit([encoder.finish()]); // probe
  await buffer.mapAsync(GPUMapMode.READ); // probe
  const bytes = new Uint8Array(buffer.getMappedRange().slice(0)); // probe
  buffer.unmap(); // probe
  return Array.from({ length: size }, (_, row) => bytes[row * 256 + 4 * (size / 2)]); // red byte at the middle column of each row // probe
} // probe

// 1. Depth. A red quad wider than the view at view-space depth z. // probe
const quadModule = device.createShaderModule({ code: ` // probe
struct U { proj: mat4x4f, z: f32 } // probe
@group(0) @binding(0) var<uniform> u: U; // probe
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { // probe
  let c = array(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1)); // probe
  return u.proj * vec4f(c[i] * 10.0, u.z, 1); // probe
} // probe
@fragment fn fs() -> @location(0) vec4f { return vec4f(1, 0, 0, 1); }` }); // probe
const quadPipeline = device.createRenderPipeline({ layout: 'auto', vertex: { module: quadModule }, fragment: { module: quadModule, targets: [{ format: 'rgba8unorm' }] } }); // probe
async function drawQuad(proj, z) { // probe
  const ubo = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); // probe
  device.queue.writeBuffer(ubo, 0, proj); // probe
  device.queue.writeBuffer(ubo, 64, new Float32Array([z])); // probe
  const texture = target(); // probe
  const encoder = device.createCommandEncoder(); // probe
  const pass = encoder.beginRenderPass({ colorAttachments: [{ view: texture.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }] }); // probe
  pass.setPipeline(quadPipeline); // probe
  pass.setBindGroup(0, device.createBindGroup({ layout: quadPipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubo } }] })); // probe
  pass.draw(6); // probe
  pass.end(); // probe
  device.queue.submit([encoder.finish()]); // probe
  return (await rowsOf(texture))[size / 2] === 255 ? 'drawn' : 'clipped'; // probe
} // probe
const aspect = 1; // probe
const projection = fixDepthRange(perspective(Math.PI / 3, aspect, 1, 10));
for (const z of [-1.5, -1.9, -5]) { // probe
  const webglStyle = await drawQuad(perspective(Math.PI / 3, aspect, 1, 10), z); // probe
  const fixed = await drawQuad(projection, z); // probe
  console.log(`[depth] near 1, far 10, quad at distance ${-z}: WebGL matrix ${webglStyle}; fixed matrix ${fixed}`); // probe
} // probe
console.log(`[depth] distance where the WebGL matrix gives NDC z = 0: 2nf/(n+f) = ${(2 * 10) / 11}`); // probe

// 2. Rows. Draw red into the top half of clip space (y > 0), then copy it // probe
// with a full-screen pass, once with WebGL's uv and once flipped. // probe
const halfModule = device.createShaderModule({ code: ` // probe
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { // probe
  let c = array(vec2f(-1, 0), vec2f(1, 0), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, 0), vec2f(1, 1)); // probe
  return vec4f(c[i], 0.5, 1); // probe
} // probe
@fragment fn fs() -> @location(0) vec4f { return vec4f(1, 0, 0, 1); }` }); // probe
const halfPipeline = device.createRenderPipeline({ layout: 'auto', vertex: { module: halfModule }, fragment: { module: halfModule, targets: [{ format: 'rgba8unorm' }] } }); // probe
const source = target(); // probe
{ // probe
  const encoder = device.createCommandEncoder(); // probe
  const pass = encoder.beginRenderPass({ colorAttachments: [{ view: source.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }] }); // probe
  pass.setPipeline(halfPipeline); // probe
  pass.draw(6); // probe
  pass.end(); // probe
  device.queue.submit([encoder.finish()]); // probe
} // probe
const redRows = (rows) => rows.flatMap((r, i) => (r === 255 ? [i] : [])).join(','); // probe
console.log(`[rows] clip-space y > 0 lands in texel rows ${redRows(await rowsOf(source))} of ${size} (row 0 is the first row in memory)`); // probe
for (const [name, uv] of [['WebGL-style uv = pos * 0.5 + 0.5', 'pos * 0.5 + 0.5'], ['flipped uv', 'vec2f(pos.x, -pos.y) * 0.5 + 0.5']]) { // probe
  const blit = device.createShaderModule({ code: ` // probe
struct Out { @builtin(position) position: vec4f, @location(0) uv: vec2f } // probe
@group(0) @binding(0) var src: texture_2d<f32>; // probe
@group(0) @binding(1) var samp: sampler; // probe
@vertex fn vs(@builtin(vertex_index) i: u32) -> Out { // probe
  let pos = array(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3))[i]; // probe
  return Out(vec4f(pos, 0, 1), ${uv}); // probe
} // probe
@fragment fn fs(@location(0) uv: vec2f) -> @location(0) vec4f { return textureSample(src, samp, uv); }` }); // probe
  const pipeline = device.createRenderPipeline({ layout: 'auto', vertex: { module: blit }, fragment: { module: blit, targets: [{ format: 'rgba8unorm' }] } }); // probe
  const out = target(); // probe
  const encoder = device.createCommandEncoder(); // probe
  const pass = encoder.beginRenderPass({ colorAttachments: [{ view: out.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }] }); // probe
  pass.setPipeline(pipeline); // probe
  pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: source.createView() }, { binding: 1, resource: device.createSampler() }] })); // probe
  pass.draw(3); // probe
  pass.end(); // probe
  device.queue.submit([encoder.finish()]); // probe
  console.log(`[rows] full-screen copy with ${name}: red in rows ${redRows(await rowsOf(out))}`); // probe
} // probe
