# 006 — Make the acronym check see acronyms joined to digits

- **Priority:** P2 (the gate misses a class of unexpanded acronyms; a reviewer, not the gate, found it)
- **Status:** open

## Problem

`scripts/check-content.py` finds acronyms with `ACRONYM_RE`,
`\b([A-Z][A-Z0-9]{1,5})(?:es|s)?\b`. A registered acronym written straight
against digits or lower-case letters is one longer word, so the pattern never
matches it and the page passes without the expansion the rule requires. On
2026-12-02 the `wiki-reviewer` found two cases in the speculative execution
section, both since rewritten:

- `SPEC2017` in `transient-execution/meltdown-type-attacks.md` (SPEC is
  registered as "Standard Performance Evaluation Corporation"); the word is
  eight characters, past the pattern's six.
- `SPECint-rate` in `transient-execution/mitigations.md`; the lower-case run
  after `SPEC` keeps the word boundary from falling where the pattern needs it.

Other spellings of the same shape are likely elsewhere (`SPEC2006`,
`SPECint`), and benchmark, product and standard names are where they occur.

## Proposed fix

1. In the acronym pass, also look for each registered acronym at the start of a
   longer token: a registered `ACRONYM` followed directly by digits or
   lower-case letters (`SPEC2017`, `SPECint`). Treat a hit as a use of that
   acronym, so the existing binding rule applies (expansion within the window,
   or a link label).
2. Run `scripts/check.sh` over the wiki and fix what it reports: expand the
   acronym nearby, or register the joined token as exempt where it is a proper
   noun that readers search for as written.
3. Hand-pick one known-bad case and confirm the check fails on it before
   calling the gap closed (per `patterns/project-green-check-says-nothing-about-content.md`).

## Files

- `scripts/check-content.py`
- whatever pages the extended check reports

## Verification

- `scripts/check.sh` is green.
- Temporarily writing `SPEC2017` with no expansion on a page that does not
  otherwise expand SPEC makes `scripts/check.sh` fail.
