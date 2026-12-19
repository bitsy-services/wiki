#!/usr/bin/env python3
"""Run a command and append it, its output and its exit code to a transcript.

Usage: python3 -I record.py <transcript> [--label TEXT] [--stdin TEXT] -- COMMAND [ARG]...

Runs COMMAND with stdout and stderr merged, prints the output, and appends
to <transcript>:

  ### <label>
  $ <the command, shell-quoted>
  <output, verbatim>
  [exit <code>]

so that a fact sheet can quote a command and its output from a file rather
than from memory. --stdin passes TEXT on standard input (Python escapes
allowed); without it standard input is empty (/dev/null).
"""
import codecs
import datetime
import shlex
import subprocess
import sys


def main():
    argv = sys.argv[1:]
    if "--" not in argv or len(argv) < 3:
        sys.exit(__doc__)
    split = argv.index("--")
    opts, command = argv[:split], argv[split + 1:]
    transcript = opts[0]
    label = None
    stdin_text = None
    rest = opts[1:]
    while rest:
        flag = rest.pop(0)
        if flag == "--label" and rest:
            label = rest.pop(0)
        elif flag == "--stdin" and rest:
            stdin_text = codecs.decode(rest.pop(0), "unicode_escape")
        else:
            sys.exit(f"unknown option {flag}\n\n{__doc__}")
    if stdin_text is None:
        result = subprocess.run(command, stdin=subprocess.DEVNULL,
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    else:
        result = subprocess.run(command, input=stdin_text.encode("utf-8"),
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    output = result.stdout.decode("utf-8", errors="replace")
    stamp = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    with open(transcript, "a", encoding="utf-8") as f:
        f.write(f"### {label or command[-1]} ({stamp})\n")
        f.write("$ " + shlex.join(command) + "\n")
        if stdin_text is not None:
            f.write(f"[stdin: {stdin_text!r}]\n")
        f.write(output)
        if output and not output.endswith("\n"):
            f.write("\n")
        f.write(f"[exit {result.returncode}]\n\n")
    sys.stdout.write(output)
    print(f"[exit {result.returncode}]")


if __name__ == "__main__":
    main()
