---
title: "WSL or a Linux Virtual Machine?"
weight: 10
---

Stay on WSL, and run [WebGPU](/wiki/gpu/webgpu) pages in a browser on Windows. For WebGPU work in VS Code with files shared between Windows and Linux, an ordinary Linux virtual machine (VM) under Hyper-V, VMware Workstation or VirtualBox gains nothing. None of the three gives a Linux browser a GPU that WebGPU can use, and neither does WSL with Ubuntu's packages, so the browser belongs on Windows either way. VS Code works as well with a VM as with WSL. But a VM shares no files with Windows until a share is set up. And browsers allow WebGPU over plain HTTP only on `localhost`, so a dev server in a VM needs its port forwarded to `localhost` on Windows, which VS Code's Remote - SSH extension does by default. Move to a VM for isolation only: Microsoft's security model for WSL says a distribution "is not a security boundary" from the Windows user it runs for, so code that should not reach that user's files belongs in a VM.

## Side by side

| | WSL | Hyper-V VM | VMware Workstation or VirtualBox VM |
| --- | --- | --- | --- |
| WebGPU in a Linux browser | Not on the GPU: Ubuntu has no Vulkan driver for it | Not on the GPU: the guest has none, only a basic display device | Not on the GPU: OpenGL only, no Vulkan |
| A Windows browser on a dev server in Linux | `http://localhost:<port>`, which counts as secure | A forwarded port, automatic with Remote - SSH | A forwarded port, automatic with Remote - SSH |
| VS Code | WSL extension: `code .` in a WSL shell | Remote - SSH, with an SSH server in the VM | Remote - SSH, with an SSH server in the VM |
| Windows files from Linux | Under `/mnt/c`, automatic | A Windows share mounted over the network | Shared folders, after installing the guest tools (VMware Tools, VirtualBox's Guest Additions) |
| Linux files from Windows | At `\\wsl.localhost\<distribution>\`, automatic | A Samba share or SSH file transfer from the VM | A Samba share or SSH file transfer from the VM |
| CUDA and DirectML (machine learning) on the GPU | Yes | No | No |
| Runs beside WSL | Not applicable | Yes, on the same hypervisor | VMware in a slower mode; VirtualBox says to turn Hyper-V off |
| Separate from the Windows account | No | Yes, apart from its shares | Yes, apart from its shares |

## The latest WebGPU

Run WebGPU in a browser on Windows. Windows has much fuller WebGPU support than Linux: Chrome and Edge have had it on by default since version 113, and Firefox since version 141. On Linux, Chrome turns it on only with the drivers it has qualified, those for Intel's Gen12 and newer GPUs and Nvidia's own, and Firefox only in its Nightly builds ([Status](/wiki/gpu/webgpu#status)). A Linux system in a VM or in WSL has neither driver:

- **WSL** shares the GPU with Linux as a Direct3D 12 device. A Linux browser runs WebGPU on Vulkan, and Ubuntu's graphics packages have no Vulkan driver for that device. Chrome in WSL found only software renderers, which run on the CPU, and by default offered a page none of them; [Dawn](/wiki/gpu/webgpu/native), Google's WebGPU library, found only lavapipe, the software Vulkan driver of Mesa, the open-source project behind Linux's graphics drivers. Fedora and Arch package an experimental Vulkan driver for the device, which this page did not test; [The GPU in WSL](/wiki/microsoft/wsl/gpu#getting-vulkan-on-the-gpu) explains why it is not a practical route to WebGPU either.
- **Hyper-V** gives a Linux guest no GPU. Microsoft's list of Hyper-V features for Ubuntu guests has one graphics entry, a "Hyper-V specific video device", and its two ways of handing a VM a real GPU, GPU partitioning and Discrete Device Assignment, are documented for server hosts, not for Windows 11.
- **VMware Workstation and VirtualBox** emulate a graphics device that runs OpenGL in a Linux guest, version 4.3 under VMware and 4.1 under VirtualBox. Mesa has an OpenGL driver for that device and no Vulkan driver.

So the dev server runs in Linux and the page in a Windows browser. A page can use WebGPU only in a secure context: served over HTTPS, or from a loopback address such as `localhost` ([the triangle guide's pitfalls](/wiki/gpu/webgpu/first-triangle#pitfalls)). WSL forwards ports opened on Linux's `localhost` to Windows by default, so `http://localhost:5173` in a Windows browser reaches a Vite dev server in WSL and counts as secure. A server in a VM is not on Windows' `localhost`: at most it answers at the VM's own address, where `navigator.gpu` is undefined over plain HTTP, so its port has to be forwarded to `localhost` on Windows. VS Code's Remote - SSH extension forwards a dev server's port there by default (the `remote.autoForwardPorts` setting), and `ssh -L 5173:localhost:5173 <vm>` does it by hand. [Developing WebGPU from WSL](/wiki/microsoft/wsl/gpu#developing-webgpu-from-wsl) has the steps.

WebGPU outside the browser has the same limit. Dawn's `webgpu` package for Node finds only a software renderer inside WSL. A VM offers it no Vulkan device on the GPU either; VMware's and VirtualBox's guests have OpenGL, which this page did not try with Dawn. The package also ships builds for Windows, so a test suite that needs the real GPU can run under Node on Windows.

## VS Code

VS Code works the same way against either. The editor runs on Windows, and a VS Code Server that it installs in Linux runs the terminals, the debugger and most extensions there, so builds and language servers see Linux. For WSL, the WSL extension sets this up when `code .` is typed in a WSL shell, with nothing to configure. For a VM, VS Code's Remote - SSH extension connects over SSH, which needs an SSH server in the VM. Remote - SSH supports glibc-based distributions such as Ubuntu and Debian, but not Alpine, which uses a different C library.

## Sharing files

WSL shares both file systems in both directions from the start; a VM shares nothing until something is set up. Under WSL, keep the project in the Linux file system: builds there are fast, and file watchers, which dev servers use to reload on every save, see every change, including changes made from Windows. On a Windows drive under WSL, creating, listing, reading and deleting 2,000 small files took more than 20 seconds, against about a tenth of a second in the Linux file system, and a file watcher received no events at all ([Sharing files between Windows and WSL](/wiki/microsoft/wsl/files)).

Hyper-V has no shared folders for Linux guests, so sharing goes over the network: a Windows folder shared over Server Message Block (SMB), Windows' file-sharing protocol, and mounted in Linux, or files copied over SSH. VMware Workstation and VirtualBox share host folders into a Linux guest once their guest tools are installed, at `/mnt/hgfs` under VMware and `/media/sf_<name>` under VirtualBox. In the other direction, Windows reaches files kept in a VM through Samba, the Linux server for Windows' file-sharing protocol, run in the VM, or over SSH.

## When a VM is the better choice

Isolation is the reason to move. A process in a WSL distribution reads and writes Windows files with the Windows user's permissions, and starts Windows programs as that user. Microsoft's security model for WSL says code there "should be treated as having the same trust level as code running under the Windows account that launched it", and that the settings which turn this integration off "do not turn a distribution into a sandbox". For code that is not trusted, it recommends "a separately managed virtual machine outside WSL with appropriately restricted access". A share is the exception: code in the VM reaches whatever Windows folder is shared into it, so share only the project's folder. A build script from an unfamiliar repository, or a [coding agent](/wiki/ai/agentic-engineering#guardrails-and-the-irreversible-action-problem) left to run commands on its own, is code of that kind.

WSL and a Hyper-V VM run side by side on the same hypervisor, so moving that work to a VM does not mean giving up WSL for the rest.

## Choosing a hypervisor

- **Hyper-V**, on Windows 11 Pro or Enterprise; it cannot be installed on Home. It runs VMs on the hypervisor WSL already uses, so the two coexist with nothing switched off, and a headless Ubuntu Server guest, used over SSH, needs no graphics device.
- **VMware Workstation Pro**, on Home. It has been free for personal and commercial use since November 2024. With WSL installed, it runs in its Host VBS Mode, named after Windows' virtualization-based security, on top of Windows' hypervisor, and then needs the optional Windows feature Windows Hypervisor Platform to start. VMware says a VM in that mode "can run slower", and its guests cannot run VMs of their own.
- **Not VirtualBox** beside WSL. It also runs on Windows' hypervisor when Hyper-V and Windows Hypervisor Platform are on, and its manual warns that hosts "might experience significant Oracle VirtualBox performance degradation"; its troubleshooting chapter says to "always disable Hyper-V when running VirtualBox", which stops WSL.

## Sources

Read on 21 December 2026. The `localhost` forwarding was checked with `scripts/wsl-probe/localhost-forward.mjs` in this wiki's repository, on WSL 3.0.5 with Ubuntu 26.04; the adapter results are those of [The GPU in WSL](/wiki/microsoft/wsl/gpu).

- Microsoft, [WSL security model](https://github.com/microsoft/WSL/blob/master/doc/docs/technical-documentation/security.md), in the WSL repository
- Microsoft Learn, [Accessing network applications with WSL](https://learn.microsoft.com/en-us/windows/wsl/networking), [Advanced settings configuration in WSL](https://learn.microsoft.com/en-us/windows/wsl/wsl-config), [File permissions for WSL](https://learn.microsoft.com/en-us/windows/wsl/file-permissions), [Working across Windows and Linux file systems](https://learn.microsoft.com/en-us/windows/wsl/filesystems), [GPU accelerated ML training in WSL](https://learn.microsoft.com/en-us/windows/wsl/tutorials/gpu-compute) and the [WSL FAQ](https://learn.microsoft.com/en-us/windows/wsl/faq)
- Microsoft Learn, [Install Hyper-V](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/get-started/install-hyper-v), [Plan for GPU acceleration in Windows Server](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/plan/plan-for-gpu-acceleration-in-windows-server), [GPU partitioning](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/gpu-partitioning), [Deploy graphics devices using Discrete Device Assignment](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/deploy/deploying-graphics-devices-using-dda) and [Supported Ubuntu virtual machines on Hyper-V](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/supported-ubuntu-virtual-machines-on-hyper-v)
- Visual Studio Code, [Developing in WSL](https://code.visualstudio.com/docs/remote/wsl) and [Remote Development using SSH](https://code.visualstudio.com/docs/remote/ssh); the default of `remote.autoForwardPorts` is from VS Code 1.151's settings
- Samba, [samba.org](https://www.samba.org/)
- VMware, [Fusion and Workstation are now free for all users](https://blogs.vmware.com/cloud-foundation/2024/11/11/vmware-fusion-and-workstation-are-now-free-for-all-users/) (11 November 2024); Broadcom TechDocs, Using VMware Workstation Pro 17: [Running Workstation on a Hyper-V enabled host](https://techdocs.broadcom.com/us/en/vmware-cis/desktop-hypervisors/workstation-pro/17-0/using-vmware-workstation-pro/running-workstation-on-a-hyper-v-enabled-host.html), [Host VBS Mode compatibility with Windows version](https://techdocs.broadcom.com/us/en/vmware-cis/desktop-hypervisors/workstation-pro/17-0/using-vmware-workstation-pro/running-workstation-on-a-hyper-v-enabled-host/host-vbs-mode-compatibility-with-windows-version.html), [Limitations of Host VBS Mode](https://techdocs.broadcom.com/us/en/vmware-cis/desktop-hypervisors/workstation-pro/17-0/using-vmware-workstation-pro/running-workstation-on-a-hyper-v-enabled-host/limitations-of-host-vbs-mode.html) and [Mounting shared folders in a Linux guest](https://techdocs.broadcom.com/us/en/vmware-cis/desktop-hypervisors/workstation-pro/17-0/using-vmware-workstation-pro/using-virtual-machines-in-workstation-pro-user-guide/transferring-files-and-text-in-workstation/using-shared-folders/mounting-shared-folders-in-a-linux-guest.html)
- Oracle, VirtualBox 7.2 User Guide: [Guest Additions](https://www.virtualbox.org/manual/topics/guestadditions.html) (3D acceleration, shared folders), [Using Hyper-V with Oracle VirtualBox](https://www.virtualbox.org/manual/topics/AdvancedTopics.html) and [Troubleshooting](https://www.virtualbox.org/manual/topics/Troubleshooting.html)
- Mesa, [VMware SVGA3D guest driver](https://docs.mesa3d.org/drivers/svga3d.html), and the driver lists in [`meson.options`](https://gitlab.freedesktop.org/mesa/mesa/-/blob/main/meson.options)
- Chromium, [`gpu/config/software_rendering_list.json`](https://source.chromium.org/chromium/chromium/src/+/main:gpu/config/software_rendering_list.json), the drivers Chrome allows WebGPU on in Linux; Arch Linux, [`vulkan-dzn`](https://archlinux.org/packages/extra/x86_64/vulkan-dzn/); Fedora, [`mesa.spec`](https://src.fedoraproject.org/rpms/mesa/blob/rawhide/f/mesa.spec), which builds that driver into `mesa-vulkan-drivers`
