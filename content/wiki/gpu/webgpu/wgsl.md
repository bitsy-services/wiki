---
title: "WGSL"
weight: 30
---

WGSL, the WebGPU Shading Language, is the language WebGPU shaders are written in: `device.createShaderModule()` takes its `code` as WGSL source. A module is a list of declarations, written with keywords such as `fn`, `struct`, `const` and `var` and with the type after the name: `count: u32`. Conversions are explicit: an `i32` never combines with an `f32` without a conversion such as `f32(i)`. Attributes mark what JavaScript connects to. `@vertex`, `@fragment` and `@compute` mark entry points, the functions a pipeline calls once per vertex, per pixel drawn or per work item; a pipeline is the object JavaScript builds to run shaders. `@group(0) @binding(1)` declares a resource that JavaScript supplies as the entry with `binding: 1` in [bind group](/wiki/gpu/webgpu#the-objects) 0, a set of resources bound together. Coming from the OpenGL Shading Language (GLSL), most of a port is mechanical; what takes thought is buffer layout, which JavaScript must match byte for byte, and a uniformity analysis that rejects code GLSL compilers accept.

## A complete shader

This [compute shader](/wiki/gpu/webgpu/compute-shader) advances a [particle simulation](/wiki/gpu/compute#a-particle-simulation-that-never-leaves-the-gpu) by one time step. Each particle gets its own invocation: one execution of the entry point, of the many the GPU runs in parallel.

```wgsl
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
```

- Struct members end in commas, not semicolons.
- `var<uniform>` declares a uniform buffer, small read-only data that every invocation sees the same; `var<storage, read_write>` declares a storage buffer, large data the shader can also write. `array<Particle>` has no length and holds as many elements as the bound range of the buffer has room for.
- `@workgroup_size(64)` runs the invocations in [workgroups](/wiki/gpu/execution-model#workgroups-and-subgroups) of 64, groups that can share memory and wait for each other.
- `@builtin(global_invocation_id)` is a built-in input, the invocation's position in the whole dispatch (the call that launches the workgroups). The `if` stops the invocations of the last workgroup that fall past the end of the array.

JavaScript writes `Params` at the offsets in the comments, leaving bytes 4 to 7 unused:

```js
const paramsBuffer = device.createBuffer({
  size: 24,
  usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
});
const params = new ArrayBuffer(24);
new Float32Array(params, 0, 1).set([1 / 60]);   // dt
new Float32Array(params, 8, 2).set([0, -9.8]);  // gravity
new Uint32Array(params, 16, 1).set([count]);    // count
device.queue.writeBuffer(paramsBuffer, 0, params);
```

## Types

The scalars are `bool`, `i32`, `u32` and `f32`, plus `f16` on devices that have it (see [directives](#declarations-and-directives)). Vectors and matrices have short aliases: `vec3<f32>` is `vec3f`, `vec2<i32>` is `vec2i`, `mat4x4<f32>` is `mat4x4f`, and an `h` suffix means `f16`. A matrix names its columns first (`mat3x2f` has three columns of two rows) and is stored column by column. `array<f32, 8>` has a fixed length; an array without one is allowed only in a storage buffer, alone or as a struct's last member.

Arithmetic and comparisons never mix scalar types: `v * k` with a `vec3f` and an `i32` fails with `no matching overload for 'operator * (vec3<f32>, i32)'`. The exception is a literal without a type suffix, such as `2` or `2.0` but not `2u`, and an untyped `const` computed only from such literals: these are abstract. An abstract integer becomes whatever numeric type the expression needs and an abstract float any float type, so `let x: f32 = 1;` compiles, where the GLSL ES 3.00 of WebGL 2 rejects `float x = 1;` with `cannot convert from 'const int' to 'highp float'`:

```wgsl
fn scale(v: vec3f, k: i32) -> vec3f {
  return v * f32(k) * 2;   // f32(k) is required; the literal 2 becomes an f32
}
```

## Address spaces

Every variable lives in an address space, which decides which invocations share it and whether the shader can write it:

```wgsl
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
```

`workgroup` memory is where the invocations of a workgroup exchange data. `uniform` and `storage` variables are buffers bound from JavaScript, shared by every invocation. A uniform binding is limited by default to 65,536 bytes (64 KiB). A storage binding may hold 134,217,728 bytes (128 MiB) by default and is `read`, the default, or `read_write`; a vertex shader may only read one.

## Memory layout

JavaScript and the shader share a buffer's bytes untranslated, so JavaScript must write each value at the offset the shader reads. Each struct member starts at the next multiple of its type's alignment:

- `vec3f` is 12 bytes but aligned to 16. An `f32` after it fills the 4 bytes left over; another `vec3f` starts 16 bytes on, and an array of `vec3f` has a 16-byte stride.
- A struct's size is rounded up to a multiple of its largest member alignment: `Params` above, whose `vec2f` is aligned to 8, is 24 bytes, not 20.

```wgsl
struct Light {
  position: vec3f,   // offset 0, size 12, alignment 16
  intensity: f32,    // offset 12: the 4 bytes left after the vec3f
  color: vec3f,      // offset 16
}                    // size 32: rounded up to a multiple of 16

@group(0) @binding(0) var<storage, read> lights: array<Light>;   // stride 32
```

```js
const data = new Float32Array(lightCount * 8);   // 8 floats (32 bytes) per light
for (let i = 0; i < lightCount; i++) {
  const { position: [x, y, z], intensity, color: [r, g, b] } = lights[i];
  data.set([x, y, z, intensity, r, g, b], i * 8);   // the eighth float is padding
}
```

Uniform buffers can be stricter. WGSL's language features are optional parts of the language, on wherever the implementation supports them, with nothing to request ([below](#declarations-and-directives)). Where an implementation lacks the `uniform_buffer_standard_layout` language feature, arrays and structs in a uniform buffer must start on 16-byte boundaries, array elements must sit a multiple of 16 bytes apart, and a member that follows a struct member must begin at least the struct's size, rounded up to a multiple of 16, after that struct begins. Member attributes `@align(n)` and `@size(n)` meet these rules, with a struct wrapped around each element of an array; the specification notes that these techniques transcribe a GLSL `std140` block mechanically. An `array<f32, 8>`, with its 4-byte stride, is invalid there; values packed into `vec4f`s are valid everywhere:

```wgsl
struct Kernel {
  weights: array<vec4f, 2>,   // eight weights; weight i is weights[i / 4][i % 4]
}
@group(0) @binding(0) var<uniform> kernel: Kernel;
```

An implementation that supports `uniform_buffer_standard_layout` applies the storage rules to uniform buffers and accepts `array<f32, 8>`. Test for it with `navigator.gpu.wgslLanguageFeatures.has('uniform_buffer_standard_layout')`.

Neither set of rules is GLSL's `std140` layout, which puts the elements of `float a[8]` and the columns of a `mat2` 16 bytes apart, where `array<f32, 8>` and `mat2x2f` put them 4 and 8 apart. A literal port that compiles therefore reads the wrong bytes from data laid out for WebGL; keep the JavaScript's offsets with `array<vec4f, 8>` (read `.x`) and `array<vec4f, 2>`, or rewrite them.

## Uniformity

Some operations need all the invocations of a group to reach them together. A barrier such as `workgroupBarrier()` makes a workgroup's invocations wait for each other. Derivatives compare a value between neighbouring pixels: `dpdx()` and `fwidth()` compute them, and `textureSample()`, `textureSampleBias()` and `textureSampleCompare()` use them to choose a mipmap level, one of a texture's successively smaller copies. The uniformity analysis rejects such a call wherever control flow may differ between invocations, as under an `if` on a value from the vertex shader, a built-in index, or a read-write storage buffer:

```wgsl
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;

@fragment
fn fs(@location(0) uv: vec2f) -> @location(0) vec4f {
  if (uv.x > 0.5) {
    return textureSample(tex, samp, uv);   // rejected
  }
  return vec4f(0);
}
```

`getCompilationInfo()` reports:

```text
error: 'textureSample' must only be called from uniform control flow
info: control flow depends on possibly non-uniform value
info: user-defined input 'uv' of 'fs' may be non-uniform
```

WebGL 2 compiles the same shader written in GLSL, whose reference page says derivatives evaluated in non-uniform control flow may be undefined. In WGSL, move the operation out of the branch and choose afterwards:

```wgsl
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;

@fragment
fn fs(@location(0) uv: vec2f) -> @location(0) vec4f {
  let color = textureSample(tex, samp, uv);   // every invocation samples
  return select(vec4f(0), color, uv.x > 0.5);
}
```

Where the branch must stay, `textureSampleLevel()` takes the mipmap level as an argument, needs no derivatives, and is accepted anywhere. A `workgroupBarrier()` inside an `if` on the invocation's index fails the same way, and moving it out of the `if` fixes it.

For derivatives and the sampling functions, the rejection is a diagnostic named `derivative_uniformity`, an error by default. `diagnostic(off, derivative_uniformity);` at the top of the module, or `@diagnostic(off, derivative_uniformity)` at the start of a function or block, accepts the GLSL-style code, and the result where invocations diverge is then indeterminate. Barriers have no such switch.

## Declarations and directives

For performance, the specification recommends preferring `const`, `override`, `let` and `var`, in that order, from the one fixed earliest to the one that can change:

```wgsl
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
```

An `override` is a pipeline-overridable constant, set from JavaScript when the pipeline is created. WGSL has no preprocessor, so `override` and `const` do the work of `#define`:

```js
const pipeline = device.createComputePipeline({
  layout: 'auto',
  compute: { module, constants: { blockSize: 128 } },
});
```

An `enable` directive at the top of a module turns on an optional part of WGSL that the hardware may lack. `enable f16;` compiles only on a device created with the `'shader-f16'` feature; elsewhere it fails with `extension 'f16' is not allowed in the current environment`:

```js
const adapter = await navigator.gpu.requestAdapter();
const hasF16 = adapter.features.has('shader-f16');
const device = await adapter.requestDevice({
  requiredFeatures: hasF16 ? ['shader-f16'] : [],
});
```

```wgsl
enable f16;

@group(0) @binding(0) var<storage, read_write> values: array<f16>;

@compute @workgroup_size(64)
fn halve(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < arrayLength(&values)) {
    values[id.x] = values[id.x] * 0.5h;
  }
}
```

Language features such as `uniform_buffer_standard_layout` need no request: they are on wherever the implementation supports them. `requires uniform_buffer_standard_layout;` documents the dependency, so that where the feature is missing the module fails with an error naming it rather than one about the construct that needs it.

## From GLSL

| GLSL ES 3.00 | WGSL |
| --- | --- |
| `float`, `int`, `uint`, `vec3`, `ivec2`, `mat4` | `f32`, `i32`, `u32`, `vec3f`, `vec2i`, `mat4x4f` |
| `precision mediump float;` | none: `f32` is always 32 bits; `f16` is a separate type |
| `c ? a : b` | `select(b, a, c)`, false value first |
| `mod(x, y)` | `x - y * floor(x / y)`, since `-1.0 % 3.0` is `-1.0` where `mod` gives `2.0`; `mod` is a reserved word |
| `atan(y, x)`, `inversesqrt`, `dFdx` | `atan2(y, x)`, `inverseSqrt`, `dpdx` |
| `#define N 4` | `const N = 4;` or `override` |
| `in` and `out` between stages | entry-point parameters and return values, or members of a struct used as either, marked `@location(n)` |
| `gl_Position` | a vertex output marked `@builtin(position)` |
| `gl_FragCoord` | a fragment input marked `@builtin(position)`; y counts down from the top |
| `gl_VertexID`, `gl_InstanceID` | `@builtin(vertex_index)`, `@builtin(instance_index)` |
| `out vec4 color;` | the fragment entry point's return value, `-> @location(0) vec4f` |
| `sampler2D tex;`, `texture(tex, uv)` | a `texture_2d<f32>` and a `sampler`, `textureSample(tex, samp, uv)` |
| `texelFetch(tex, p, 0)` | `textureLoad(tex, p, 0)` |
| `layout(std140) uniform` block | a `struct` in a `var<uniform>`, laid out by WGSL's rules rather than `std140` |
| `switch` with fall-through | `case 1, 2: { }`; cases never fall through |

## Related

- [WebGPU](/wiki/gpu/webgpu): the objects a shader is bound to, and the [status](/wiki/gpu/webgpu#status) of implementations.
- [Drawing a triangle with WebGPU](/wiki/gpu/webgpu/first-triangle): vertex and fragment shaders in a complete program.
- [Running a compute shader](/wiki/gpu/webgpu/compute-shader): dispatching a compute shader and reading its result back.
- [How a GPU runs code](/wiki/gpu/execution-model): invocations, workgroups and subgroups on the hardware.
- [Porting WebGL to WebGPU](/wiki/gpu/webgpu/from-webgl): what changes outside the shaders.
- [Debugging and profiling WebGPU](/wiki/gpu/webgpu/debugging): reading compilation messages and validation errors.

## Sources

- W3C, [WebGPU Shading Language](https://www.w3.org/TR/WGSL/), Candidate Recommendation Draft of 28 November 2026, read 2026-12-20; checked against the [Editor's Draft](https://gpuweb.github.io/gpuweb/wgsl/) of 18 December 2026, which is the same in the sections cited here
- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), Candidate Recommendation Draft of 16 November 2026, read 2026-12-20: `GPUShaderModuleDescriptor`, the default limits, `GPUProgrammableStage.constants`
- Khronos, OpenGL ES 3 reference pages: [`dFdx`](https://registry.khronos.org/OpenGL-Refpages/es3.0/html/dFdx.xhtml), [`mod`](https://registry.khronos.org/OpenGL-Refpages/es3.0/html/mod.xhtml), [`gl_FragCoord`](https://registry.khronos.org/OpenGL-Refpages/es3.0/html/gl_FragCoord.xhtml), read 2026-12-20
- WebGPU Fundamentals, [WebGPU from WebGL](https://webgpufundamentals.org/webgpu/lessons/webgpu-from-webgl.html), read 2026-12-20: the built-ins that replace `gl_*` variables
- This wiki's test runs, 20 December 2026: every WGSL block on this page was compiled (the address-space fragment with a `Params` struct and entry points added; the rejected shader fails as shown), the particle, layout and override examples computed, and the `derivative_uniformity` filter tested, under Dawn in Node (`scripts/gpu-probe/samples/webgpu-wgsl.mjs`); the GLSL ES 3.00 comparisons, the `std140` offsets and the uniformity error in headless Chrome (`scripts/gpu-probe/samples/webgpu-wgsl-glsl.html`)
