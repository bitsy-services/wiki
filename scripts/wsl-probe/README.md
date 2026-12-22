# wsl-probe

Measurements behind `content/wiki/microsoft/wsl/files.md`, and, for
`gl-version.py`, `content/wiki/microsoft/wsl/gpu.md`, and, for
`localhost-forward.mjs`, `content/wiki/microsoft/wsl/wsl-or-vm.md`. Not part
of the gate: `scripts/check.sh` never calls them. Run them inside a WSL
distribution; they need Node (any current LTS release), Python 3 and bash,
and nothing installed from npm or PyPI.

```bash
node scripts/wsl-probe/file-ops.mjs [COUNT]
node scripts/wsl-probe/file-watch.mjs
python3 -I scripts/wsl-probe/inotify-check.py DIRECTORY
bash scripts/wsl-probe/chmod-drvfs.sh
node scripts/wsl-probe/localhost-forward.mjs
GALLIUM_DRIVER=d3d12 python3 -I scripts/wsl-probe/gl-version.py gl|gles [EXTENSION]...
```

- `file-ops.mjs` times creating, listing, reading and deleting COUNT files of
  1 KiB (default 2000) in a scratch folder in the Windows user's `%TEMP%`,
  reached under `/mnt/c`, and in one in `$HOME`.
- `file-watch.mjs` watches a scratch folder on each side with Node's
  `fs.watch`, which uses Linux's inotify, writes a file into each from
  Windows (through PowerShell, and `\\wsl.localhost` for the Linux folder)
  and from Linux, and prints which writes produced an event.
- `inotify-check.py` does the Linux half of the same test through libc's
  inotify calls directly, to rule out Node: run it once with a new folder
  under `/mnt/c/Users/<user>/AppData/Local/Temp/` and once with one under
  `$HOME`.
- `chmod-drvfs.sh` writes a file into a scratch folder in the Windows user's
  `%TEMP%`, reached under `/mnt/c`, changes its mode several ways with
  `chmod`, and prints after each the mode Linux shows and the attributes
  Windows reports.
- `localhost-forward.mjs` starts an HTTP server on `localhost` inside WSL,
  fetches `http://localhost:PORT` and `http://127.0.0.1:PORT` from Windows
  through PowerShell, and prints the answers and the Windows process that
  holds the port there, `wslrelay` when WSL's forwarding is at work.
- `gl-version.py` asks Mesa for the newest OpenGL (`gl`) or OpenGL ES
  (`gles`) context it will create, with no window, and prints the renderer
  and version, then whether each extension named after them is present.
  `GALLIUM_DRIVER=d3d12` selects Mesa's Direct3D 12 driver, which runs on the
  GPU; without it Mesa uses its software renderer. It uses the
  distribution's EGL and OpenGL libraries (on Ubuntu, `libegl1`, `libgl1` and
  `libgles2`) through ctypes.

The file probes, `chmod-drvfs.sh` among them, remove the folders they made.
Their results depend on the WSL version and on how Windows drives are
mounted: the page's results are for WSL 3.0.5 with the default 9P mounts, not
the experimental virtiofs ones. `localhost-forward.mjs`'s result depends on
WSL's networking mode: `wsl-or-vm.md`'s is for the default, NAT, with
`localhostForwarding` on.
`gl-version.py`'s depend on the GPU and its Windows driver: `gpu.md`'s are for
an Intel Iris Xe GPU under WSL 3.0.5 with Mesa 26.0.8.
