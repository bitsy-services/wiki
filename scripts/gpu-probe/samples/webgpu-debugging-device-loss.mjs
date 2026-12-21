// A missing adapter falls back; a lost device starts over with a new adapter.
async function start() {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) {
    console.log('No WebGPU adapter: show the fallback instead.');
    return null;
  }
  const device = await adapter.requestDevice();
  device.lost.then((info) => {
    console.warn(`WebGPU device lost (${info.reason}): ${info.message}`);
    if (info.reason !== 'destroyed') start();
  });
  // Create this device's buffers, textures, pipelines and bind groups here,
  // and point the frame loop at it.
  console.log('started'); // probe
  return device;
}

const device = await start();
device.destroy(); // probe
await device.lost; // probe
