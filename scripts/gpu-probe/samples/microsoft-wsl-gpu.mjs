// Evidence for content/wiki/microsoft/wsl/gpu.md: which adapter Dawn in    // probe
// Node finds on this machine, at each feature level. Pass a Dawn backend to // probe
// dawn.mjs (backend=vulkan, backend=opengles, backend=opengl) to try one.   // probe
for (const featureLevel of ['core', 'compatibility']) {                     // probe
  const a = await navigator.gpu.requestAdapter({ featureLevel });           // probe
  console.log(featureLevel + ':', a ? JSON.stringify({ vendor: a.info.vendor, architecture: a.info.architecture, device: a.info.device, description: a.info.description, isFallbackAdapter: a.info.isFallbackAdapter }) : null); // probe
}                                                                           // probe
