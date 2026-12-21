// Print each compiler message for a broken WGSL shader, with the line it means.
const adapter = await navigator.gpu.requestAdapter();
const device = await adapter.requestDevice();

const code = /* wgsl */ `
@group(0) @binding(0) var<storage, read_write> positions: array<vec2f>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  positions[id.x] = positions[id.x] + vec3f(0.0, -0.1, 0.0);
}`;

device.pushErrorScope('validation');
const module = device.createShaderModule({ label: 'simulate', code });
const error = await device.popErrorScope();
if (error) {
  const lines = code.split('\n');
  for (const m of (await module.getCompilationInfo()).messages) {
    console.log(`${m.type} at ${m.lineNum}:${m.linePos}: ${m.message}`);
    if (m.lineNum > 0) { // 0 means the message has no position in the code
      console.log(lines[m.lineNum - 1]);
      console.log(' '.repeat(m.linePos - 1) + '^'.repeat(Math.max(m.length, 1)));
    }
  }
}
