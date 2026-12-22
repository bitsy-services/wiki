---
title: "The GPU in WSL"
weight: 20
---

WSL shares the computer's GPU with Linux as a Direct3D 12 device. CUDA, DirectML (Microsoft's machine-learning library) and OpenGL run on it, but [WebGPU](/wiki/gpu/webgpu) does not: Linux browsers and [Dawn](/wiki/gpu/webgpu/native), Google's WebGPU library, run WebGPU on Vulkan, and Ubuntu's graphics packages have no Vulkan driver for that device. On the test machine, with Ubuntu 26.04, Chrome found only software renderers for WebGPU and offered none of them by default, and Dawn found only a software renderer. Develop WebGPU in WSL and run it in a browser on Windows, which reaches a dev server in WSL at `http://localhost`.

## Developing WebGPU from WSL

1. Keep the project in the Linux file system ([Sharing files between Windows and WSL](/wiki/microsoft/wsl/files)) and start its dev server in WSL as usual, for example Vite's:

   ```bash
   npx vite
   ```

   Vite serves on `localhost`, port 5173, unless told otherwise; if that port is in use, it tries the next one.
2. Open `http://localhost:5173` in Chrome, Edge or Firefox on Windows. WSL forwards ports opened on Linux's `localhost` to Windows by default, and a page served from `localhost` is a secure context, which WebGPU requires, so `navigator.gpu` exists.
3. Check that the page has the GPU. In Chrome's or Edge's developer console:

   ```js
   (await navigator.gpu.requestAdapter()).info
   ```

   `requestAdapter()` returns an adapter, the browser's handle on one GPU or software renderer. Its `isFallbackAdapter` is `false` on the GPU; Chrome's software renderer, SwiftShader, reports `true` and the vendor `google`. A `TypeError` about `null` means the browser offered no adapter at all.

For tests that need the GPU, Dawn's `webgpu` package also ships Windows builds; this page did not try them.

## How WSL shares the GPU

Windows keeps the GPU and its driver. WSL's Linux kernel has a driver of Microsoft's, dxgkrnl, which exposes the device `/dev/dxg` and passes work from Linux to the Windows driver. The libraries that use it, `libd3d12.so` for Direct3D 12 and `libdxcore.so`, are closed-source builds that ship with Windows, and WSL mounts them at `/usr/lib/wsl/lib`, beside a read-only view of the Windows driver store at `/usr/lib/wsl/drivers`. The GPU maker's driver is not installed in Linux: Microsoft's instructions for both graphics and machine learning start with the maker's Windows driver.

Five kinds of program can use the device:

- **Direct3D 12**, through `libd3d12.so`, which everything below builds on except CUDA, which talks to `/dev/dxg` directly.
- **CUDA and DirectML**, for machine learning: CUDA on Nvidia GPUs, and DirectML, Microsoft's machine-learning library, on AMD, Intel and Nvidia GPUs.
- **OpenGL**, through Mesa's `d3d12` driver, which translates OpenGL into Direct3D 12. Mesa is the project behind Linux's open-source OpenGL and Vulkan drivers. Its documentation says the driver can give "full desktop OpenGL 3.3", and on the Intel Iris Xe GPU this page was tested on, it reported OpenGL 4.1, and 3.0 for OpenGL ES, the subset of OpenGL made for phones and other embedded systems. WSLg, WSL's support for graphical Linux apps, relies on this driver for its accelerated OpenGL rendering.
- **Video decoding and encoding**, through the same Mesa driver and the Video Acceleration API, which programs such as FFmpeg and GStreamer support.
- **Vulkan**, but only with Dozen, Mesa's driver that translates Vulkan into Direct3D 12. Mesa's build options list Dozen as `microsoft-experimental` and leave it out of a default build, and Ubuntu 26.04's `mesa-vulkan-drivers` package leaves it out too, both in Mesa 26.0.8, which the test machine ran, and in the 26.2.4 update current in December 2026. Of that package's Vulkan drivers, the only one that finds a device in WSL is lavapipe, Mesa's software Vulkan driver.

## What WebGPU finds

Chrome on Linux and Dawn run WebGPU on Vulkan, or on OpenGL ES 3.1 when told to, and on the test machine neither route reached the GPU: Ubuntu has no Vulkan driver for it, and on its Intel GPU, Mesa's `d3d12` driver offered only OpenGL ES 3.0. Two runtimes asked for an adapter: Chrome 160, in the Chrome for Testing build Google publishes for automated testing, run headless, and Dawn's `webgpu` package 0.6.2 for Node. Each asked at both of WebGPU's feature levels, core and compatibility, the restricted subset for devices with only OpenGL ES 3.1 ([Status](/wiki/gpu/webgpu#status)), and got the same answer at both. Headless Chrome disables its GPU unless started with `--enable-gpu`, so every Chrome run used that switch. A fallback adapter, in the table, is WebGPU's label for an implementation with "significant performance caveats", here one that runs on the CPU:

| Runtime and switches | Adapter |
| --- | --- |
| Chrome with `--enable-gpu` | None: `requestAdapter()` resolves to `null`, and the console reports "No available adapters" |
| Chrome with `--enable-gpu --enable-unsafe-webgpu`, which lifts its WebGPU blocklist | SwiftShader, Chrome's software renderer, as a fallback adapter |
| Dawn in Node | lavapipe, whose device calls itself `llvmpipe`, as a fallback adapter |

In Chrome's report on its own graphics, the `chrome://gpu` page, the only Vulkan adapters were SwiftShader and lavapipe, both blocked as CPU adapters. Software renderers run WebGPU correctly, and the code on this wiki's [GPU pages](/wiki/gpu) is tested on them, but they say nothing about how fast the code will run on a GPU.

## Getting Vulkan on the GPU

Dozen gives Vulkan programs in WSL a device on the GPU, and Fedora and Arch Linux package it, Fedora in its `mesa-vulkan-drivers` and Arch as `vulkan-dzn`. Ubuntu and Debian leave it out; on Ubuntu, kisak-mesa, a third-party personal package archive (PPA), includes it, and otherwise it means building Mesa from source. Microsoft documents no Vulkan support for WSL. On GitHub in August 2026, a WSL maintainer told a user to build Mesa from source with Dozen enabled, adding that "dzn is experimental and this may break your current mesa installation".

Dozen does not make Linux a practical place for WebGPU either. It reports Vulkan 1.2 and no conformance with the tests of Khronos, the standards body behind Vulkan, and prints a warning that it is "not a conformant Vulkan implementation, testing use only". wgpu, the WebGPU library under Firefox's implementation, hides such drivers unless a program opts in to them, which its documentation describes as a setting for testing. Chrome turns WebGPU on for Linux only with the drivers it has qualified, Intel's Mesa driver for Gen12 and newer GPUs and Nvidia's own driver ([Status](/wiki/gpu/webgpu#status)), so Dozen would probably need command-line flags. This page did not test Dozen.

## Related

- [WSL or a Linux virtual machine?](/wiki/microsoft/wsl/wsl-or-vm): a VM under Hyper-V, VMware Workstation or VirtualBox gives a Linux guest no CUDA or DirectML, and at most OpenGL.
- [WebGPU](/wiki/gpu/webgpu), and [WebGPU outside the browser](/wiki/gpu/webgpu/native) for Dawn in Node.

## Sources

Read on 21 December 2026. The adapter results come from `scripts/gpu-probe/samples/microsoft-wsl-gpu.html` and `.mjs` in this wiki's repository, run with `chrome.mjs --plain --flag=--enable-gpu` and `dawn.mjs` on WSL 3.0.5 with Ubuntu 26.04 and Mesa 26.0.8, on a PC with an Intel Iris Xe GPU. Chrome's command line and adapter list come from `scripts/gpu-probe/chrome-gpu-info.mjs`, the OpenGL versions from `scripts/wsl-probe/gl-version.py`, and the package contents from `dpkg -L mesa-vulkan-drivers` and, for kisak-mesa's package, `dpkg-deb -c`.

- Microsoft Learn, [GPU accelerated ML training in WSL](https://learn.microsoft.com/en-us/windows/wsl/tutorials/gpu-compute), [Run Linux GUI apps with WSL](https://learn.microsoft.com/en-us/windows/wsl/tutorials/gui-apps) and [Accessing network applications with WSL](https://learn.microsoft.com/en-us/windows/wsl/networking)
- Microsoft DirectX Developer Blog, [DirectX ❤ Linux](https://devblogs.microsoft.com/directx/directx-heart-linux/) (19 May 2020), on dxgkrnl, `/dev/dxg`, the libraries and CUDA; Microsoft Command Line blog, [D3D12 GPU Video acceleration in the Windows Subsystem for Linux now available!](https://devblogs.microsoft.com/commandline/d3d12-gpu-video-acceleration-in-the-windows-subsystem-for-linux-now-available/) (13 February 2023), on video through Mesa's Direct3D 12 driver; Microsoft, [WSLg README](https://github.com/microsoft/wslg/blob/main/README.md), on OpenGL through the `d3d12` driver
- Mesa, [Direct3D 12 driver](https://docs.mesa3d.org/drivers/d3d12.html); the Vulkan driver lists in [`meson.options`](https://gitlab.freedesktop.org/mesa/mesa/-/blob/main/meson.options) and [`meson.build`](https://gitlab.freedesktop.org/mesa/mesa/-/blob/main/meson.build); Dozen's [`dzn_device.c`](https://gitlab.freedesktop.org/mesa/mesa/-/blob/main/src/microsoft/vulkan/dzn_device.c), for its Vulkan version and conformance, and [`vk_util.c`](https://gitlab.freedesktop.org/mesa/mesa/-/blob/main/src/vulkan/util/vk_util.c), for its warning
- Packages: Ubuntu [`mesa-vulkan-drivers` in resolute-updates](https://packages.ubuntu.com/resolute-updates/amd64/mesa-vulkan-drivers/filelist), Fedora [`mesa-vulkan-drivers`](https://packages.fedoraproject.org/pkgs/mesa/mesa-vulkan-drivers/), Arch [`vulkan-dzn`](https://archlinux.org/packages/extra/x86_64/vulkan-dzn/), and the third-party [kisak-mesa PPA](https://launchpad.net/~kisak/+archive/ubuntu/kisak-mesa)
- microsoft/WSL issue [41410](https://github.com/microsoft/WSL/issues/41410), the maintainer's comment of 25 August 2026
- wgpu, [`wgpu-hal/src/vulkan/adapter.rs`](https://github.com/gfx-rs/wgpu/blob/trunk/wgpu-hal/src/vulkan/adapter.rs), the non-conformant adapter check, and [`wgpu-types/src/instance.rs`](https://github.com/gfx-rs/wgpu/blob/trunk/wgpu-types/src/instance.rs), its documentation; Chromium, [`gpu/config/software_rendering_list.json`](https://source.chromium.org/chromium/chromium/src/+/main:gpu/config/software_rendering_list.json), the Linux WebGPU allowlist; Dawn, [`PhysicalDeviceGL.cpp`](https://dawn.googlesource.com/dawn/+/refs/heads/main/src/dawn/native/opengl/PhysicalDeviceGL.cpp), for the OpenGL ES 3.1 it requires
- Chrome for Developers, [What's new in WebGPU (Chrome 157-160)](https://developer.chrome.com/blog/new-in-webgpu-157-160), on its OpenGL ES flag, and [WebGPU: Troubleshooting tips and fixes](https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips), on `--enable-unsafe-webgpu`
- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), on `isFallbackAdapter` and secure contexts
- Vite, [Server Options](https://vite.dev/config/server-options), on the default host and port
