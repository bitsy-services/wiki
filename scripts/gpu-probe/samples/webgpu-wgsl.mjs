// Backs content/wiki/gpu/webgpu/wgsl.md. Compiles every WGSL snippet on the // probe
// page, prints each module's compilation messages, and runs the snippets // probe
// that compute something to check their memory layouts and results. // probe
//   node scripts/gpu-probe/dawn.mjs scripts/gpu-probe/samples/webgpu-wgsl.mjs // probe
const adapter = await navigator.gpu.requestAdapter();
const hasF16 = adapter.features.has('shader-f16');
const device = await adapter.requestDevice({
  requiredFeatures: hasF16 ? ['shader-f16'] : [],
});

async function compile(name, code, expectError = false) { // probe
  device.pushErrorScope('validation'); // probe
  const module = device.createShaderModule({ code }); // probe
  const info = await module.getCompilationInfo(); // probe
  const error = await device.popErrorScope(); // probe
  const msgs = info.messages.map((m) => `  ${m.type} ${m.lineNum}:${m.linePos} ${m.message}`); // probe
  console.log(`[${name}] ${info.messages.length ? 'messages:' : 'no messages'}`); // probe
  for (const m of msgs) console.log(m); // probe
  if (error) console.log(`  validation error scope: ${error.message.split('\n')[0]}`); // probe
  if (expectError !== Boolean(error)) throw new Error(`${name}: expected ${expectError ? 'an error' : 'no error'}`); // probe
  return module; // probe
} // probe
async function run(module, entryPoint, buffers, workgroups, constants = {}) { // probe
  const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint, constants } }); // probe
  const bindGroup = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })) }); // probe
  const encoder = device.createCommandEncoder(); // probe
  const pass = encoder.beginComputePass(); // probe
  pass.setPipeline(pipeline); // probe
  pass.setBindGroup(0, bindGroup); // probe
  pass.dispatchWorkgroups(workgroups); // probe
  pass.end(); // probe
  device.queue.submit([encoder.finish()]); // probe
} // probe
async function readBack(buffer, Type = Float32Array) { // probe
  const copy = device.createBuffer({ size: buffer.size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); // probe
  const encoder = device.createCommandEncoder(); // probe
  encoder.copyBufferToBuffer(buffer, 0, copy, 0, buffer.size); // probe
  device.queue.submit([encoder.finish()]); // probe
  await copy.mapAsync(GPUMapMode.READ); // probe
  const out = new Type(copy.getMappedRange().slice(0)); // probe
  copy.unmap(); // probe
  return out; // probe
} // probe
function storage(data) { // probe
  const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST }); // probe
  device.queue.writeBuffer(buffer, 0, data); // probe
  return buffer; // probe
} // probe
const close = (a, b) => Math.abs(a - b) < 1e-5; // probe

// 1. The complete shader: one step of the particle simulation. // probe
const particleShader = /* wgsl */ ` // probe
struct Particle {
  pos: vec2f,
  vel: vec2f,
}

struct Params {
  dt: f32,         // byte offset 0
  gravity: vec2f,  // byte offset 8: a vec2f is aligned to 8 bytes
  count: u32,      // byte offset 16; the struct is 24 bytes
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;

@compute @workgroup_size(64)
fn advance(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  var p = particles[i];
  p.vel += params.gravity * params.dt;
  p.pos += p.vel * params.dt;
  particles[i] = p;
}
`; // probe
const particleModule = await compile('particle', particleShader); // probe
const count = 100; // probe
const initial = new Float32Array(count * 4).map((_, k) => ((k * 37) % 11) / 10 - 0.5); // probe
const particleBuffer = storage(initial); // probe
const paramsBuffer = device.createBuffer({
  size: 24,
  usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
});
const params = new ArrayBuffer(24);
new Float32Array(params, 0, 1).set([1 / 60]);   // dt
new Float32Array(params, 8, 2).set([0, -9.8]);  // gravity
new Uint32Array(params, 16, 1).set([count]);    // count
device.queue.writeBuffer(paramsBuffer, 0, params);
await run(particleModule, 'advance', [paramsBuffer, particleBuffer], Math.ceil(count / 64)); // probe
const stepped = await readBack(particleBuffer); // probe
let particleOk = true; // probe
for (let i = 0; i < count; i++) { // probe
  const vx = initial[i * 4 + 2], vy = initial[i * 4 + 3] + Math.fround(-9.8) * Math.fround(1 / 60); // probe
  const want = [initial[i * 4] + vx / 60, initial[i * 4 + 1] + vy / 60, vx, vy]; // probe
  for (let c = 0; c < 4; c++) if (!close(stepped[i * 4 + c], want[c])) particleOk = false; // probe
} // probe
console.log(`[particle] particle 1 after one step: ${Array.from(stepped.slice(4, 8)).map((v) => v.toFixed(5)).join(', ')}; all ${count} match the CPU: ${particleOk}`); // probe
if (!particleOk) throw new Error('particle results differ'); // probe

// 2. Types: no implicit conversion between concrete types; literals adapt. // probe
const typesSnippet = /* wgsl */ ` // probe
fn scale(v: vec3f, k: i32) -> vec3f {
  return v * f32(k) * 2;   // f32(k) is required; the literal 2 becomes an f32
}
`; // probe
await compile('types', typesSnippet); // probe
await compile('types-without-conversion', typesSnippet.replace('v * f32(k) * 2', 'v * k * 2'), true); // probe
await compile('literal-into-f32', 'fn f() -> f32 { let x: f32 = 1; return x; }'); // probe
await compile('untyped-const-into-f32', 'const c = 1;\nfn f() -> f32 { let y: f32 = c; return y; }'); // probe
await compile('vec3f-times-f32', 'fn f(v: vec3f, s: f32) -> vec3f { return v * s; }'); // probe
await compile('ternary', 'fn f(c: bool) -> f32 { return c ? 1.0 : 0.0; }', true); // probe
await compile('preprocessor', '#define N 4\nfn f() -> i32 { return N; }', true); // probe
await compile('helper-named-mod', 'fn mod(x: f32, y: f32) -> f32 { return x - y * floor(x / y); }', true); // probe
await compile('recursion', 'fn f(n: i32) -> i32 { if (n <= 0) { return 0; } return f(n - 1); }', true); // probe

// 3. Address spaces. // probe
const addressSpaces = /* wgsl */ ` // probe
var<private> seed: u32;                // one copy per invocation
var<workgroup> tile: array<f32, 64>;   // one copy per workgroup; compute only

@group(0) @binding(0) var<uniform> params: Params;               // read-only
@group(0) @binding(1) var<storage, read> input: array<f32>;      // read-only
@group(0) @binding(2) var<storage, read_write> output: array<f32>;
@group(0) @binding(3) var tex: texture_2d<f32>;   // textures and samplers
@group(0) @binding(4) var samp: sampler;          // are written without one

fn f() -> f32 {
  var x = 1.0;   // function address space: a local variable
  return x;
}
`; // probe
const addressProbe = 'struct Params { dt: f32 }\n' + addressSpaces + '@fragment fn fs() -> @location(0) vec4f { seed = 1u; output[0] = input[0] + params.dt + f(); return textureSample(tex, samp, vec2f(0)); }\n@compute @workgroup_size(64) fn cs(@builtin(local_invocation_index) i: u32) { tile[i] = f32(seed); }'; // probe
await compile('address-spaces', addressProbe); // probe

// 4. Layout of a struct with vec3f members, read back through a storage buffer. // probe
const lightSnippet = /* wgsl */ ` // probe
struct Light {
  position: vec3f,   // offset 0, size 12, alignment 16
  intensity: f32,    // offset 12: the 4 bytes left after the vec3f
  color: vec3f,      // offset 16
}                    // size 32: rounded up to a multiple of 16

@group(0) @binding(0) var<storage, read> lights: array<Light>;   // stride 32
`; // probe
const lightProbe = lightSnippet + '@group(0) @binding(1) var<storage, read_write> out: array<f32>;\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let l = lights[id.x]; let b = id.x * 7u; out[b] = l.position.x; out[b + 1] = l.position.y; out[b + 2] = l.position.z; out[b + 3] = l.intensity; out[b + 4] = l.color.r; out[b + 5] = l.color.g; out[b + 6] = l.color.b; }'; // probe
const lightModule = await compile('light-layout', lightProbe); // probe
const lightCount = 3; // probe
const lights = Array.from({ length: lightCount }, (_, i) => ({ position: [i + 0.1, i + 0.2, i + 0.3], intensity: i + 0.4, color: [i + 0.5, i + 0.6, i + 0.7] })); // probe
const lightsIn = lights.flatMap((l) => [...l.position, l.intensity, ...l.color]); // probe
const data = new Float32Array(lightCount * 8);   // 8 floats (32 bytes) per light
for (let i = 0; i < lightCount; i++) {
  const { position: [x, y, z], intensity, color: [r, g, b] } = lights[i];
  data.set([x, y, z, intensity, r, g, b], i * 8);   // the eighth float is padding
}
const lightOut = storage(new Float32Array(lightCount * 7)); // probe
await run(lightModule, 'main', [storage(data), lightOut], lightCount); // probe
const lightRead = await readBack(lightOut); // probe
const lightOk = lightsIn.every((v, k) => close(v, lightRead[k])); // probe
console.log(`[light-layout] fields read back in order: ${lightOk}`); // probe
if (!lightOk) throw new Error('light layout differs'); // probe

// 4b. Eight weights in a uniform buffer, packed as two vec4f. // probe
const kernelSnippet = /* wgsl */ ` // probe
struct Kernel {
  weights: array<vec4f, 2>,   // eight weights; weight i is weights[i / 4][i % 4]
}
@group(0) @binding(0) var<uniform> kernel: Kernel;
`; // probe
const kernelProbe = kernelSnippet + '@group(0) @binding(1) var<storage, read_write> out: array<f32>;\n@compute @workgroup_size(8) fn main(@builtin(local_invocation_index) i: u32) { out[i] = kernel.weights[i / 4][i % 4]; }'; // probe
const kernelModule = await compile('kernel-vec4-packing', kernelProbe); // probe
const weights = new Float32Array([0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5]); // probe
const kernelBuffer = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); // probe
device.queue.writeBuffer(kernelBuffer, 0, weights); // probe
const kernelOut = storage(new Float32Array(8)); // probe
await run(kernelModule, 'main', [kernelBuffer, kernelOut], 1); // probe
const kernelRead = await readBack(kernelOut); // probe
console.log(`[kernel-vec4-packing] weights read back: ${Array.from(kernelRead).join(', ')}`); // probe
const plainArray = 'struct Kernel { weights: array<f32, 8> }\n@group(0) @binding(0) var<uniform> kernel: Kernel;\n@group(0) @binding(1) var<storage, read_write> out: array<f32>;\n@compute @workgroup_size(8) fn main(@builtin(local_invocation_index) i: u32) { out[i] = kernel.weights[i]; }'; // probe
console.log(`[uniform_buffer_standard_layout] listed in wgslLanguageFeatures: ${navigator.gpu.wgslLanguageFeatures.has('uniform_buffer_standard_layout')}`); // probe
await compile('uniform-array-f32-without-requires', plainArray); // probe
const plainModule = await compile('uniform-array-f32-with-requires', 'requires uniform_buffer_standard_layout;\n' + plainArray); // probe
const plainOut = storage(new Float32Array(8)); // probe
await run(plainModule, 'main', [kernelBuffer, plainOut], 1); // probe
console.log(`[uniform-array-f32-with-requires] weights read with a 4-byte stride: ${Array.from(await readBack(plainOut)).join(', ')}`); // probe
await compile('unknown-language-feature', 'requires no_such_feature;\nfn f() {}', true); // probe

// 5. Uniformity: a sample in a branch that depends on a varying input. // probe
const nonUniform = /* wgsl */ ` // probe
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;

@fragment
fn fs(@location(0) uv: vec2f) -> @location(0) vec4f {
  if (uv.x > 0.5) {
    return textureSample(tex, samp, uv);   // rejected
  }
  return vec4f(0);
}
`; // probe
await compile('non-uniform-sample', nonUniform, true); // probe
const uniformFix = /* wgsl */ ` // probe
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;

@fragment
fn fs(@location(0) uv: vec2f) -> @location(0) vec4f {
  let color = textureSample(tex, samp, uv);   // every invocation samples
  return select(vec4f(0), color, uv.x > 0.5);
}
`; // probe
await compile('uniform-sample', uniformFix); // probe
await compile('non-uniform-barrier', '@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) i: u32) { if (i < 32u) { workgroupBarrier(); } }', true); // probe
await compile('sample-level-in-branch', nonUniform.replace('textureSample(tex, samp, uv)', 'textureSampleLevel(tex, samp, uv, 0)')); // probe
await compile('barrier-moved-out-of-if', '@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) i: u32) { workgroupBarrier(); if (i < 32u) { } }'); // probe
await compile('non-uniform-sample-derivative-uniformity-off', 'diagnostic(off, derivative_uniformity);\n' + nonUniform); // probe
await compile('non-uniform-barrier-derivative-uniformity-off', 'diagnostic(off, derivative_uniformity);\n@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) i: u32) { if (i < 32u) { workgroupBarrier(); } }', true); // probe

// 6. const, override, let, var. // probe
const declarations = /* wgsl */ ` // probe
const pi = 3.14159265;          // fixed when the module is created
override blockSize: u32 = 64;   // fixed when the pipeline is created

@group(0) @binding(0) var<storage, read_write> out: array<f32>;

@compute @workgroup_size(blockSize)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let angle = f32(id.x) * pi / f32(blockSize);   // let: an immutable value
  var sum = 0.0;                                  // var: a mutable variable
  for (var k = 1u; k <= 4u; k++) {
    sum += sin(angle * f32(k));
  }
  out[id.x] = sum;
}
`; // probe
const module = await compile('declarations', declarations); // probe
const pipeline = device.createComputePipeline({
  layout: 'auto',
  compute: { module, constants: { blockSize: 128 } },
});
const declOut = storage(new Float32Array(128)); // probe
const bindGroup = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: declOut } }] }); // probe
const encoder = device.createCommandEncoder(); // probe
const pass = encoder.beginComputePass(); // probe
pass.setPipeline(pipeline); // probe
pass.setBindGroup(0, bindGroup); // probe
pass.dispatchWorkgroups(1); // probe
pass.end(); // probe
device.queue.submit([encoder.finish()]); // probe
const declRead = await readBack(declOut); // probe
const declWant = (i) => [1, 2, 3, 4].reduce((s, k) => s + Math.sin(((i * Math.PI) / 128) * k), 0); // probe
const declOk = Array.from(declRead).every((v, i) => Math.abs(v - declWant(i)) < 1e-4); // probe
console.log(`[declarations] blockSize overridden to 128; all 128 outputs match the CPU: ${declOk}`); // probe
if (!declOk) throw new Error('override results differ'); // probe

// 6b. f16 behind the shader-f16 feature and an enable directive. // probe
const halfSnippet = /* wgsl */ ` // probe
enable f16;

@group(0) @binding(0) var<storage, read_write> values: array<f16>;

@compute @workgroup_size(64)
fn halve(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < arrayLength(&values)) {
    values[id.x] = values[id.x] * 0.5h;
  }
}
`; // probe
console.log(`[f16] adapter has shader-f16: ${hasF16}`); // probe
if (hasF16) await compile('f16', halfSnippet); // probe
const noFeature = await (await navigator.gpu.requestAdapter()).requestDevice(); // probe
noFeature.pushErrorScope('validation'); // probe
const noFeatureInfo = await noFeature.createShaderModule({ code: halfSnippet }).getCompilationInfo(); // probe
const noFeatureError = await noFeature.popErrorScope(); // probe
console.log(`[f16-without-device-feature] ${noFeatureInfo.messages.map((m) => `${m.type} ${m.lineNum}:${m.linePos} ${m.message}`).join(' | ')} | scope: ${noFeatureError?.message.split('\n')[0]}`); // probe
if (!noFeatureError) throw new Error('expected f16 to fail without the feature'); // probe
await compile('f16-without-enable', halfSnippet.replace('enable f16;\n', ''), true); // probe

// 7. The remainder operator truncates; GLSL's mod floors. // probe
const remainder = await compile('remainder', '@group(0) @binding(0) var<storage, read_write> v: array<f32>;\n@compute @workgroup_size(1) fn main() { let x = v[0]; let y = v[1]; v[2] = x % y; v[3] = x - y * floor(x / y); }'); // probe
const remBuffer = storage(new Float32Array([-1, 3, 0, 0])); // probe
await run(remainder, 'main', [remBuffer], 1); // probe
const rem = await readBack(remBuffer); // probe
console.log(`[remainder] -1.0 % 3.0 = ${rem[2]}; -1.0 - 3.0 * floor(-1.0 / 3.0) = ${rem[3]}`); // probe
const selectOrder = await compile('select-order', '@group(0) @binding(0) var<storage, read_write> v: array<f32>;\n@compute @workgroup_size(1) fn main() { v[0] = select(10.0, 20.0, v[1] > 0.0); }'); // probe
const selBuffer = storage(new Float32Array([0, 1])); // probe
await run(selectOrder, 'main', [selBuffer], 1); // probe
console.log(`[select-order] select(10.0, 20.0, true) = ${(await readBack(selBuffer))[0]}`); // probe
console.log('DONE'); // probe
