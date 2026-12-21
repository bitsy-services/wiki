---
title: "GPU security in the browser"
weight: 80
---

A web page never reaches the GPU driver. Its WebGL and WebGPU calls go to a GPU process, sandboxed in most configurations, which checks every command, recompiles every shader so that its memory accesses stay inside the page's own buffers, and hands out only zeroed memory. A page can still borrow the GPU's arithmetic, hold it until a watchdog resets it, read details that identify it, and time its own work to sense other programs on it. Getting past the defences takes a bug in the browser, a driver or the hardware.

## The GPU process

In Chrome, the page's renderer process serializes each WebGPU call into the GPU command buffer, memory shared with the GPU process, where Dawn, Chrome's WebGPU implementation, checks it and calls Vulkan, Metal or Direct3D 12; WebGL commands take the same route to ANGLE, which translates them to Direct3D 11, Metal, Vulkan or OpenGL. The command buffer is meant to hold even against a compromised renderer. Chromium sandboxes that process except on Android and under X11 on Linux. Firefox and Safari also run WebGPU in a GPU process, which Mozilla calls "the GPU sandbox process". One GPU process typically serves many sites, so the checks below, not the operating system, keep tabs apart.

## Every call is validated

Native GPU APIs leave the result of an invalid call undefined, which "can be exploited by an attacker to access memory they don't own, or force the driver to execute arbitrary code", says the WebGPU specification. WebGPU defines every input's outcome instead: an invalid call reports an error and does nothing. Browsers are also expected to disable WebGPU on drivers with bugs they cannot work around.

## Shaders stay inside their buffers

A GPU-computed index cannot be checked beforehand, so the WebGPU Shading Language (WGSL) makes an out-of-bounds access a "dynamic error" confined to the shader's inputs, outputs and variables and "any part of a resource bound to a variable in the WGSL module". Within that, the result is open: a load may return any value from the bound buffer or zero, a store may land anywhere in it or vanish, or the invocation making it, one run of the shader, may stop. Browsers enforce this through the driver's robust buffer access mode or with bounds checks added in translation. WebGL sets a similar rule for arrays in the OpenGL Shading Language (GLSL), but confines a stray access only to the program's own data.

```wgsl
@group(0) @binding(0) var<storage, read> data: array<u32>;        // 4 elements
@group(0) @binding(1) var<storage, read_write> out: array<u32>;   // 4 elements
@group(0) @binding(2) var<uniform> index: u32;                    // 1000

@compute @workgroup_size(1)
fn main() {
  out[0] = data[index];   // read past the end of data
  out[index] = 99u;       // write past the end of out
}
```

In this section's test harness, Dawn on Mesa's software Vulkan driver read 0 and dropped the write; Chrome on SwiftShader read and wrote the last element. Both are allowed.

The guarantee has a gap: in a shader with a data race, where invocations touch the same memory without synchronizing, a compiler lower in the stack may legally drop a bounds check. Levine and colleagues (2025) found it apparently unexploitable on current systems but called it a "ticking time bomb"; they also found a missing bounds check in a pre-release Firefox, since fixed.

## New memory starts at zero

GPU memory can hold another program's leftovers, which Chrome's command buffer design says "could contain passwords, images or other data". WebGPU treats every buffer, texture and shader variable, shared ones included, as starting at zero, clearing it unless the browser sees the page fill it first; WebGL zeroes buffers and textures created without data, filling depth ones with 1.0.

## Coarse timers

WebGPU's optional `timestamp-query` feature must coarsen GPU times as `performance.now()` does, to 100 microseconds or coarser. Chrome announced 100, but Dawn rounds each time down to a multiple of 65,536 nanoseconds, about 66 microseconds, unless a developer flag lifts it. The 5 microseconds that `performance.now()` gives a [cross-origin isolated](/wiki/cs/cache-side-channels#the-clock) page, one that embeds other sites' content only with their consent, never apply, because GPU work runs in a process shared with other origins. The specification also concedes that "writable storage buffers and other cross-invocation communication may be usable to construct high-precision timers": one invocation counts in a loop while another reads the count, as two of the attacks below do.

## Long-running work

Long draw calls "can cause loss of interactivity for the entire window system", the WebGL specification warns, so watchdogs end them. Windows resets a GPU that cannot finish or be preempted within two seconds, its timeout detection and recovery (TDR) period, losing the browser's contexts and devices on it. Chromium's code then blocks WebGL and WebGPU for a host blamed for two losses within two minutes. Split long work into short dispatches, and [handle device loss](/wiki/gpu/webgpu/debugging).

## Cross-origin images

A 2D canvas draws an image from a site that has not granted access, but will not give the pixels back. WebGL and WebGPU refuse the upload itself, "because shaders can be used to indirectly deduce the contents of textures which have been uploaded to the GPU", in both specifications' words: an image, video or canvas that is not origin-clean makes it throw a `SecurityError`, as both APIs did in the harness. To use another site's images, set `crossOrigin = 'anonymous'` on the element, which requests them with cross-origin resource sharing (CORS), and have that site's server send `Access-Control-Allow-Origin`.

## Fingerprinting

Fingerprinting identifies a browser across sites by what it reveals, and a page can ask which GPU it runs on:

```js
const adapter = await navigator.gpu.requestAdapter();
const { vendor, architecture, device, description } = adapter.info;
console.log(vendor, architecture, device, description);

const gl = document.createElement('canvas').getContext('webgl2');
const debug = gl.getExtension('WEBGL_debug_renderer_info');
if (debug) console.log(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
```

The browser may leave any of WebGPU's four strings empty or approximate them; in the harness, Chrome's software adapter gave `google` and `swiftshader` and nothing more. WebGL's extension is specified to return the driver's own description of the GPU, which Firefox replaces with one of a few representative models. The WebGPU specification caps what a browser reveals at 32 distinguishable configurations. Timing identifies too: DrawnApart (NDSS 2022) timed WebGL draws aimed at each of a GPU's execution units, its parallel cores, to tell apart machines with identical hardware and software, and added to a fingerprinting algorithm it extended median tracking time by up to 67% across more than 2,500 devices. A compute-shader version, for WebGL 2.0 Compute, an experimental API Chrome disabled in 2020, told ten identical lab machines apart with 98% accuracy in 150 milliseconds.

## Side channels in the browser

Programs on one GPU share its caches and memory bandwidth, so a page timing its own work can sense theirs: the [cache side channel](/wiki/cs/cache-side-channels), moved to the GPU. Three come from inside a browser:

- **GPU.zip** (IEEE Symposium on Security and Privacy, 2024) uses no GPU API. GPUs compress graphical data in hardware, unasked, so drawing time depends on content. A page stacked SVG filters over a cross-origin frame in Chrome and read the frame's pixels from rendering times, at 0.2 to 6.2 pixels a second and over 90% accuracy on all but one test machine; a logged-in Wikipedia username took 30 to 215 minutes. Firefox and Safari were not vulnerable.
- **Giner and colleagues** (AsiaCCS 2024) ran [Prime+Probe](/wiki/cs/cache-side-channels#primeprobe), timing reloads of their own data to see what another program evicted, on the shared L2 cache of discrete Nvidia and AMD GPUs from WebGPU in Chrome, timed by a counting invocation. They timed keystrokes in a text box, on an otherwise still screen, with F1 scores, which weigh misses against false alarms, of 82–98% on Nvidia (AMD mostly failed); took 6 minutes to recover the key of a native CUDA service running table-based Advanced Encryption Standard (AES) code; and passed up to 10.9 kB/s from native code to a page through the cache.
- **WebGPU-SPY** (AsiaCCS 2024) watched the cache of Intel integrated GPUs from a compute shader and told which of 100 popular websites another tab was rendering, with up to 90% precision.

WebGPU leaves Rowhammer, flipping memory bits by hammering neighbouring rows, to the platform; in 2018 Frigo and colleagues ran it from WebGL on a phone's integrated GPU and took over the browser with it in under two minutes.

## What to do

- **Update the browser and the GPU driver.** In July 2025 Chrome fixed CVE-2025-6558, "incorrect validation of untrusted input in ANGLE and GPU", for which Google knew an exploit existed in the wild.
- **Refuse cross-origin framing** of pages that show private data, with `Content-Security-Policy: frame-ancestors 'none'`; GPU.zip could read only pages it could frame.
- **Keep secrets out of shaders whose memory accesses depend on them**, like the table-based AES above.

## Related

- [Cache side channels](/wiki/cs/cache-side-channels): the CPU attacks these GPU ones adapt, and browsers' timers.
- [Debugging and profiling WebGPU](/wiki/gpu/webgpu/debugging): errors, device loss and timestamp queries.
- [WebGPU](/wiki/gpu/webgpu): the API, and where it runs.
- [Machine learning in the browser](/wiki/gpu/compute/machine-learning): GPU work that handles user data.

## Sources

- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), Candidate Recommendation Draft of 16 November 2026: §2 malicious use considerations, §3.6.2.4 `GPUAdapterInfo`, §3.9 origin restrictions, §20.4 timestamp query; checked against the [Editor's Draft](https://gpuweb.github.io/gpuweb/) of 18 December 2026
- W3C, [WebGPU Shading Language](https://www.w3.org/TR/WGSL/), Candidate Recommendation Draft of 28 November 2026: §2 errors and §6.5.7 out-of-bounds access
- W3C, [High Resolution Time](https://w3c.github.io/hr-time/), Editor's Draft: the coarsen time algorithm
- Khronos, [WebGL Specification](https://registry.khronos.org/webgl/specs/latest/1.0/), Editor's Draft of 30 June 2026: §4 security; [`WEBGL_debug_renderer_info`](https://registry.khronos.org/webgl/extensions/WEBGL_debug_renderer_info/), read 2026-12-20
- ANGLE project, [README](https://chromium.googlesource.com/angle/angle/+/HEAD/README.md), read 2026-12-20
- The Chromium Projects, [GPU Command Buffer](https://www.chromium.org/developers/design-documents/gpu-command-buffer/) and [Unsandboxed Processes by Platform](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/security/process-sandboxes-by-platform.md) (last updated for Chrome 128); Chrome Offensive Security, [WebGPU Technical Report](https://chromium.googlesource.com/chromium/src/+/main/docs/security/research/graphics/webgpu_technical_report.md) (2023); read 2026-12-20
- Chromium source, read from the code, not run: [`webgpu_decoder_impl.cc`](https://chromium.googlesource.com/chromium/src/+/main/gpu/command_buffer/service/webgpu_decoder_impl.cc) (timestamp quantization), [`gpu_data_manager_impl_private.cc`](https://chromium.googlesource.com/chromium/src/+/main/content/browser/gpu/gpu_data_manager_impl_private.cc) (blocking hosts after GPU resets) and Blink's WebGPU [`gpu.cc`](https://chromium.googlesource.com/chromium/src/+/main/third_party/blink/renderer/modules/webgpu/gpu.cc) (the same block applied to WebGPU), read 2026-12-20
- Dawn source, read from the code: [`src/dawn/common/Constants.h`](https://dawn.googlesource.com/dawn/+/refs/heads/main/src/dawn/common/Constants.h) and [`src/dawn/native/QueryHelper.cpp`](https://dawn.googlesource.com/dawn/+/refs/heads/main/src/dawn/native/QueryHelper.cpp) (the timestamp quantization mask), read 2026-12-20
- Firefox source, read from the code: [`dom/canvas/SanitizeRenderer.cpp`](https://github.com/mozilla-firefox/firefox/blob/main/dom/canvas/SanitizeRenderer.cpp), [`dom/canvas/ClientWebGLContext.cpp`](https://github.com/mozilla-firefox/firefox/blob/main/dom/canvas/ClientWebGLContext.cpp) and the `webgl.sanitize-unmasked-renderer` default in [`modules/libpref/init/StaticPrefList.yaml`](https://github.com/mozilla-firefox/firefox/blob/main/modules/libpref/init/StaticPrefList.yaml), read 2026-12-20
- F. Beaufort, [What's New in WebGPU (Chrome 120)](https://developer.chrome.com/blog/new-in-webgpu-120), Chrome for Developers: timestamp query quantization
- J. Blandy, [Shipping WebGPU on Windows in Firefox 141](https://mozillagfx.wordpress.com/2025/07/15/shipping-webgpu-on-windows-in-firefox-141/), Mozilla Graphics blog, 15 July 2025; Mozilla wiki, [WebGPU architecture in Firefox](https://wiki.mozilla.org/Platform/GFX/WebGPU), read 2026-12-20
- WebKit source, [`Source/WebKit/GPUProcess/graphics/WebGPU/RemoteGPU.h`](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/GPUProcess/graphics/WebGPU/RemoteGPU.h) and the GPU process's [sandbox profile](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/GPUProcess/mac/com.apple.WebKit.GPUProcess.sb.in), read from the code
- Microsoft, [Windows Display Driver Model support for timeout detection and recovery](https://learn.microsoft.com/en-us/windows-hardware/drivers/display/timeout-detection-and-recovery), read 2026-12-20
- MDN, [Allowing cross-origin use of images and canvas](https://developer.mozilla.org/en-US/docs/Web/HTML/How_to/CORS_enabled_image) and [`frame-ancestors`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors), read 2026-12-20
- R. Levine, A. Lee, N. Abbas, K. Little & T. Sorensen, [SafeRace: Assessing and Addressing WebGPU Memory Safety in the Presence of Data Races](https://doi.org/10.1145/3763075), *Proceedings of the ACM on Programming Languages* 9 (OOPSLA2), 2025
- T. Laor et al., [DRAWNAPART: A Device Identification Technique based on Remote GPU Fingerprinting](https://doi.org/10.14722/ndss.2022.24093), NDSS 2022; read as [arXiv:2201.09956](https://arxiv.org/abs/2201.09956)
- Y. Wang et al., [GPU.zip: On the Side-Channel Implications of Hardware-Based Graphical Data Compression](https://www.hertzbleed.com/gpu.zip/), 45th IEEE Symposium on Security and Privacy (2024), and the authors' questions and answers
- L. Giner et al., [Generic and Automated Drive-by GPU Cache Attacks from the Browser](https://gruss.cc/files/WebGPUAttacks.pdf), AsiaCCS 2024
- E. Ferguson, A. Wilson & H. Naghibijouybari, [WebGPU-SPY: Finding Fingerprints in the Sandbox through GPU Cache Attacks](https://arxiv.org/abs/2401.04349), AsiaCCS 2024
- P. Frigo, C. Giuffrida, H. Bos & K. Razavi, [Grand Pwning Unit: Accelerating Microarchitectural Attacks with the GPU](https://download.vusec.net/papers/glitch_sp18.pdf), IEEE Symposium on Security and Privacy (2018)
- Google, [Stable Channel Update for Desktop](https://chromereleases.googleblog.com/2025/07/stable-channel-update-for-desktop_15.html), Chrome Releases, 15 July 2025
- This wiki's runs of the samples `security-out-of-bounds.mjs`, `security-cross-origin.html` and `security-identifiers.html` under Dawn and in headless Chrome on 20 December 2026, with the harness in the repository's `scripts/gpu-probe/`
