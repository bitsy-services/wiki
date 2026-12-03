---
name: global-shared-facts-in-briefs
description: A fact written into a brief that several agents follow is applied verbatim by most of them; four shared facts in one session were broader than their sources
metadata:
  type: feedback
---

2026-12-02, `cs/speculative-execution/` (nine pages, one fix agent each). To
keep the pages consistent, the fix brief carried a list of shared facts, each
compressed from a fact-checker's evidence. Four were stated more broadly than
their sources:

- "Earlier steppings sold under the Whiskey Lake and Amber Lake names still
  need the software fix": true of Intel's 2026 affected-processor table, not
  of the 2024 one a fix agent checked.
- FLOP's load value predictor sits "in the performance cores" of the M3, M4
  and A17 Pro: the paper separates core types on the M3 only.
- Page-table isolation "stops Fallout's attacks": only its store-buffer
  reads; Fallout's Data Bounce breaks KASLR with isolation on.
- "On AMD a faulting load forwards no data": true of the Meltdown case only;
  AMD's own bulletin for CVE-2020-12965 describes faulting non-canonical loads
  that do.

Fix agents caught the first three because their brief told them to read the
source themselves. The fourth reached the pages, and only the narrow re-check
of the fixed sentences caught it.

Hypothesis: condensing evidence into a crisp shared fact drops its condition,
the drift recorded in [[global-numbers-beyond-their-sources]], one level up,
where a single error lands on every page that states the fact.

**How to apply:** read the primary source before writing a fact into a brief
that several agents will follow, and carry its condition with it. Tell the
agents to report, not apply, a shared fact their own source contradicts.
