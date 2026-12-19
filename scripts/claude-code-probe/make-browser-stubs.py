#!/usr/bin/env python3
"""Write browser-launcher stubs that log their arguments and open nothing.

Usage: python3 -I make-browser-stubs.py <stub-dir>

Creates xdg-open, wslview, sensible-browser, x-www-browser and www-browser in
<stub-dir>. Each appends a line with its own name and its arguments to
<stub-dir>/browser-calls.log and exits 0. Put <stub-dir> first on PATH when
running Claude Code, so an OAuth flow records the URL it would have opened
instead of opening a browser on the desktop.
"""
import os
import stat
import sys

NAMES = ["xdg-open", "wslview", "sensible-browser", "x-www-browser", "www-browser"]

STUB = """#!/bin/sh
log="$(dirname "$0")/browser-calls.log"
printf '%s' "$(basename "$0")" >> "$log"
for a in "$@"; do printf ' %s' "$a" >> "$log"; done
printf '\\n' >> "$log"
exit 0
"""


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    stub_dir = sys.argv[1]
    os.makedirs(stub_dir, exist_ok=True)
    for name in NAMES:
        path = os.path.join(stub_dir, name)
        with open(path, "w") as f:
            f.write(STUB)
        mode = os.stat(path).st_mode
        os.chmod(path, mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
        print(path)


if __name__ == "__main__":
    main()
