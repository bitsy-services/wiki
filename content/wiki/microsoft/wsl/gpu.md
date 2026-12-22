---
title: "The GPU in WSL"
weight: 20
---

WSL shares the computer's GPU with Linux as a Direct3D 12 device. CUDA, DirectML and OpenGL run on it, but WebGPU does not: Linux browsers and Dawn, Google's WebGPU library, run WebGPU on Vulkan, and Ubuntu's graphics packages have no Vulkan driver for that device. In WSL with Ubuntu 26.04, Chrome offers no WebGPU adapter and Dawn finds only a software renderer. Develop WebGPU in WSL and run it in a browser on Windows, which reaches a dev server in WSL at `http://localhost`.

## How WSL shares the GPU

Windows keeps the GPU and its driver. Inside WSL, the device `/dev/dxg` passes work from Linux to the Windows driver, and WSL mounts the libraries that use it, `libd3d12.so` for Direct3D 12 and `libdxcore.so`, at `/usr/lib/wsl/lib`, beside a read-only view of the Windows driver store at `/usr/lib/wsl/drivers`. No GPU driver is installed in Linux: Microsoft's instructions for both graphics and machine learning start with the GPU maker's Windows driver.

Four kinds of program can use the device:

- **Direct3D 12**, through `libd3d12.so`, which the other three build on.
- **CUDA and DirectML**, for machine learning: CUDA on Nvidia GPUs, and DirectML, Microsoft's machine-learning library, on AMD, Intel and Nvidia GPUs.
- **OpenGL**, through Mesa's `d3d12` driver, which translates OpenGL into Direct3D 12 and provides "full desktop OpenGL 3.3". Mesa is the open-source project behind Linux's OpenGL and Vulkan drivers. WSLg, WSL's support for graphical Linux apps, uses this driver for what Microsoft calls "hardware accelerated OpenGL rendering".
- **Vulkan**, but only with Dozen, Mesa's driver that translates Vulkan into Direct3D 12, which Mesa's build options list as `microsoft-experimental`. Ubuntu 26.04's `mesa-vulkan-drivers` package, from Mesa 26.0.8, does not include it. Its Vulkan drivers are for Intel, AMD, Apple and, through Nouveau, Nvidia hardware, for the virtual GPUs of other hypervisors, and lavapipe, Mesa's software Vulkan driver, which is the only Vulkan device a program in WSL finds.

## What WebGPU finds

Chrome on Linux and Dawn run WebGPU on Vulkan, so in WSL neither reaches the GPU. Chrome for Testing 160, run headless, and Dawn's `webgpu` package 0.6.2 for Node, each asked for an adapter, the browser's or library's handle on one GPU, at both of WebGPU's feature levels, core and compatibility ([Status](/wiki/gpu/webgpu#status)), with the same answer at each:

| Runtime and settings | Adapter |
| --- | --- |
| Chrome, default settings | None: `requestAdapter()` resolves to `null` |
| Chrome allowed to render in software, with `--enable-unsafe-swiftshader` | None. WebGL 2 runs on SwiftShader, Chrome's software renderer, but WebGPU reports "No available adapters" |
| Chrome with `--enable-unsafe-swiftshader --enable-unsafe-webgpu` | SwiftShader, as a fallback adapter |
| Dawn in Node | lavapipe, whose device calls itself `llvmpipe`, as a fallback adapter |

A fallback adapter is WebGPU's label for an implementation with "significant performance caveats", here one that runs on the CPU. Software renderers run WebGPU correctly, and this wiki tests its [GPU samples](/wiki/gpu) on them, but they say nothing about how fast the code will run on a GPU.

## Developing WebGPU from WSL

1. Keep the project in the Linux file system ([Sharing files between Windows and WSL](/wiki/microsoft/wsl/files)) and start its dev server in WSL as usual, for example Vite's:

   ```bash
   npx vite
   ```

   Vite serves on `localhost`, port 5173, unless told otherwise.
2. Open `http://localhost:5173` in Chrome, Edge or Firefox on Windows. WSL forwards ports opened on Linux's `localhost` to Windows by default, and a page served from `localhost` is a secure context, which WebGPU requires, so `navigator.gpu` exists.
3. Check that the page has the GPU. In Chrome's or Edge's developer console:

   ```js
   (await navigator.gpu.requestAdapter()).info
   ```

   `isFallbackAdapter` is `false` on the GPU, where a software renderer reports `true`.

A test that needs the GPU runs on Windows too. Dawn's `webgpu` package ships builds for Windows as well as Linux, so the same test suite runs under Node for Windows, against the Windows driver.

## Getting Vulkan on the GPU

A Mesa built with Dozen gives Vulkan programs in WSL a device on the GPU. It does not make Chrome's WebGPU in WSL a practical target: Chrome turns WebGPU on for Linux only with the drivers it has qualified, Intel's for Gen12 and newer GPUs and Nvidia's under Wayland ([Status](/wiki/gpu/webgpu#status)), so Dozen would need command-line flags at least. This page did not test it.

## Related

- [WSL or a Linux virtual machine?](/wiki/microsoft/wsl/wsl-or-vm): a VM on Windows 11 gives a Linux guest less GPU than WSL does.
- [WebGPU](/wiki/gpu/webgpu), and [WebGPU outside the browser](/wiki/gpu/webgpu/native) for Dawn in Node.

## Sources

Read on 21 December 2026. The adapter results come from `scripts/gpu-probe/samples/microsoft-wsl-gpu.html` and `.mjs` in this wiki's repository, run with `chrome.mjs --plain` and `dawn.mjs` on WSL 3.0.5 with Ubuntu 26.04 and Mesa 26.0.8; the package contents from `dpkg -L mesa-vulkan-drivers`.

- Microsoft Learn, [GPU accelerated ML training in WSL](https://learn.microsoft.com/en-us/windows/wsl/tutorials/gpu-compute), [Run Linux GUI apps on WSL](https://learn.microsoft.com/en-us/windows/wsl/tutorials/gui-apps) and [Accessing network applications with WSL](https://learn.microsoft.com/en-us/windows/wsl/networking)
- Mesa, [Direct3D 12 driver](https://docs.mesa3d.org/drivers/d3d12.html), and the Vulkan driver list in [`meson.options`](https://gitlab.freedesktop.org/mesa/mesa/-/blob/main/meson.options)
- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), on `isFallbackAdapter` and secure contexts
