---
title: "MCP or a CLI?"
weight: 20
---

For a coding agent with a shell, reaching a service whose command-line tool (CLI) the model already knows, such as `gh` or `aws`, use the CLI. Use a [Model Context Protocol (MCP)](/wiki/ai/mcp) server when the agent has no shell, when each user should sign in as themselves, or when an organisation must control and log what agents reach. The "MCP is dead" claim of early 2026 was about coding agents with a shell; both agents it cited have since added MCP, with tools loaded on demand and called from code, answering the critics' context and composition arguments.

## Who said MCP is dead

Eric Holmes, an infrastructure engineer, posted "MCP is dead. Long live the CLI" on 28 February 2026: "MCP is already dying. … OpenClaw doesn’t support it. Pi doesn’t support it." OpenClaw is the open-source personal agent Peter Steinberger made; Pi, the coding agent Mario Zechner wrote. Holmes kept one exception: "If a tool genuinely has no CLI equivalent, MCP might be the right call."

Steinberger had already told Lex Fridman's podcast, in an episode published 12 February, "Every MCP would be better as a CLI". Armin Ronacher (the creator of Flask), Zechner and Simon Willison had made the case in 2025.

## The case against MCP

**Context.** [Tool definitions](/wiki/ai/context-engineering/anatomy-of-a-request#tool-definitions) that an agent loads up front go out with every request, used or not, and take [tokens](/wiki/ai/llm/tokenization) from the model's [context window](/wiki/ai/context-engineering#the-context-budget), the text it works from. Zechner counted in November 2025: "Playwright MCP has 21 tools using 13.7k tokens (6.8% of Claude's context)." His own scripts' README, for the four operations he needed, was 225 tokens.

**Training.** Holmes: models were "trained on millions of man pages". Anthropic, where MCP was created, draws the same conclusion in its best-practices guide for [Claude Code](/wiki/ai/context-engineering/claude-code): "If that system has a CLI, that's usually the easiest way in." … "For a CLI it hasn't seen before, pointing it at `--help` is enough." … "For systems without a CLI, there's MCP." Ronacher's caveat (August 2025): CLI failures get "particularly frustrating when your tool is absolutely not in the training set and uses unknown syntax".

**Composition.** Holmes: "CLIs compose. I can pipe through jq, chain with grep, redirect to files." Zechner: "Results returned by an MCP server have to go through the agent's context to be persisted to disk or combined with other results." The next day Holmes singled out composition: "The other arguments in the post are debatable, but not that one."

**Reliability.** ScaleKit's figure, CLI "100% reliable versus MCP’s 72%" (11 March 2026), is 7 failed MCP runs of 25, on five read-only GitHub tasks with Claude Sonnet 4, each "a TCP-level timeout" to GitHub's remote MCP server. ScaleKit sells MCP authorization and gateway products; its benchmark README reports a run with no failures on either side. Zechner's benchmark in Claude Code (August 2025) ran one tool built both ways, 30 times each, and found "MCP vs CLI truly is a wash".

**Browser automation.** Since January 2026 Microsoft's Playwright MCP README has pointed coding-agent users to its CLI with [skills](/wiki/ai/context-engineering#just-in-time-retrieval), instruction files the agent loads when a task needs them, because CLI invocations "avoid loading large tool schemas and verbose accessibility trees into the model context". It keeps MCP where "maintaining continuous browser context outweighs token cost concerns".

## The case for MCP

**Reach.** Claude's custom connectors are remote MCP servers, called "from Anthropic's cloud infrastructure, rather than from your local device" in every Claude app, mobile included. Allen Hutchison, maintainer of a Google Workspace MCP server, answered Holmes on 14 March: "not every agent has a shell."

**Each user's own sign-in.** Zechner granted on 23 February: "MCP solves the problem of both auth and hiding auth from the model". In a Claude organization each member connects separately, so Claude reaches only what that user can, unless the connector uses a shared credential such as an API key. Charles Chen (14 March) on a departing engineer: "Revoke their OAuth token and access to the MCP server; they never had access to other keys and secrets to start with."

**Control and audit.** A Claude Code administrator "can restrict which servers run in your organization", and with OpenTelemetry export Claude Code can record "which MCP servers and tools users invoke".

**Security.** Willison, won back by the [stateless revision](/wiki/ai/mcp#who-maintains-it-and-what-changed) in July 2026: "Giving an agent a shell environment with the ability to access the internet is fraught with risk" … "MCP tools are easier to audit and control, and simple enough that smaller models that run on a laptop can still drive them reasonably well."

**Measured performance.** Scale Labs, part of Scale AI, ran 50 long-horizon tasks in two synthetic enterprise environments, with CLI commands generated from the MCP tool schemas and a model grading runs against human-written rubrics. Its finding (July 2026): "CLI is not a better tool interface than MCP by default." The CLI helped weaker models on retrieval-heavy tasks; "Opus 4.8 and GPT-5.5 perform similarly across all of our interface setups"; CLI runs took 20 to 40% longer, partly from finding commands through `--help`. Per solved task, Opus 4.8 on Claude Code cost less over MCP ($18.9 against $25.1); GPT-5.5 on OpenAI's Agents SDK, over the CLI.

**The maintainers' view.** David Soria Parra, MCP's co-creator and a lead maintainer, at AI Engineer Europe on 10 April 2026: CLIs are "particularly good when you have a local agent where you can assume a sandbox"; without one, or for "authorization, governance, policies", MCP is "yet another tool in the toolbox".

## What changed in 2026

**Agents stopped loading every tool.** Anthropic's tool search, on its API since November 2025, lets the model look tools up; in Anthropic's example, context used fell from about 77,000 tokens to 8,700, counting the tools it found. Claude Code made it a default in January 2026, deferring MCP tools whenever their descriptions passed 10% of the context window, and its documentation has said since March 2026 that every MCP tool is deferred by default ([details](/wiki/ai/mcp/claude-code#keep-the-context-cost-down)). Its cost guide still calls CLIs "more context-efficient than MCP servers because they don't add any per-tool listing".

**Code instead of tool calls.** Cloudflare's Code Mode (September 2025) and Anthropic's "Code execution with MCP" (November 2025) have the model write code that calls MCP tools in a sandbox, so results can be filtered before the model reads them. Cloudflare's MCP server for its whole API (February 2026) has two tools at about 1,000 tokens, against over a million without Code Mode. Cloudflare sells the sandbox.

**The sides converged.** Holmes, the next day on Hacker News: "The article title and content is intentionally provocative." … "I totally get there’s a space where MCP probably does actually make sense." OpenClaw began running MCP servers from plugin bundles on 17 March, and Pi, whose author had written that "pi does not and will not support MCP", added it on 29 September; both now offer MCP tools through tool search or code. Ronacher saw no reversal of his 2025 case for CLIs: the MCP ecosystem "picked up on exactly what we pointed out a year ago works: code."

**Skills over MCP.** MCP servers can now ship skills: the proposal defining the protocol's skills extension, merged on 13 September 2026, is Final; VS Code 1.147 loaded them by default from 18 November after asking once per server, and Claude Code added them in a public beta on 24 November.

[Status](/wiki/ai/mcp#status) has what is current.

## Which to use

| Situation | Use | Why |
| --- | --- | --- |
| Coding agent with a shell; a CLI the model knows | The CLI | No definitions to load; output filtered with `jq` first |
| A CLI new to the model, such as [your own](/wiki/ai/mcp/api-for-agents) | The CLI, with examples in its `--help`, or a skill | Anthropic: `--help` is enough; Scale Labs: compare cost on your harness |
| No CLI | An MCP server | Holmes and Anthropic agree |
| Inside claude.ai, Claude's mobile apps or ChatGPT | A remote MCP server | Each accepts custom remote MCP servers; ChatGPT's limits under [Status](/wiki/ai/mcp#status) |
| Each user acts as themselves | A remote server with per-user OAuth | One revoked token ends one user's access |
| Allowlisting and logging agent access | MCP, managed centrally | Claude Code restricts servers and records tool use |
| Sensitive applications, or a small model | MCP tools, not a shell with internet | Easier to audit and control (Willison) |

The two combine by job: a CLI and a skill for local tools on a developer's machine, remote MCP servers for services each user signs in to. Do not give an agent both for the same operations: in Scale Labs' runs, models given both "almost always fell back to MCP and barely touched the CLI". The study's most reliable setup for a handful of models split one service on purpose: bulk search and listing through the CLI, targeted reads and writes through MCP.

## Related

- [MCP](/wiki/ai/mcp): what the protocol is, and its dated status.
- [Using MCP servers in Claude Code](/wiki/ai/mcp/claude-code): adding, using and managing servers, tool search included.
- [Building an API for agents](/wiki/ai/mcp/api-for-agents): designing the CLI or server an agent calls.
- [Anatomy of a request](/wiki/ai/context-engineering/anatomy-of-a-request): where tool definitions sit in what the model reads.
- [Context engineering](/wiki/ai/context-engineering): the budget that tool definitions and results are paid from.
- [Using a Claude Code plugin](/wiki/ai/plugins/claude-code): plugins that bundle MCP servers and skills.

## Sources

- Eric Holmes, [MCP is dead. Long live the CLI](https://ejholmes.github.io/2026/02/28/mcp-is-dead-long-live-the-cli.html), 28 February 2026; his comments of 1 March 2026 in the Hacker News thread [When does MCP make sense vs CLI?](https://news.ycombinator.com/item?id=47208398): [intentionally provocative](https://news.ycombinator.com/item?id=47209690) and [composition of tools](https://news.ycombinator.com/item?id=47210341).
- Lex Fridman Podcast #491, [Peter Steinberger transcript](https://lexfridman.com/peter-steinberger-transcript), 12 February 2026.
- Armin Ronacher, [Tools: Code Is All You Need](https://lucumr.pocoo.org/2025/7/3/tools/), 3 July 2025; [Your MCP Doesn't Need 30 Tools: It Needs Code](https://lucumr.pocoo.org/2025/8/18/code-mcps/), 18 August 2025; [What is Codemode](https://lucumr.pocoo.org/2026/10/6/codemode/), 6 October 2026.
- Mario Zechner, [MCP vs CLI: Benchmarking Tools for Coding Agents](https://mariozechner.at/posts/2025-08-15-mcp-vs-cli/), 15 August 2025; [What if you don't need MCP at all?](https://mariozechner.at/posts/2025-11-02-what-if-you-dont-need-mcp/), 2 November 2025; [What I learned building an opinionated and minimal coding agent](https://mariozechner.at/posts/2025-11-30-pi-coding-agent/), 30 November 2025; [reply on X](https://x.com/badlogicgames/status/2026047769644052564), 23 February 2026.
- Simon Willison, [link post on too many MCP servers](https://simonwillison.net/2025/Aug/22/too-many-mcps/), 22 August 2025; [2025: The year in LLMs](https://simonwillison.net/2025/Dec/31/the-year-in-llms/), 31 December 2025; [Stateless MCP has recaptured my interest](https://simonwillison.net/2026/Jul/31/stateless-mcp/), 31 July 2026.
- Ravi Madabhushi, ScaleKit, [MCP is up to 32× more expensive than CLI. Here's why we still use it.](https://www.scalekit.com/blog/mcp-vs-cli-use), 11 March 2026; ScaleKit, [mcp-vs-cli-benchmark README](https://github.com/scalekit-inc/mcp-vs-cli-benchmark), fetched 18 December 2026.
- Microsoft, [Playwright MCP README](https://github.com/microsoft/playwright-mcp), section "Playwright MCP vs Playwright CLI", added 26 January 2026.
- Anthropic, Claude Code documentation, fetched 18 December 2026: [Best practices](https://code.claude.com/docs/en/best-practices), [Features overview](https://code.claude.com/docs/en/features-overview), [Reduce costs](https://code.claude.com/docs/en/costs), [MCP](https://code.claude.com/docs/en/mcp), [Control MCP server access for your organization](https://code.claude.com/docs/en/managed-mcp); the MCP page as archived on [10 March 2026](https://web.archive.org/web/20260310185158/https://code.claude.com/docs/en/mcp) and [12 March 2026](https://web.archive.org/web/20260312155344/https://code.claude.com/docs/en/mcp); [changelog](https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md), version 2.1.7, 13 January 2026.
- Anthropic, [Introducing the Model Context Protocol](https://www.anthropic.com/news/model-context-protocol), 25 November 2024; [Code execution with MCP](https://www.anthropic.com/engineering/code-execution-with-mcp), 4 November 2025; [Introducing advanced tool use on the Claude Developer Platform](https://www.anthropic.com/engineering/advanced-tool-use), 24 November 2025; [MCP servers can now ship skills, run tasks, and more with Claude](https://claude.com/resources/articles/skills-over-mcp-tasks-and-more), 24 November 2026.
- Claude Help Center, [Get started with custom connectors using remote MCP](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), fetched 18 December 2026.
- OpenAI Help Center, [Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt), fetched 18 December 2026.
- Allen Hutchison, [MCP Isn't Dead You Just Aren't the Target Audience](https://allen.hutchison.org/2026/03/14/mcp-isnt-dead-you-just-arent-the-target-audience/), 14 March 2026.
- Charles Chen, [MCP is Dead; Long Live MCP!](https://chrlschn.dev/blog/2026/03/mcp-is-dead-long-live-mcp/), 14 March 2026.
- Scale Labs, [MCP vs. CLI: Does an AI Agent's Tool Interface Still Matter?](https://labs.scale.com/blog/mcp-vs-cli), page dated 7/8/2026.
- David Soria Parra, [The Future of MCP](https://ai.engineer/talks/v3Fr2JR47KA-future-of-mcp), keynote at AI Engineer Europe, 10 April 2026 (conference transcript).
- Kenton Varda and Sunil Pai, Cloudflare, [Code Mode: the better way to use MCP](https://blog.cloudflare.com/code-mode/), 26 September 2025; Matt Carey, Cloudflare, [Code Mode: give agents an entire API in 1,000 tokens](https://blog.cloudflare.com/code-mode-mcp/), 20 February 2026.
- Model Context Protocol, [Skills Over MCP working group](https://modelcontextprotocol.io/community/working-groups/skills-over-mcp), fetched 18 December 2026; David Soria Parra and Den Delimarsky, [The 2026-07-28 Specification](https://blog.modelcontextprotocol.io/posts/2026-07-28/), 28 July 2026.
- Visual Studio Code, [release notes for version 1.147](https://code.visualstudio.com/updates/v1_147), 18 November 2026; Pamela Fox, Microsoft, [Skills over MCP are now available in VS Code](https://techcommunity.microsoft.com/blog/azuredevcommunityblog/skills-over-mcp-are-now-available-in-vs-code/4574580), 18 November 2026.
- OpenClaw, [pull request 48611](https://github.com/openclaw/openclaw/pull/48611), merged 17 March 2026, and [Connect MCP servers](https://docs.openclaw.ai/tools/mcp), fetched 18 December 2026; pi, [v0.99.0 release notes](https://github.com/earendil-works/pi/releases/tag/v0.99.0), 29 September 2026.
