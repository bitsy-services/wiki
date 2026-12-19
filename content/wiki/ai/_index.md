---
title: "AI"
weight: 15
bookCollapseSection: true
---

Techniques for getting more out of AI coding agents and large language models, and an account of what those models actually are. Most of the section is practitioner-facing — how to make a model running in a loop produce correct work reliably and economically — and the entries from neural networks onward go the other way, taking the machinery apart.

The section shares one running example: **using [Claude Code](/wiki/ai/context-engineering/claude-code) to write a page for this wiki.** It is a real agentic workload over artifacts in this repository, so each topic below can point at the same concrete task instead of inventing a fresh hypothetical.

- [Context engineering](/wiki/ai/context-engineering) — managing what the model sees: the context budget, curation, compaction, sub-agent isolation, and the pitfalls that cause wrong actions.
  - [Anatomy of a request](/wiki/ai/context-engineering/anatomy-of-a-request) — what the model actually receives: one flat token sequence, and who writes each part of it.
  - [Claude Code](/wiki/ai/context-engineering/claude-code) — those techniques applied end-to-end in a real harness; the section's worked example.
- [Prompt engineering](/wiki/ai/prompt-engineering) — wording the instructions the model receives.
- [LLM overused words](/wiki/ai/overused-words) — the *delve*/*tapestry* vocabulary, why preference training installs it, and what actually removes it.
- [LLM verbal tics](/wiki/ai/verbal-tics) — the same habit above the word: sentence patterns, paragraph shapes and reply openers that recur whatever the subject, and why each model has its own.
  - [Mitigating verbal tics](/wiki/ai/verbal-tics/mitigation) — the four places a tic can be intercepted, and why banning the phrase fails.
  - [Verbal tics by application](/wiki/ai/verbal-tics/by-application) — which of those a chat user, an integrator, an agent operator and a novelist can reach.
  - [Claude's verbal tics](/wiki/ai/verbal-tics/anthropic-claude) — an open list for one model family, each entry marked by how it is known.
- [Pastiche](/wiki/ai/pastiche) — writing in a named author's style, what actually transfers, and why the identifying features do not.
- [Prompt caching & cost](/wiki/ai/prompt-caching) — the token economics behind latency and spend.
- [Agentic workflows](/wiki/ai/agentic-workflows) — planning, tool use, delegation, and verification loops.
- [Loop engineering](/wiki/ai/loop-engineering) — writing the program that prompts the agent: what starts each run, what carries over between runs, and the check that replaces a person reading the output.
  - [The Ralph loop](/wiki/ai/loop-engineering/ralph-loop) — one prompt file fed to an agent by a shell loop, with a fresh context on every pass.
  - [Loops in Claude Code](/wiki/ai/loop-engineering/claude-code) — `/loop`, `/goal`, Stop hooks, routines and `claude -p`, sorted by what starts the next turn.
- [Agentic engineering](/wiki/ai/agentic-engineering) — the lifecycle around the loop: evaluation, observability, guardrails, and cost engineering.
- [Multiple Claude accounts](/wiki/ai/claude-accounts) — which Claude accounts to have, mapping each one to its directories, and switching between them.
- [AI plugins](/wiki/ai/plugins) — bundled extensions to an agentic harness: what they are, when to install one, and when to author your own.
  - [Using a Claude Code plugin](/wiki/ai/plugins/claude-code) — anatomy, install, context cost, and trust applied to Anthropic's harness.
  - [Authoring a plugin](/wiki/ai/plugins/authoring) — why packaging pays off even with one user, and the minimum scaffold to get started.
- [MCP](/wiki/ai/mcp) — the Model Context Protocol, through which an AI application connects its model to tool servers: what happens when a server is connected, who maintains the protocol, and where it stands.
  - [Using MCP servers in Claude Code](/wiki/ai/mcp/claude-code) — adding, approving, using and removing servers, and the pitfalls.
  - [MCP or a CLI?](/wiki/ai/mcp/mcp-or-cli) — when an agent should call a command-line tool instead of an MCP server, and the 2026 argument over it.
  - [Building an API for agents](/wiki/ai/mcp/api-for-agents) — the server's side: an API agents use well, and calling it from one's own agents.
- [Neural networks](/wiki/ai/neural-network) — the other direction, and the foundation of it: what a fitted model is made of, why each part is there, and how training fills in the blanks. Architecture-neutral.
- [Large language models](/wiki/ai/llm) — those parts arranged into a transformer: what a model actually is, from a token going in to a guess coming out, plus how it was trained and what it costs to run.
- [Neuralese](/wiki/ai/neuralese) — reasoning carried in vectors instead of written tokens: why a model would do it, the mechanisms that do it, what has been measured, and what it would cost the people who oversee the model.
- [Model builders](/wiki/ai/models) — who actually trains these models: the eight labs at the frontier, how their families are named and tiered, and what each one does and does not disclose about how its models are built.
