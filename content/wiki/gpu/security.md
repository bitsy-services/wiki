---
title: "GPU security in the browser"
weight: 80
---

A web page never reaches the GPU driver. Its WebGL and WebGPU calls go to a GPU process, sandboxed in most configurations, which checks every command, recompiles every shader so that its memory accesses stay inside the page's own buffers, and hands out only zeroed memory. A page can still borrow the GPU's arithmetic, hold it until a watchdog resets it, read details that identify it, and time its own work to sense other programs on it. Getting past the defences takes a bug in the browser, a driver or the hardware.

## The GPU process

In Chrome, the page's renderer process, the sandboxed process that runs its JavaScript, serializes each WebGPU call into the GPU command buffer, memory shared with the GPU process, where Dawn, Chrome's WebGPU implementation, checks it and calls Vulkan, Metal or Direct3D 12; WebGL commands take the same route to ANGLE, which translates them to Direct3D 11, Metal, Vulkan or OpenGL. The command buffer is meant to hold even against a compromised renderer. Chromium sandboxes the GPU process except on Android and under X11 on Linux. Firefox and Safari also run WebGPU in a GPU process, which Mozilla calls "the GPU sandbox process". One GPU process typically serves many sites, so the checks below, not the operating system, keep tabs apart.

## Every call is validated

Native GPU APIs leave the result of an invalid call undefined, which "can be exploited by an attacker to access memory they don't own, or force the driver to execute arbitrary code", says the WebGPU specification. WebGPU defines every input's outcome instead: an invalid call reports an error and does nothing. Browsers are also expected to disable WebGPU on drivers with bugs they cannot work around.

## Shaders stay inside their buffers

A GPU-computed index cannot be checked beforehand, so the WebGPU Shading Language (WGSL) makes an out-of-bounds access a "dynamic error" confined to the shader's inputs, outputs and variables and "any part of a resource bound to a variable in the WGSL module". Within that, the result is open: a load may return any value from the bound buffer or zero, a store may land anywhere in it or vanish, or the invocation making it, one run of the shader, may stop. Browsers enforce this through robust buffer access, a driver mode that keeps out-of-range accesses inside the buffer, or with bounds checks added in translation. WebGL sets a looser rule for arrays in the OpenGL Shading Language (GLSL): a stray read or write must stay inside the storage the program can reach, but may touch any of it, not only the array it indexed.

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

On the two software GPUs of this section's test harness, the shader read 0 and dropped the write on one, and read and wrote the last element on the other. Both are allowed.

The guarantee has a gap: in a shader with a data race, where invocations touch the same memory without synchronizing, the driver's shader compiler may legally drop a bounds check. Levine and colleagues (2025) found it apparently unexploitable on current systems but called it a "ticking time bomb"; they also found a missing bounds check in a pre-release Firefox, since fixed.

## New memory starts at zero

GPU memory can hold another program's leftovers, which Chrome's command buffer design says "could contain passwords, images or other data". WebGPU treats every buffer, texture and shader variable, shared ones included, as starting at zero, clearing it unless the browser sees the page fill it first; WebGL zeroes buffers and textures created without data, filling depth ones with 1.0.

## Coarse timers

WebGPU's optional [`timestamp-query`](/wiki/gpu/webgpu/debugging#timestamp-queries) feature has the GPU write a timestamp at the start and end of a pass, a batch of GPU commands, and browsers must coarsen those timestamps as they coarsen `performance.now()`: to 100 microseconds or coarser. Chrome announced 100, but Dawn rounds each time down to a multiple of 65,536 nanoseconds, about 66 microseconds, finer than that floor, unless a developer flag turns the rounding off. The 5 microseconds that `performance.now()` gives a [cross-origin isolated](/wiki/cs/cache-side-channels#the-clock) page, one that embeds other sites' content only with their consent, never apply, because GPU work runs in a process shared with other origins. The specification also concedes that "writable storage buffers and other cross-invocation communication may be usable to construct high-precision timers": one or more invocations count in a loop while another reads the count, as the attacks by Giner and colleagues and WebGPU-SPY below do.

## Long-running work

Long draw calls "can cause loss of interactivity for the entire window system", the WebGL specification warns, so watchdogs end them. Windows resets a GPU that cannot finish or be preempted within two seconds, its timeout detection and recovery (TDR) period, losing the browser's contexts and devices on it. Chromium's code then blocks WebGL and WebGPU on a host blamed for two losses, and on every host after three, counting each loss for two minutes. Split long work into short dispatches, that is shader launches, and [handle device loss](/wiki/gpu/webgpu/debugging#device-loss).

## Cross-origin images

A 2D canvas draws an image from a site that has not granted access, but will not give the pixels back. WebGL and WebGPU refuse the upload itself, "because shaders can be used to indirectly deduce the contents of textures which have been uploaded to the GPU", in both specifications' words. An image, video or canvas that is not origin-clean, because it came from another site that has not granted access or is a canvas that has drawn such an image, makes the upload throw a `SecurityError`. To use another site's images, set `crossOrigin = 'anonymous'` on the element, which requests them with cross-origin resource sharing (CORS), and have that site's server send `Access-Control-Allow-Origin`.

## Fingerprinting

Fingerprinting identifies a browser across sites by what it reveals, and a page can ask which GPU it runs on:

```js
const adapter = await navigator.gpu?.requestAdapter();
if (adapter) {
  const { vendor, architecture, device, description } = adapter.info;
  console.log(vendor, architecture, device, description);
}

const gl = document.createElement('canvas').getContext('webgl2');
const debug = gl?.getExtension('WEBGL_debug_renderer_info');
if (debug) console.log(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
```

The browser may leave any of WebGPU's four strings empty or approximate them; in the harness, Chrome's software adapter gave `google` and `swiftshader` and nothing more. WebGL's extension is specified to return the driver's own description of the GPU, which Firefox replaces with one of a few representative models. The WebGPU specification caps what a browser reveals at 32 distinguishable configurations. Timing identifies too: DrawnApart (NDSS 2022) timed WebGL draws aimed at each of a GPU's execution units, its parallel cores, to tell apart machines with identical hardware and software. In the lab it identified which of 4 to 23 identical computers or phones it ran on 37% to 96% of the time, depending on the hardware, against 4% to 25% by guessing. Added to an existing fingerprinting algorithm, it raised the median tracking time, how long a tracker kept linking a browser's changing fingerprints to one device, by 48% to 67% for browsers fingerprinted every two to seven days: from 17.5 to 28 days at once a week. A Chrome extension collected those fingerprints from more than 2,500 volunteers' devices. A compute-shader prototype told ten identical lab machines apart with 98% accuracy in 150 milliseconds, but it needed WebGL 2.0 Compute, an experimental API that the authors switched on in Chrome with a command-line parameter and that Chrome disabled in 2020; they expected that a similar method could be found for WebGPU.

## Side channels in the browser

Programs on one GPU share its caches and memory bandwidth, so a page timing its own work can sense theirs: the [cache side channel](/wiki/cs/cache-side-channels), moved to the GPU. Three come from inside a browser:

- **GPU.zip** (IEEE Symposium on Security and Privacy, 2024) uses no GPU API: Chrome renders SVG filters on the GPU, and GPUs compress graphical data in hardware, unasked, so drawing time depends on content. A page stacked SVG filters over a cross-origin frame in Chrome and read the frame's pixels from rendering times, at 0.2 to 6.2 pixels a second and over 90% accuracy on all but one test machine; a logged-in Wikipedia username took 30 to 215 minutes. Firefox and Safari were not vulnerable.
- **Giner and colleagues** (AsiaCCS 2024) ran [Prime+Probe](/wiki/cs/cache-side-channels#primeprobe) from WebGPU in Chrome on the L2 cache that every program on a discrete Nvidia or AMD GPU shares: fill it with their own data, then time reloading it, with a counting invocation as the clock, to see what another program evicted. The whole system usually draws through that one GPU, so a text box in any page or application is redrawn on it for each character typed, evicting part of the cache. With typing simulated by JavaScript in a small text box on an otherwise still screen, they timed keystrokes with F1 scores, which weigh misses against false alarms, of 82–98% on eight Nvidia GPUs; on two AMD GPUs the attack mostly failed. They also recovered the key of a native CUDA service running table-based Advanced Encryption Standard (AES) code, whose table lookups fall at addresses that depend on the key, in 6 minutes on average on two Nvidia GPUs; the attack needed the service's ciphertexts and the ability to have it encrypt chosen data under chosen keys. A [covert channel](/wiki/cs/cache-side-channels#side-channel-or-covert-channel), in which a native program signalled to a page through the cache on purpose, carried up to 10.9 kB/s.
- **WebGPU-SPY** (AsiaCCS 2024) watched the cache of Intel integrated GPUs from a compute shader in Chrome and told which of 100 popular websites another tab was rendering, with 87% to 91% precision across three generations of Intel GPU, in a full-screen browser window.

## Rowhammer

Rowhammer corrupts memory instead of reading it: accessing rows of a memory chip over and over can flip bits in the rows beside them. In 2018 Frigo and colleagues did it from WebGL on three phones with Snapdragon 800 and 801 chips, the Nexus 5, HTC One M8 and LG G2, and on the Nexus 5 used the flipped bits to take over Firefox in 15 of 17 attempts, in under two minutes on average. Chrome and Firefox responded by removing `EXT_disjoint_timer_query`, the WebGL extension whose timer the attack used to find memory it could hammer. Desktop Chrome later restored the timer, judging Site Isolation enough protection, so WebGL's GPU timer is not coarsened as WebGPU's timestamps are: the DrawnApart authors found it "offers microsecond resolution with no jitter even on the most modern versions of Chrome". The authors of the Rowhammer attack knew of no mitigation that blocks the bit flips themselves, and WebGPU's specification leaves Rowhammer to defences in the platform, such as refreshing memory more often.

## What to do

- **Update the browser and the GPU driver.** In July 2025 Chrome fixed CVE-2025-6558, "incorrect validation of untrusted input in ANGLE and GPU", for which Google knew an exploit existed in the wild.
- **Refuse cross-origin framing** of pages that show private data, with `Content-Security-Policy: frame-ancestors 'none'`; GPU.zip could read only pages it could frame.
- **Do not index memory with a secret in a shader.** A lookup whose address depends on a key, as in the table-based AES above, shows in the cache that other programs on the GPU share.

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
- P. Frigo, C. Giuffrida, H. Bos & K. Razavi, [Grand Pwning Unit: Accelerating Microarchitectural Attacks with the GPU](https://download.vusec.net/papers/glitch_sp18.pdf), IEEE Symposium on Security and Privacy (2018), and VUSec's [GLitch](https://www.vusec.net/projects/glitch/) project page (the browsers' response), read 2026-12-20
- MDN browser compatibility data, [`api/EXT_disjoint_timer_query.json`](https://github.com/mdn/browser-compat-data/blob/main/api/EXT_disjoint_timer_query.json) (the extension's removal from Chrome and Firefox after GLitch), read 2026-12-20
- Google, [Stable Channel Update for Desktop](https://chromereleases.googleblog.com/2025/07/stable-channel-update-for-desktop_15.html), Chrome Releases, 15 July 2025
- This wiki's runs of the samples `security-out-of-bounds.mjs`, `security-cross-origin.html` and `security-identifiers.html` under Dawn and in headless Chrome on 20 December 2026, with the harness in the repository's `scripts/gpu-probe/`
