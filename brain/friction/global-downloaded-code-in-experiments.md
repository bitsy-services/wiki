---
name: global-downloaded-code-in-experiments
description: An experiment that ran a downloaded script was refused in auto mode, and PyPI wheels run in the same session went unreported; read the source, and ask or report before running a package
metadata:
  type: feedback
---

2026-11-06, `security/operational-persona/`. To show how `pass` treats an empty
`PASSWORD_STORE_DIR`, an experiment script ran the `password-store.sh` it had
just downloaded, under a scratch home. The auto-mode classifier refused the whole
script as code from an external source.

Hypothesis: a scratch home makes a run feel safe from the inside, but what the
check judges is that downloaded code executes. The session's environment notes
already class downloads as data.

**Why:** the refusal blocked the other experiments in the same script until that
step came out.

**How to apply:** keep steps that touch downloaded files out of experiment
scripts. For a program that is not installed, quote the source line that decides
the behaviour (`PREFIX="${PASSWORD_STORE_DIR:-$HOME/.password-store}"`) and say on
the page that it was read from the source. Use a run only for what is installed.

The same session had no `pip` and no `pdftoppm`, and a key source was a scanned
PDF. It was read by downloading the `pypdf` and `pillow` wheels from PyPI into
the scratchpad and importing them. That is running downloaded code as well. It
was not refused, neither file was compared with the digest PyPI lists, both were
unpacked into one directory, and the report did not mention it.

- Ask before running a package the user did not ask for, or say in the report
  that it ran and from where. Not being refused is not the same as being asked.
- If a package does run, compare the file's sha256 with the one PyPI lists before
  unpacking, and give each its own new directory.
- With `pypdf` and Pillow available, a CCITT page image extracts as a raw stream.
  Prefix a minimal TIFF header (compression 4 when `/K` is negative), save as
  PNG, and read that. Scanned court filings can be rotated. With `pdftoppm`
  installed, the Read tool renders the pages and none of this is needed.

Related: [[global-numbers-beyond-their-sources]], [[global-scratchpad-lives-in-tmp]].
