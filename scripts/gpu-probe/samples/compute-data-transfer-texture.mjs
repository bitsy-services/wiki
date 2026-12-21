// Read a texture back whose rows are not a multiple of 256 bytes: copy it into a
// buffer with padded rows, then strip the padding on the CPU.
const adapter = await navigator.gpu.requestAdapter();
const device = await adapter.requestDevice();

const width = 100;
const height = 3;
const texture = device.createTexture({
  size: [width, height],
  format: 'rgba8unorm',
  usage: GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
});
const pixels = new Uint8Array(width * height * 4).map((_, i) => i % 251);
// writeTexture takes rows of any length: here 400 bytes.
device.queue.writeTexture({ texture }, pixels, { bytesPerRow: width * 4 }, [width, height]);

// A copy between a texture and a buffer starts each row at a multiple of 256 bytes.
const bytesPerRow = Math.ceil((width * 4) / 256) * 256;
const readback = device.createBuffer({
  size: bytesPerRow * height,
  usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
});
const encoder = device.createCommandEncoder();
encoder.copyTextureToBuffer({ texture }, { buffer: readback, bytesPerRow }, [width, height]);
device.queue.submit([encoder.finish()]);

// A one-off readback, outside any frame loop, can simply wait for the map.
await readback.mapAsync(GPUMapMode.READ);
const padded = new Uint8Array(readback.getMappedRange());
const result = new Uint8Array(width * height * 4);
for (let y = 0; y < height; y++) {
  result.set(padded.subarray(y * bytesPerRow, y * bytesPerRow + width * 4), y * width * 4);
}
readback.unmap();
console.log(`bytesPerRow: ${bytesPerRow}; rows match the upload: ${result.every((v, i) => v === pixels[i])}`); // probe
if (!result.every((v, i) => v === pixels[i])) throw new Error('texture readback mismatch'); // probe
