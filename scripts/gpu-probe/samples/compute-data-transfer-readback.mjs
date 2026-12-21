// The particle simulation from compute/_index.md without its render pass, plus a
// count of the particles below the line y = -0.5, which the CPU reads back every
// frame through a ring of readback buffers without the frame loop waiting.
const requestAnimationFrame = (callback) => setTimeout(callback, 16); // probe
Math.random = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(1); // probe
const count = 10000;
const adapter = await navigator.gpu.requestAdapter();
const device = await adapter.requestDevice();

const particles = device.createBuffer({
  size: count * 16,
  usage: GPUBufferUsage.STORAGE,
  mappedAtCreation: true,
});
const init = new Float32Array(particles.getMappedRange());
for (let i = 0; i < count; i++) {
  init.set([Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() - 0.5, Math.random() - 0.5], i * 4);
}
const start = init.slice(); // probe
particles.unmap();

// The one number the CPU wants each frame, counted on the GPU.
const stats = device.createBuffer({
  size: 4,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
});

const module = device.createShaderModule({
  code: /* wgsl */ `
    struct Particle { pos: vec2f, vel: vec2f }
    @group(0) @binding(0) var<storage, read_write> particles: array<Particle>;
    @group(0) @binding(1) var<storage, read_write> below: atomic<u32>;

    const dt = 1.0 / 60.0;
    const gravity = vec2f(0.0, -1.0);

    @compute @workgroup_size(64)
    fn step(@builtin(global_invocation_id) id: vec3u) {
      let i = id.x;
      if (i >= arrayLength(&particles)) { return; }
      var p = particles[i];
      p.vel += gravity * dt;
      p.pos += p.vel * dt;
      if (abs(p.pos.x) > 1.0) { p.pos.x = sign(p.pos.x); p.vel.x = -p.vel.x; }
      if (abs(p.pos.y) > 1.0) { p.pos.y = sign(p.pos.y); p.vel.y = -p.vel.y; }
      particles[i] = p;
      if (p.pos.y < -0.5) { atomicAdd(&below, 1u); }
    }`,
});
const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module } });
const bindGroup = device.createBindGroup({
  layout: pipeline.getBindGroupLayout(0),
  entries: [
    { binding: 0, resource: { buffer: particles } },
    { binding: 1, resource: { buffer: stats } },
  ],
});

// What the page does with each count; here it only logs it.
function showCount(below) {
  console.log(`particles below y = -0.5: ${below}`);
}

const frames = 120; // probe
let done; // probe
const finished = new Promise((resolve) => (done = resolve)); // probe
const results = []; // probe
let frameNumber = 0; // probe
let skipped = 0; // probe

// Readback buffers that are free to receive a copy. With three, up to three
// readbacks can be in flight; when all are busy, a frame skips its readback.
const free = [];
for (let i = 0; i < 3; i++) {
  free.push(device.createBuffer({ size: 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }));
}

function frame() {
  if (frameNumber++ === frames) return done(finish()); // probe
  const issued = frameNumber; // probe
  const encoder = device.createCommandEncoder();
  encoder.clearBuffer(stats);
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bindGroup);
  pass.dispatchWorkgroups(Math.ceil(count / 64));
  pass.end();

  const readback = free.pop();
  if (readback) {
    encoder.copyBufferToBuffer(stats, 0, readback, 0, 4);
  }
  if (!readback) skipped++; // probe
  device.queue.submit([encoder.finish()]);

  // Map only after the submit: a buffer being mapped may not be used by a submit.
  if (readback) {
    readback.mapAsync(GPUMapMode.READ).then(() => {
      const below = new Uint32Array(readback.getMappedRange())[0];
      readback.unmap();
      free.push(readback);
      showCount(below);
      results.push([issued, below]); // probe
    });
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
await finished; // probe

async function finish() { // probe
  await device.queue.onSubmittedWorkDone(); // probe
  await new Promise((r) => setTimeout(r, 100)); // probe
  // Run the same steps in JavaScript with 32-bit rounding and count after each step. // probe
  const f = Math.fround, dt = f(1 / 60), gdt = f(-1 * dt), cpu = start.slice(), expected = [0]; // probe
  for (let s = 1; s <= frames; s++) { // probe
    let n = 0; // probe
    for (let i = 0; i < count; i++) { // probe
      const o = i * 4; // probe
      cpu[o + 3] = f(cpu[o + 3] + gdt); // probe
      cpu[o] = f(cpu[o] + f(cpu[o + 2] * dt)); cpu[o + 1] = f(cpu[o + 1] + f(cpu[o + 3] * dt)); // probe
      if (Math.abs(cpu[o]) > 1) { cpu[o] = Math.sign(cpu[o]); cpu[o + 2] = -cpu[o + 2]; } // probe
      if (Math.abs(cpu[o + 1]) > 1) { cpu[o + 1] = Math.sign(cpu[o + 1]); cpu[o + 3] = -cpu[o + 3]; } // probe
      if (cpu[o + 1] < -0.5) n++; // probe
    } // probe
    expected.push(n); // probe
  } // probe
  const wrong = results.filter(([k, got]) => got !== expected[k]); // probe
  const inOrder = results.every(([k], j) => j === 0 || k > results[j - 1][0]); // probe
  console.log(`frames: ${frames}, readbacks: ${results.length}, skipped: ${skipped}, wrong: ${wrong.length}, in order: ${inOrder}`); // probe
  console.log(`readback buffers free at the end: ${free.length}, map states: ${free.map((b) => b.mapState).join(' ')}`); // probe
  if (wrong.length || results.length + skipped !== frames || free.length !== 3) throw new Error('readback check failed'); // probe
} // probe
