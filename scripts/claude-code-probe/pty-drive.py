#!/usr/bin/env python3
"""Drive an interactive terminal program on a pty, answering on a regex.

Usage:
  python3 -I pty-drive.py --transcript <file> [--timeout SECONDS]
                          [--cols N] [--rows N]
                          [--expect REGEX --send KEYS]... -- COMMAND [ARG]...

Runs COMMAND on a new pseudo-terminal. The --expect/--send pairs are steps
taken in order: wait until REGEX matches the screen text printed since the
previous step (ANSI escape codes stripped), then type KEYS. A full-screen
program redraws only what changed, so after the first key an --expect of
'.' (any new output) is more reliable than the text of a menu line. KEYS takes
Python escapes: \\r is Enter, \\x1b Escape, \\x03 Ctrl-C, \\x1b[B the down
arrow. After the last step the program is left to exit on its own; at the
timeout it is sent SIGTERM (by the PID this script started).

Writes <file> (the text, escape codes stripped, with a marker line before
each key sent) and <file>.raw (the bytes exactly as received). The pty
inherits this script's environment: put `env -i ...` in COMMAND to isolate.
Cursor-position, device-attribute and background-colour queries from the
program are answered so that it does not wait on them.
"""
import argparse
import codecs
import fcntl
import os
import pty
import re
import select
import signal
import struct
import sys
import termios
import time

QUERIES = [
    (b"\x1b[6n", b"\x1b[1;1R"),
    (b"\x1b[c", b"\x1b[?62;22c"),
    (b"\x1b[>c", b"\x1b[>1;10;0c"),
    (b"\x1b]10;?\x07", b"\x1b]10;rgb:ffff/ffff/ffff\x07"),
    (b"\x1b]11;?\x07", b"\x1b]11;rgb:0000/0000/0000\x07"),
    (b"\x1b]10;?\x1b\\", b"\x1b]10;rgb:ffff/ffff/ffff\x1b\\"),
    (b"\x1b]11;?\x1b\\", b"\x1b]11;rgb:0000/0000/0000\x1b\\"),
]


TOKEN = re.compile(r"\x1b\[([0-?]*)[ -/]*([@-~])|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)"
                   r"|\x1b[@-Z\\-_]|\x1b.|\r|\n|[^\x1b\r\n]")


def strip(data):
    """Render the byte stream to plain text, one line per terminal line.

    Ink places words with cursor moves (ESC[nG to a column, ESC[nC forward)
    rather than spaces, so those are replayed onto a line buffer. Cursor-up
    redraws are not replayed: a redrawn frame appears again below the old.
    """
    text = data.decode("utf-8", errors="replace")
    lines, line, col = [], [], 0
    for m in TOKEN.finditer(text):
        tok = m.group(0)
        if tok == "\n":
            lines.append("".join(line).rstrip())
            line, col = [], 0
        elif tok == "\r":
            col = 0
        elif m.group(2):
            params, final = m.group(1), m.group(2)
            n = int(params) if params.isdigit() else 1
            if final == "G":
                col = max(0, n - 1)
            elif final == "C":
                col += n
        elif tok.startswith("\x1b"):
            continue
        else:
            while len(line) < col:
                line.append(" ")
            if col < len(line):
                line[col] = tok
            else:
                line.append(tok)
            col += 1
    lines.append("".join(line).rstrip())
    return "\n".join(lines)


def main():
    argv = sys.argv[1:]
    if "--" not in argv:
        sys.exit(__doc__)
    split = argv.index("--")
    opts, command = argv[:split], argv[split + 1:]
    parser = argparse.ArgumentParser()
    parser.add_argument("--transcript", required=True)
    parser.add_argument("--timeout", type=float, default=60.0)
    parser.add_argument("--cols", type=int, default=120)
    parser.add_argument("--rows", type=int, default=40)
    parser.add_argument("--expect", action="append", default=[])
    parser.add_argument("--send", action="append", default=[])
    args = parser.parse_args(opts)
    if len(args.expect) != len(args.send) or not command:
        sys.exit("give one --send for each --expect, and a command after --")
    steps = [(re.compile(e), codecs.decode(s, "unicode_escape").encode("latin-1"))
             for e, s in zip(args.expect, args.send)]

    pid, fd = pty.fork()
    if pid == 0:
        os.execvp(command[0], command)
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", args.rows, args.cols, 0, 0))

    raw = bytearray()
    text_parts = []
    since_step = bytearray()
    step = 0
    deadline = time.time() + args.timeout
    exited = False
    status = None
    while time.time() < deadline:
        ready, _, _ = select.select([fd], [], [], 0.2)
        if ready:
            try:
                chunk = os.read(fd, 65536)
            except OSError:
                chunk = b""
            if not chunk:
                break
            raw.extend(chunk)
            since_step.extend(chunk)
            for query, answer in QUERIES:
                if query in chunk:
                    os.write(fd, answer)
        done, st = os.waitpid(pid, os.WNOHANG)
        if done:
            exited, status = True, st
            # drain what is left
            while True:
                ready, _, _ = select.select([fd], [], [], 0.2)
                if not ready:
                    break
                try:
                    chunk = os.read(fd, 65536)
                except OSError:
                    break
                if not chunk:
                    break
                raw.extend(chunk)
                since_step.extend(chunk)
            break
        if step < len(steps) and steps[step][0].search(strip(bytes(since_step))):
            time.sleep(0.7)
            text_parts.append(strip(bytes(since_step)))
            keys = steps[step][1]
            text_parts.append(f"\n[[pty-drive: sent {keys!r} after /{steps[step][0].pattern}/]]\n")
            since_step = bytearray()
            os.write(fd, keys)
            step += 1
    text_parts.append(strip(bytes(since_step)))
    if not exited:
        try:
            os.kill(pid, signal.SIGTERM)
            time.sleep(1.0)
            done, st = os.waitpid(pid, os.WNOHANG)
            if done:
                exited, status = True, st
        except ProcessLookupError:
            pass
        text_parts.append("\n[[pty-drive: timeout, sent SIGTERM]]\n")
    if exited and status is not None:
        text_parts.append(f"\n[[pty-drive: exit status {os.waitstatus_to_exitcode(status)}]]\n")
    text_parts.append(f"[[pty-drive: {step} of {len(steps)} steps taken]]\n")
    with open(args.transcript + ".raw", "wb") as f:
        f.write(bytes(raw))
    with open(args.transcript, "w", encoding="utf-8") as f:
        f.write("".join(text_parts))
    print(f"steps taken: {step} of {len(steps)}; transcript: {args.transcript}")


if __name__ == "__main__":
    main()
