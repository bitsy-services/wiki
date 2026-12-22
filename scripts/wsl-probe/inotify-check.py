"""Does a write made from Linux reach an inotify watch, with no Node in between?

    python3 -I scripts/wsl-probe/inotify-check.py DIRECTORY

Creates DIRECTORY, adds an inotify watch on it through libc, creates, appends
to and renames a file in it from this process, prints every event the kernel
delivers within five seconds, and removes DIRECTORY. Under WSL, compare a
folder under /mnt/c with one in the Linux file system: file-watch.mjs shows
the same split through Node's fs.watch.
"""
import ctypes
import os
import select
import shutil
import struct
import sys

IN_ALL_EVENTS = 0x00000FFF
NAMES = {
    0x1: "ACCESS", 0x2: "MODIFY", 0x4: "ATTRIB", 0x8: "CLOSE_WRITE",
    0x10: "CLOSE_NOWRITE", 0x20: "OPEN", 0x40: "MOVED_FROM", 0x80: "MOVED_TO",
    0x100: "CREATE", 0x200: "DELETE", 0x400: "DELETE_SELF", 0x800: "MOVE_SELF",
}

directory = sys.argv[1]
os.makedirs(directory)
libc = ctypes.CDLL("libc.so.6", use_errno=True)
fd = libc.inotify_init1(os.O_NONBLOCK)
wd = libc.inotify_add_watch(fd, directory.encode(), IN_ALL_EVENTS)
if wd < 0:
    print("inotify_add_watch failed:", os.strerror(ctypes.get_errno()))
try:
    with open(os.path.join(directory, "a.txt"), "w") as f:
        f.write("one\n")
    with open(os.path.join(directory, "a.txt"), "a") as f:
        f.write("two\n")
    os.rename(os.path.join(directory, "a.txt"), os.path.join(directory, "b.txt"))

    events = []
    while select.select([fd], [], [], 5)[0]:
        buf = os.read(fd, 65536)
        i = 0
        while i < len(buf):
            _, mask, _, length = struct.unpack_from("iIII", buf, i)
            name = buf[i + 16 : i + 16 + length].rstrip(b"\0").decode()
            events.append(name + ":" + "|".join(n for bit, n in NAMES.items() if mask & bit))
            i += 16 + length
    print(directory, "->", ", ".join(events) if events else "no events")
finally:
    os.close(fd)
    shutil.rmtree(directory, ignore_errors=True)
