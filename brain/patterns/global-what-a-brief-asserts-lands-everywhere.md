---
name: global-what-a-brief-asserts-lands-everywhere
description: A fact or a rule written into a brief for parallel agents is applied by most of them as given; check facts against their sources and rules against the repo's rules before sending
metadata:
  type: feedback
---

Consolidates two observations of the same failure, one about facts and one
about rules.

- **2026-12-02, `cs/speculative-execution/`** (nine pages, one fix agent
  each). To keep the pages consistent, the fix brief carried a list of shared
  facts, each compressed from a fact-checker's evidence. Four were stated more
  broadly than their sources: earlier Whiskey Lake and Amber Lake steppings
  "still need the software fix" (true of Intel's 2026 table, not the 2024 one);
  FLOP's predictor sits "in the performance cores" (the paper separates core
  types on the M3 only); page-table isolation "stops Fallout's attacks" (only
  its store-buffer reads); "on AMD a faulting load forwards no data" (true of
  the Meltdown case only). Agents told to read the source themselves caught
  three; the fourth reached the pages and only the narrow re-check caught it.
- **2026-12-09, `ai/neuralese/`** (eleven pages, nine drafters). The drafting
  brief asked for "a link to the paper on first mention", echoing
  `content/wiki/ai/llm/CLAUDE.md` § Cite the source ("Name it at the claim it
  supports, with a link"). `.claude/rules/kit/wiki-linking.md` says the
  opposite: "A link in body text points to another page there, not to an
  external site." Four drafters followed the brief and put 71 paper links in
  body text; five followed the kit rule; three raised the conflict in their
  reports. The repair was mechanical, since every URL was already listed
  under Sources, but the section shipped its first draft inconsistent.

Hypothesis: an agent treats its brief as the most specific instruction it
has, so whatever the brief asserts outranks both the repo's rules and the
agent's own reading of a source. Condensing drops a fact's condition, and
paraphrasing drops a rule's context, the same drift as
[[global-numbers-beyond-their-sources]], one level up, where one error lands
on every page.

**How to apply:**

- Read the primary source before writing a fact into a brief, and carry its
  condition with it. In the neuralese session the brief's two load-bearing
  facts (AI 2027's dated notes, the 40-minute horizon) were checked before
  launch, and both held.
- Before writing a rule into a brief, grep `.claude/rules/` and the section's
  own `CLAUDE.md` for its subject, and cite the governing file instead of
  paraphrasing it. Where two of the repo's rules disagree, settle it before
  launch and say which wins.
- Tell the agents to report, not apply, a brief item their own source or rule
  contradicts.

**2026-12-18, `ai/mcp/`.** Cross-page fixes went into one decisions file that
all five fixers read, each decision citing the findings and evidence behind
it, with the instruction to report rather than apply a decision their own
check contradicted. The pages came out consistent, but one decision had
compressed a source: it put "marked Final on 13 September" where the source
gives 13 September as the merge date, and that reached two pages. The narrow
re-check caught it. Quote a decision's source words rather than paraphrase
them.

**2026-12-20, `gpu/`** (24 pages, nine drafters). Every specific fact in the
briefs went in under the heading "Recollections to check, not facts", and the
shared brief told drafters to report a contradiction rather than follow it.
At least ten recollections were wrong, and the drafters reported each one:
the Chrome article "From WebGL to WebGPU" is by François Beaufort, not
Brandon Jones; the 16-byte uniform array stride holds only without a WGSL
language feature; Naga reads Vulkan-style GLSL, not WebGL's; two-phase
occlusion culling is Aaltonen's, not Wihlidal's; `shader-f16` was in WebGPU's
first specification; Intel's subgroup widths vary by generation; WebGL has
timestamp queries and an asynchronous readback; Firefox reached all macOS
versions in 147. None reached a page as stated. Facts the integrator had
verified before launch (the Status sections) were written by the integrator
alone and only linked from the pages. The same channel worked mid-flight: a
lead passed from one drafter to another by message, marked "check rather
than adopt", came back confirmed with one correction ("draft" pull request).

Open: `llm/CLAUDE.md`'s "with a link" still contradicts the kit rule; the
neuralese section follows the kit (authors and year in the body, the link
under `## Sources`).
