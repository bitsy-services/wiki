// Run the compute shader guide's module, written for the browser, unchanged in Node.
import { create, globals } from 'webgpu';

Object.assign(globalThis, globals); // GPUBufferUsage, GPUMapMode and the rest
const gpu = create([]);
Object.defineProperty(globalThis.navigator, 'gpu', { value: gpu, configurable: true });

// import() runs the module now; a static import would run it before navigator.gpu is set.
await import('./webgpu-compute-shader.mjs');

delete globalThis.navigator.gpu;
