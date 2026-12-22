---
name: global-verifier-applies-its-own-fixes
description: Resuming a fact-checker to apply its own findings keeps evidence and edit in one context; review the fixed prose for density, re-check only the logged sentences, and have agents write long reports to files
metadata:
  type: feedback
---

2026-12-20, `gpu/` (24 pages). The first fact-check report was applied by the
integrator: 18 findings, about 20 edits, all of the evidence re-read from the
report into the integrator's context. For the other eight, the integrator
resumed the fact-checker (SendMessage to its id) with "apply your findings
yourself", rules for code changes, and a log of every changed sentence. The
checker still held its sources and probes, so its fixes carried the evidence
across without a handoff, and the integrator's context took a 200-word
summary instead of a 3,000-word report.

Three things the fixes then needed:

- **A rules review after the fact-check fixes, not before.** Fixes add
  conditions and glosses, and the reviewers found many sentences they had
  made too dense to read aloud, and one fix that had put back a claim no run
  supported.
- **Cross-page topics named in the prompt.** The reviewers and re-checkers
  that were given a list of facts stated on several pages (how subgroups
  execute, the multi-draw fallback, timestamp rounding, Three.js's limits)
  found the contradictions between pages; nothing else did.
- **A narrow re-check of the logged sentences only**, one round with a
  stopping rule: on 24 pages, 31 of 521 fix-written sentences failed, most
  of them research figures that a fix had restated from a paper's abstract
  rather than its tables.

**Recurrence, 2026-12-21 (`microsoft/wsl/`).** Two checkers with overlapping
scopes, resumed to fix their own findings in disjoint files, worked well,
but they had reached opposite verdicts on one shared inference (whether
Chrome would need flags for the Dozen driver) and each applied its own:
certain on one page, hedged three times on the other. The rules review
caught it. When two checkers' scopes share a fact, reconcile their verdicts
before resuming them to fix, or give the fact one owner.

**How to apply:** resume the checker to fix its own findings, with a change
log it must keep. Ask every reviewer and checker to write its full report to
a file and return a summary, so fixers can be launched on the file and the
integrator's context is spent on decisions. Order: fact-check and fix, rules
review and fix, narrow re-check of the logs, then land.

Related: [[global-what-a-brief-asserts-lands-everywhere]],
[[global-numbers-beyond-their-sources]].
