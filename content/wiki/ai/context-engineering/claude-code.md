---
title: "Claude Code"
weight: 10
---

[Context engineering](/wiki/ai/context-engineering) is a discipline; Claude Code is a harness that implements it. This page works one real task end to end — **asking Claude Code to write a page for this wiki** — with every principle from the parent page operating on artifacts checked into this repository. The same task is the running example reused across the rest of the [AI section](/wiki/ai): when another page needs "a concrete agentic workload," it means this one.

## The model is the small part

A source-level analysis of Claude Code (≈512K lines, ~1,900 files) found that only **1.6% of the codebase is AI decision logic; the other 98.4% is deterministic infrastructure** — permission gates, the context-management pipeline, tool routing, session persistence, and recovery. The agent loop itself is a plain reason–act–observe `while` loop. Almost everything that determines whether the wiki page comes out well is *plumbing around the model*, and most of that plumbing is the context engineering this section is about. The lever that moves is therefore configuration — which tokens are present on a turn and which never enter — rather than a more forceful rewording of the request.

## The task, step by step

Type *"write a wiki page on X"* as the first message and a specific chain fires, each step a context-engineering decision:

1. **Intent is resolved from durable instructions, not guessed.** A project rule (`.claude/rules/kit/wiki-workflow.md`) says to treat a first message as a page-creation request. That rule is in the window before the request is, so the agent acts on a convention instead of re-deriving it — durable context doing its job.
2. **Explore before drafting.** The agent reads two or three sibling pages and the rules files to learn the house format. This is [just-in-time retrieval](/wiki/ai/context-engineering#just-in-time-retrieval): the repository is external memory, and only the pages relevant to *this* page are pulled in, not a dump of `content/`.
3. **Plan, then write.** A short plan (sections, path, frontmatter) precedes the draft. Separating exploration from execution keeps the draft from solving the wrong problem and gives compaction something concrete to preserve.
4. **Write to disk early.** The draft becomes a file as soon as it exists, not a long message held in conversation — because the conversation is the volatile part (see compaction below).
5. **Verify against the environment.** [Hugo](/wiki/web/hugo) builds the site. A bad [shortcode](/wiki/web/hugo/shortcodes) or malformed frontmatter fails the build; that failure is ground truth, the way a failing test is in [agentic workflows](/wiki/ai/agentic-workflows#verification-loops). A [dead internal link](/wiki/web/hugo/internal-links) does not, which is why the gate is a script rather than the build alone.

## Durable instructions: CLAUDE.md and rules

The highest-leverage context is the [right-altitude instruction](/wiki/ai/context-engineering#right-altitude-instructions) — small, and applied on every turn. Claude Code loads it from a four-level cascade, managed → user → project (`CLAUDE.md`) → local, and delivers it as *user* context rather than a hard [system prompt](/wiki/ai/context-engineering/anatomy-of-a-request): compliance is probabilistic, which is why emphatic phrasing ("IMPORTANT", "YOU MUST") measurably raises adherence instead of being redundant.

This repository is a live specimen. `CLAUDE.md` carries build commands and structure; `.claude/rules/kit/wiki-content.md` says *"Start a page body with `##` sections, never a `# H1`."* That rule is at the right altitude: specific enough to change the output (this page starts at `##` because of it), general enough to apply to every page. Anthropic's guide supplies the pruning test — for each line, *"would removing this cause a mistake?"* — and a `CLAUDE.md` that fails it does not fail loudly. It dilutes attention across more lines until the agent silently drops the one rule that was doing work.

## Pick the cheapest mechanism that works

`CLAUDE.md` is loaded *every* session, so each line in it is paid for on every turn of every session, whether or not that session touches what it covers. Knowledge needed only sometimes — how to write a Solidity example, say — belongs in a [skill](/wiki/ai/context-engineering#just-in-time-retrieval) that loads on demand, not in the always-on file. The extension mechanisms stratify by exactly this context cost:

- **Hooks** — zero context cost; deterministic scripts the harness runs, not text the model reads. Use them for anything that must happen every time without exception (a lint-on-save, a block on writing outside `content/`). A `Stop` hook can also refuse to let the turn end and hand the agent a reason to keep going. This repository's Stop hook runs the site's checks that way, which makes it a small [outer loop](/wiki/ai/loop-engineering/claude-code#the-stop-hook-the-loop-that-starts-when-claude-stops).
- **Skills** — low cost; a folder of instructions loaded only when relevant. A "draft a wiki page" skill lives here.
- **Plugins / [MCP](/wiki/ai/mcp)** — low cost until a tool is used; each server's tool names and instructions are present every turn, and a tool's full schema joins the window when Claude looks it up through [tool search](/wiki/ai/mcp/claude-code#keep-the-context-cost-down). With tool search off, every schema is present every turn whether called or not, and so is any set to load up front.

Encoding a constraint as a hook before a rule, and a rule before a tool, walks that list from zero cost upward — the same order as strongest-enforcement-first, since a hook cannot be talked out of running.

## Subagents keep the drafting window clean

"Read every existing AI page and all the rules files and extract the house style" is a wide read that would pour a dozen file bodies into the window the draft has to be written in. Delegated to a subagent ([sub-agent isolation](/wiki/ai/context-engineering#sub-agent-context-isolation)), that fan-out happens in a separate context and only a synthesized summary returns — Anthropic reports such returns landing around **1,000–2,000 tokens** versus the tens of thousands the raw reads would cost. The parent keeps the conclusion, not the dump, and starts drafting with a clean budget. The [agentic-workflows](/wiki/ai/agentic-workflows#sub-agent-delegation) rule applies: delegate breadth (a style sweep), keep depth (the actual drafting, which needs the accumulated decisions) in the main agent.

## Memory is structured note-taking with a garbage collector

Anthropic's context-engineering guidance names *structured note-taking* — an external memory file the agent maintains across sessions — as a core long-horizon technique. This repo implements it and goes further: `brain/`, a folder at the repository root, holds a `MEMORY.md` index plus individual fact files; `CLAUDE.md` imports the index, so every session starts with it, and `.claude/rules/kit/self-improvement.md` runs the files through a generational collector — raw friction observations (Gen 0) consolidate into patterns (Gen 1) and, once stable, are promoted to checked-in rules (Gen 2). A decision about wiki conventions written into `brain/` outlives the session; the same decision mentioned only in chat is a conversational aside that [compaction](/wiki/ai/context-engineering#compaction-and-summarization) discards without saying so.

## Compaction will eat your draft

Claude Code does not wait for the context limit and then truncate. It runs a graduated pipeline — budget reduction, snipping, microcompaction, context collapse, and finally auto-compaction — degrading lazily as the window fills. Every stage is lossy by design. Step 4 above exists because of that: a half-finished page living only as conversation can be summarized down to "drafted a page about X", and its prose is then gone. Mitigations, all instances of the parent page's rules:

- **Externalize the artifact.** Write the page to a file early; the file is outside the window and survives every compaction stage.
- **Front-load conclusions.** State "the page uses sections A/B/C because the sibling pages do" explicitly, so the summarizer keeps a decision rather than reconstructing it.
- **`/clear` between unrelated pages.** Drafting a DeFi page and an AI page in one session is the kitchen-sink failure: each pollutes the other's window for no benefit. One page, one clean context.

## Verify the build, not your memory of it

Claude Code's own guidance calls a verification mechanism *the single highest-leverage thing you can configure*. For this wiki the mechanism costs nothing to build: `hugo` either compiles the site or it does not. Two habits from [tool-result hygiene](/wiki/ai/context-engineering#tool-result-hygiene) sharpen it:

- **Don't re-read the file you just wrote to "check it."** The write either succeeded or errored; re-reading only duplicates the page in the window and teaches you nothing the build will not.
- **Run the build instead.** It is the environmental ground truth; the agent's recollection of what it wrote is not.

## Pitfalls, by severity

Ordered worst-first — the early items publish wrong content; the later ones only waste budget.

1. **Context poisoning.** The agent invents a Hugo frontmatter key or a shortcode that does not exist, writes it into the page, and — attending to its own prior output as fact — builds the rest of the page around it. Worse on a wiki: a fabricated "further reading" URL or a misattributed research claim looks authoritative and ships. The most dangerous failure because the output is confidently wrong. Mitigation: verify external facts and references against the source before they enter the page, and let the `hugo` build catch invented syntax.
2. **Stale context.** A rule or sibling page is read, then changed (by you, or by the agent earlier in the session), and a later step drafts against the version that no longer exists — a page written to a convention that was just revised. Mitigation: re-read after external changes; trust the harness's file-state tracking over a remembered snapshot.
3. **Over-stuffed durable context.** A `CLAUDE.md` or rules set grown long enough that the wiki-formatting rule is diluted and the agent reintroduces an `# H1`. Pervasive because instruction files only accrete. Mitigation: apply the pruning test on every edit; move sometimes-knowledge to skills.
4. **Unscoped exploration.** "Investigate the wiki before writing" with no scope reads hundreds of pages, fills the window, and starves the draft. The least severe — the page can still be correct — but the most common. Mitigation: scope the read to siblings, or delegate the sweep to a subagent so only the conclusion returns.

## Practical checklist

- Let durable rules resolve intent; don't restate conventions the rules already encode.
- Explore siblings just-in-time; never preload `content/` to "have context."
- Delegate the style sweep to a subagent; keep drafting in the main window.
- Write the draft to disk early — the file survives compaction; the conversation does not.
- Encode constraints cheapest-context-first: hook, then rule, then tool.
- Keep `CLAUDE.md` and rules at the right altitude; run the pruning test on every line.
- Put decisions that must outlive the session in the repository's memory folder (`brain/` here), not in chat.
- Verify with `hugo`; don't re-read the file you just wrote.
- One page per session context; `/clear` before the next.

## Related

- [Context engineering](/wiki/ai/context-engineering) — the discipline this page makes concrete; the budget, curation, compaction, and pitfalls in the abstract.
- [Agentic workflows](/wiki/ai/agentic-workflows) — the explore–plan–implement–verify loop and sub-agent delegation that the wiki task instantiates.
- [Loops in Claude Code](/wiki/ai/loop-engineering/claude-code) — the same harness started by something other than a person: `/loop`, `/goal`, Stop hooks, routines and `claude -p`.
- [Prompt engineering](/wiki/ai/prompt-engineering) — wording the rules and the page request that this harness then routes.
- [Prompt caching & cost](/wiki/ai/prompt-caching) — why keeping `CLAUDE.md` and tool schemas stable at the front of the window is also what makes the session cheap.
- [Switch between Claude accounts](/wiki/ai/claude-accounts/switching) — running work and personal accounts side by side, and switching between them.

## Further reading

- Anthropic, [Best practices for Claude Code](https://www.anthropic.com/engineering/claude-code-best-practices)
- Anthropic, [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- Liu, Zhao, Shang & Shen, [Dive into Claude Code: The Design Space of Today's and Future AI Agent Systems](https://arxiv.org/abs/2604.14228) (arXiv:2604.14228)
- Anthropic, [Claude Code memory (CLAUDE.md)](https://code.claude.com/docs/en/memory) and [Subagents](https://code.claude.com/docs/en/sub-agents)
- Anthropic, [Extend Claude Code](https://code.claude.com/docs/en/features-overview), with its table of each extension's context cost, and [Connect Claude Code to tools via MCP](https://code.claude.com/docs/en/mcp)
