// Report what an adapter offers under Dawn in Node: its info, optional
// features, limits, and the WGSL language features the implementation supports.
const adapter = await navigator.gpu.requestAdapter();
const i = adapter.info;
console.log('info:', JSON.stringify({ vendor: i.vendor, architecture: i.architecture, device: i.device, description: i.description, subgroupMinSize: i.subgroupMinSize, subgroupMaxSize: i.subgroupMaxSize, isFallbackAdapter: i.isFallbackAdapter }));
console.log('features:', [...adapter.features].sort().join(' '));
console.log('wgslLanguageFeatures:', [...navigator.gpu.wgslLanguageFeatures].sort().join(' '));
const limits = {};
for (const key in adapter.limits) limits[key] = adapter.limits[key];
console.log('adapter limits:', JSON.stringify(limits, null, 1));
const device = await adapter.requestDevice();
const dlimits = {};
for (const key in device.limits) dlimits[key] = device.limits[key];
console.log('default device limits:', JSON.stringify(dlimits, null, 1));
