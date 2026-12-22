# wsl-probe

Measurements behind `content/wiki/microsoft/wsl/files.md`. Not part of the
gate: `scripts/check.sh` never calls them. Run them inside a WSL distribution;
they need Node (any current LTS release) and Python 3, and nothing installed
from npm or PyPI.

```bash
node scripts/wsl-probe/file-ops.mjs [COUNT]
node scripts/wsl-probe/file-watch.mjs
python3 -I scripts/wsl-probe/inotify-check.py DIRECTORY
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

Each removes the folders it made. Results depend on the WSL version and on
how Windows drives are mounted: the page's results are for WSL 3.0.5 with the
default 9P mounts, not the experimental virtiofs ones.
