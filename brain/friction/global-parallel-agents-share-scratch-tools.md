---
name: global-parallel-agents-share-scratch-tools
description: A drafting agent overwrote the integrator's PDF extractor in a shared scratchpad tools folder; give each agent its own folder for scripts
metadata:
  type: feedback
---

2026-12-02, research for `cs/speculative-execution/`. Nine drafting agents
worked in one scratchpad. One of them wrote its own `pdftext.py` over the
integrator's in the shared `tools/` folder: a simpler extractor without LZW,
ASCII85, `/Differences` encodings or Form XObjects. Nothing failed loudly; the
swap surfaced only when the integrator went to hand the tool to the
fact-checkers, and the original was recovered from the session transcript.

Hypothesis: a folder named `tools/` in a shared scratchpad reads as everyone's
workspace, and an agent writing a script there does not check whether a file
of that name exists.

**How to apply:** keep tools meant for agents in a folder of their own, and
say in every brief that agents must not write there. Give each agent its own
folder for its scripts, named after its task. The later briefs of the same
session did both, and nothing else was overwritten.

Related: [[global-scratchpad-lives-in-tmp]].
