---
title: "Sharing Files Between Windows and WSL"
weight: 30
---

Keep a project in the Linux file system, under the distribution's home directory, and open it from Windows at `\\wsl.localhost\<distribution>\home\<user>\`. Each side can reach the other's files, but every file operation that crosses between them becomes a request to a file server on the other side. In a test, 2,000 small files took more than 20 seconds to create, list, read and delete on a Windows drive, against about a tenth of a second in the Linux file system, and a Linux file watcher on the Windows drive received no events at all. In the Linux file system, a watcher sees every change, including changes made from Windows.

## How each side reaches the other

Linux sees each Windows drive under `/mnt`, so `C:\Users` is `/mnt/c/Users`. WSL mounts the fixed drives when a distribution starts, over 9P, the file-sharing protocol that WSL uses between Linux and Windows; `findmnt -T /mnt/c` shows the type `9p`. Every read and write is checked against the Windows user's own permissions, which Linux shows as the same read, write and execute bits for user, group and other. Under the default mount options, `chmod` cannot change them. It can only toggle the file's read-only attribute: removing every write bit sets it, and adding one back clears it. Mounting the drive with the `metadata` option, which is off by default, lifts this limit.

Windows sees each distribution at `\\wsl.localhost\<distribution>\`, which File Explorer opens like a network share, and a 9P server that WSL starts inside the distribution answers the requests. `explorer.exe .` in a Linux shell opens the current directory in File Explorer, and `wslpath` converts paths between the two forms: `wslpath -w ~` prints `\\wsl.localhost\<distribution>\home\<user>`, and `wslpath -u 'C:\Users'` prints `/mnt/c/Users`.

## What is slow

Microsoft's guidance is to keep files on the side of the tools that use them: "store your files in the WSL file system if you are working in a Linux command line", and in the Windows file system when working from PowerShell or the Command Prompt. A build, a `git status` or an `npm install` touches thousands of files, and on a Windows drive those touches travel as 9P requests to Windows. On one test machine, three runs of creating, listing, reading and deleting 2,000 files of 1 KiB took these times:

| Step | Windows drive (`/mnt/c`) | Linux file system (`~`) |
| --- | --- | --- |
| Create | 8.3 to 10.2 s | 0.03 to 0.09 s |
| List and stat | 3.2 to 3.9 s | 0.01 to 0.02 s |
| Read | 5.4 to 6.4 s | 0.01 to 0.02 s |
| Delete | 4.1 to 5.0 s | 0.01 to 0.02 s |

The times on the Windows drive include any work Windows does on each access, such as an antivirus scan where one is active, so they vary from machine to machine; the gap of two orders of magnitude is the point.

## What is silent

Dev servers such as Vite, and test runners in watch mode, notice a saved file through inotify, Linux's file-change notification. A test on WSL 3.0.5 wrote files from each side into a watched folder on each side:

| Watched folder | Written from Linux | Written from Windows |
| --- | --- | --- |
| Linux file system | Event | Event |
| Windows drive | No event | No event |

A watcher on a Windows drive received nothing, even for files that Linux itself created, appended to and renamed, so a dev server there never reloads. Vite's documentation describes a narrower problem, that watching fails "when a file is edited by Windows applications", and recommends editing with applications running in WSL, which did not help on a Windows drive in this test. Its other remedies are polling, `server.watch.usePolling`, which "leads to high CPU utilization", and moving the project out of the Windows file system, as this page does. In the Linux file system, edits made from Windows through `\\wsl.localhost` reach a watcher, and so do edits from VS Code, which writes through its server inside WSL.

## Line endings

Windows and Linux end lines of text differently, with a carriage return and a line feed on Windows and a line feed alone on Linux, and Git converts between them according to its settings. A repository that Git for Windows checks out and Git in WSL then reads can show every file as modified, as [Git on WSL Ubuntu 26.04](/wiki/git/wsl-setup#where-repositories-go) also notes. Keeping each repository on one side, and running Git only from that side, avoids it.

## Check

In a project's directory:

```bash
findmnt -T .
```

The `FSTYPE` column says `9p` for a folder on a Windows drive and the Linux file system's type, usually `ext4`, for one under the home directory. To move a project across, clone it again under `~`, then open the clone from WSL with `code .`. A copy of a checkout that Git for Windows made can keep Windows line endings, the problem described under [Line endings](#line-endings).

## Related

- [WSL or a Linux virtual machine?](/wiki/microsoft/wsl/wsl-or-vm) compares how a VM shares files.
- [Windows Subsystem for Linux](/wiki/microsoft/wsl#status) has the settings that change these defaults in its status section, among them virtiofs, an experimental alternative to 9P that this page did not test.

## Sources

Read on 21 December 2026. The measurements, and what `chmod` does, come from `scripts/wsl-probe/` in this wiki's repository (`file-ops.mjs`, `file-watch.mjs`, `inotify-check.py` and `chmod-drvfs.sh`), run on WSL 3.0.5 with Ubuntu 26.04 and Linux kernel 6.18.

- Microsoft Learn, [Working across Windows and Linux file systems](https://learn.microsoft.com/en-us/windows/wsl/filesystems), [File permissions for WSL](https://learn.microsoft.com/en-us/windows/wsl/file-permissions) and [Advanced settings configuration in WSL](https://learn.microsoft.com/en-us/windows/wsl/wsl-config)
- Microsoft Command Line blog, [What's new for WSL in Windows 10 version 1903](https://devblogs.microsoft.com/commandline/whats-new-for-wsl-in-windows-10-version-1903/) (15 February 2019), on the 9P server inside each distribution
- Vite, [Server options: `server.watch`](https://vite.dev/config/server-options#server-watch)
