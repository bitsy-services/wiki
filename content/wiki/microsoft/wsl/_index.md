---
title: "Windows Subsystem for Linux"
weight: 20
bookCollapseSection: true
---

The Windows Subsystem for Linux (WSL) runs Linux distributions on Windows. Under WSL 2, every installed distribution runs on one Linux kernel inside a lightweight utility virtual machine (VM), which `wsl --shutdown` stops along with every running distribution. Each distribution has its own file system, reached from Windows at `\\wsl.localhost\<distribution>\`, while the Windows drives appear inside Linux under `/mnt/`, so `C:\` is `/mnt/c`.

What separates WSL from an ordinary Linux VM is the integration Windows sets up without being asked. Each side's files are open to the other. A server listening on `localhost` in Linux answers at `localhost` on Windows, which a Windows browser treats as a local, secure site. Linux programs with a graphical interface open as windows on the Windows desktop, through WSLg, WSL's support for graphical apps. The GPU is shared with Linux as a Direct3D 12 device, which CUDA, DirectML (Microsoft's machine-learning library) and OpenGL can use; with Ubuntu's own packages, [WebGPU](/wiki/gpu/webgpu) cannot by default. Windows programs start from a Linux shell, running as the Windows user. And VS Code's WSL extension runs its server inside the distribution, so the editor on Windows works on Linux files with Linux tools. The same integration is why Microsoft's security model for WSL says a distribution "is not a security boundary" from the Windows user it runs for.

## Reading order

[WSL or a Linux virtual machine?](/wiki/microsoft/wsl/wsl-or-vm) comes first. For WebGPU work, VS Code and files shared with Windows, it weighs that integration against the isolation of an ordinary VM under Hyper-V, VMware Workstation or VirtualBox, and recommends staying on WSL unless the code needs isolating from the Windows user.

[The GPU in WSL](/wiki/microsoft/wsl/gpu) says what the shared GPU runs and what it does not, and how to develop WebGPU from WSL with the browser on Windows.

[Sharing files between Windows and WSL](/wiki/microsoft/wsl/files) says where a project should live, how each side reaches the other's files, and what is slow, or silent, across the boundary.

## Where the boundaries fall

Setting up a distribution for one job lives with the job. [Git on WSL Ubuntu 26.04](/wiki/git/wsl-setup), which installs a distribution from scratch and sets it up for Git and GitHub, is under Git, and the WSL quirks of [pass](/wiki/security/pass), a command-line password manager, are under Security. GPU programming itself is in [GPU Programming](/wiki/gpu).

## Wiki Pages

{{< section >}}

## Status

As of 21 December 2026:

- **Releases.** WSL 2 names the design, not a release: the 3.x releases still run distributions in the VM, and WSL 1, the original design without a VM or a Linux kernel, remains an option. The current release is WSL 3.0.5, from November 2026; 3.1.0, from 11 December 2026, is a pre-release. WSL 3.0.1, on 29 September 2026, made WSL containers generally available: Linux containers run with WSL's own `wslc` command. WSL 3.0.5 ships Linux kernel 6.18.
- **Files.** Windows drives are mounted over 9P, the file-sharing protocol WSL uses between Linux and Windows. The `virtiofs` setting in `.wslconfig`, WSL's settings file in the Windows user's profile, mounts them instead with virtiofs, a file-sharing device designed for VMs; it needs the `virtio` and `hostFileSystemAccess` settings on as well. Microsoft's settings reference calls it experimental, and it is off by default.
- **Networking.** The default is network address translation (NAT), in which the VM has its own address behind Windows, and Linux's `localhost` ports are forwarded to Windows. `networkingMode=mirrored`, on Windows 11 22H2 and later, gives Linux the network interfaces Windows has, so the two reach each other at `127.0.0.1`. A third mode, `consomme`, formerly called `virtioproxy`, is what WSL falls back to when NAT fails.

## External references

- Microsoft, [What is the Windows Subsystem for Linux?](https://learn.microsoft.com/en-us/windows/wsl/about)
- Microsoft, [Install WSL](https://learn.microsoft.com/en-us/windows/wsl/install) and [basic commands](https://learn.microsoft.com/en-us/windows/wsl/basic-commands)
- Microsoft, [Comparing WSL versions](https://learn.microsoft.com/en-us/windows/wsl/compare-versions), [Advanced settings configuration in WSL](https://learn.microsoft.com/en-us/windows/wsl/wsl-config) and [Accessing network applications with WSL](https://learn.microsoft.com/en-us/windows/wsl/networking), read 21 December 2026
- Microsoft, [WSL security model](https://github.com/microsoft/WSL/blob/master/doc/docs/technical-documentation/security.md), read 21 December 2026
- [microsoft/WSL](https://github.com/microsoft/WSL) on GitHub, for [releases](https://github.com/microsoft/WSL/releases) and issues
- Wikipedia, [Windows Subsystem for Linux](https://en.wikipedia.org/wiki/Windows_Subsystem_for_Linux)
