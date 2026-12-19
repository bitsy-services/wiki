# 007 — Stop external link labels from exempting acronyms

- **Priority:** P2 (the gate passes a page whose acronym is never expanded; a drafter, not the gate, found it)
- **Status:** open

## Problem

`scripts/check-content.py` treats an acronym as defined for the whole page if
it appears in the label of any Markdown link (`linked.update(...)` over
`LINK_LABEL_RE`). The rule in `.claude/rules/wiki-content.md` is narrower: an
acronym may be linked "to the page that expands it", which is an internal
page. `LINK_LABEL_RE` captures the label of every link, external ones
included, so a source title in `## Sources` exempts the acronym everywhere
on the page.

On 2026-12-18, while the `ai/mcp/` section was drafted, a drafter noticed
that the source title "2025: The year in LLMs" would exempt `LLM` on its
page. Reproduced on a scratch copy the same day: a page whose body says "An
LLM reads every tool result as text" and whose `## Sources` lists Simon
Willison's "[2025: The year in LLMs](https://simonwillison.net/2025/Dec/31/the-year-in-llms/)"
passes; the same page without that line fails with "'LLM' is never bound to
its expansion on this page".

## Proposed fix

1. Capture the link target along with the label, and add an acronym to
   `linked` only when the target is an internal page (`/wiki/...`), ideally
   only when that page itself binds the acronym.
2. Run `scripts/check.sh` over the wiki and fix what it reports: expand the
   acronym beside its first use, or link that use to the page that defines it.
3. Run the failure case above before calling the gap closed (per
   `brain/patterns/project-green-check-says-nothing-about-content.md`).

## Files

- `scripts/check-content.py`
- whatever pages the narrowed check reports

## Verification

- `scripts/check.sh` is green.
- The reproduction page above, which never expands LLM but cites a source
  titled "2025: The year in LLMs", fails the check; linking the first use of
  LLM to `/wiki/ai/llm` makes it pass.
