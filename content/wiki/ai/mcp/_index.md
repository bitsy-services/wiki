---
title: "MCP"
weight: 70
bookCollapseSection: true
---

The Model Context Protocol (MCP) is an open protocol through which an AI application, such as [Claude Code](/wiki/ai/context-engineering/claude-code), connects its model to servers that give it access to systems such as an issue tracker or Anthropic's documentation search. A server offers any of three things: tools for the model to call, resources (data the application attaches, such as file contents) and prompts (templates the user picks, such as slash commands). A local server is a program the application starts and talks to over standard input and output; a remote server is reached at a URL over HTTP. In Claude Code, connecting one adds its tool names and instructions to every session, and a local server runs with the user's access.

## What happens when a server is connected

Claude Code starts a local server from its configured command, agrees a protocol revision, and asks for its tools, prompts and resources. Two things reach the [model's context](/wiki/ai/context-engineering/anatomy-of-a-request#tool-definitions), the text the model receives with every request: the server's instructions for the model, never deferred and cut by default at 4,096 characters, and its tools, each renamed `mcp__<server>__<tool>`. By default only the tool names go in, except tools the server's author marks to load up front; the model searches for any other definition when it needs one. When the model calls a tool the user has allowed, Claude Code sends the server `tools/call` with the bare tool name and arguments, and passes the reply's text back to the model or, for a successful reply past a [size limit](/wiki/ai/mcp/claude-code#keep-the-context-cost-down), the path of a file holding it.

Two risks follow:

- **Trust.** A local server "inherits your environment variables, can read anything your account can read", says the MCP documentation; the protocol governs none of that.
- **Prompt injection.** Whatever a tool returns, the model reads, so text planted in a web page or issue can steer it; [Using MCP servers in Claude Code](/wiki/ai/mcp/claude-code) covers both risks, and [Building an API for agents](/wiki/ai/mcp/api-for-agents#expect-prompt-injection-in-what-you-return) the server's side.

## Where servers come from

Services publish their own servers, as a package to run or a URL to connect to. The official MCP Registry holds metadata for publicly accessible servers and leaves security scanning to package registries such as npm and PyPI, and to marketplaces built on it. A [plugin](/wiki/ai/plugins) can bundle servers, and a claude.ai account's connectors are MCP servers Claude Code can load too.

## Who maintains it, and what changed

[Anthropic](/wiki/ai/models/anthropic) created MCP and released it as open source on 25 November 2024, and on 9 December 2025 gave it to the Agentic AI Foundation, a directed fund that Anthropic, Block and [OpenAI](/wiki/ai/models/openai) co-founded under the Linux Foundation.

A Claude Code user has nothing to do about revision 2026-07-28, which made MCP stateless by removing the `initialize` handshake and protocol-level sessions: the release switched nothing off, and Claude Code [still speaks older revisions](#status). An application that speaks only those fails against a server that has dropped them.

## Is MCP dead?

The "MCP is dead" posts of early 2026 argued that agents should call command-line tools instead. The two sides have since converged rather than one conceding, and the protocol is still being revised ([Status](#status)); [MCP or a CLI?](/wiki/ai/mcp/mcp-or-cli) has the argument.

## Status

As of 18 December 2026:

- **Specification.** Revision 2026-07-28 is current; the next is targeted for 30 March 2027.
- **Steward.** The Agentic AI Foundation; MCP's maintainers make the technical decisions.
- **Deprecated, none removed.** Revision 2026-07-28 deprecated Roots, Sampling and Logging (three server-to-client features) and Dynamic Client Registration (an OAuth client-registration method), removable from the first revision released on or after 28 July 2027. HTTP+SSE, the first revision's remote transport, replaced by Streamable HTTP in 2025-03-26, is already removable under the deprecation policy; the 2026-07-28 release post gave it "a year-long offramp".
- **MCP Registry.** In preview since 8 September 2025.
- **Claude Code 2.1.352**, which this wiki tested, offers revision 2026-07-28 to local and Streamable HTTP servers, falling back to 2025-11-25. It defers MCP tool definitions by default, as documented since March 2026; behind third-party proxies, only since October.
- **Skills over MCP**, which lets a server serve [skills](/wiki/ai/context-engineering#just-in-time-retrieval) (instruction files the agent loads when a task needs them), is Beta on the MCP extensions page, though its Specification Enhancement Proposal, SEP-2640, merged on 13 September 2026, is Final. Claude Code 2.1.353 made them generally available; VS Code 1.147 turned them on by default, asking once per server.
- **Applications** that use servers include Claude Desktop; claude.ai and Claude's mobile apps (custom connectors, called from Anthropic's cloud); ChatGPT (custom servers on Business and Enterprise/Edu plans, web only); VS Code with GitHub Copilot (generally available since July 2025; in Copilot Business and Enterprise, an organization policy decides whether servers run); and Gemini CLI (since June 2025).
- **MCP or a CLI.** OpenClaw and Pi, two agents Eric Holmes cited on 28 February 2026 as signs MCP was dying, added it on 17 March and 29 September 2026; both offer tool search and tools called from code, answering the critics' context and composition arguments.

## In this section

[Using MCP servers in Claude Code](/wiki/ai/mcp/claude-code) comes first: adding, using and managing servers. [MCP or a CLI?](/wiki/ai/mcp/mcp-or-cli) follows: the decision behind it, and both sides of the "MCP is dead" argument. [Building an API for agents](/wiki/ai/mcp/api-for-agents) turns to the server's side: an API agents use well, and calling it from one's own agents.

## Related

- [Anatomy of a request](/wiki/ai/context-engineering/anatomy-of-a-request): what the model receives on each turn, tool definitions from MCP servers included.
- [The context budget](/wiki/ai/context-engineering#the-context-budget): what tool definitions and tool results compete with.
- [Claude Code](/wiki/ai/context-engineering/claude-code): the harness these pages show.
- [AI plugins](/wiki/ai/plugins): packages that bundle MCP servers with skills, hooks and commands.
- [Tool design](/wiki/ai/agentic-workflows#tool-design--the-agent-computer-interface): the principles behind the tools a server offers.
- [Resource-oriented vs. RPC](/wiki/cs/entity-addressing/resource-vs-rpc): the remote-procedure-call style that MCP's messages follow.

## Sources

- Model Context Protocol, [Specification, revision 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28), with its [server features](https://modelcontextprotocol.io/specification/2026-07-28/server), [stdio transport](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio), [key changes](https://modelcontextprotocol.io/specification/2026-07-28/changelog) and [deprecated features](https://modelcontextprotocol.io/specification/2026-07-28/deprecated), and the [deprecated features of the draft](https://modelcontextprotocol.io/specification/draft/deprecated), fetched 18 December 2026
- Model Context Protocol, [key changes in revision 2025-03-26](https://modelcontextprotocol.io/specification/2025-03-26/changelog), fetched 18 December 2026
- Model Context Protocol documentation, [Architecture overview](https://modelcontextprotocol.io/docs/2026-07-28/learn/architecture), [Versioning](https://modelcontextprotocol.io/docs/2026-07-28/learn/versioning) and [Local server security](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/local-server-security), undated, fetched 18 December 2026
- Model Context Protocol, [Roadmap](https://modelcontextprotocol.io/development/roadmap), last updated 16 November 2026; [Feature lifecycle and deprecation](https://modelcontextprotocol.io/community/feature-lifecycle); [Governance and stewardship](https://modelcontextprotocol.io/community/governance); [Extensions overview](https://modelcontextprotocol.io/extensions/overview); [Skills over MCP working group](https://modelcontextprotocol.io/community/working-groups/skills-over-mcp); [The MCP Registry](https://modelcontextprotocol.io/registry/about); all fetched 18 December 2026
- Den Delimarsky, [SEP-2596: Specification Feature Lifecycle and Deprecation Policy](https://github.com/modelcontextprotocol/modelcontextprotocol/pull/2596), created 17 April 2026, labelled final on 3 June 2026
- [JSON-RPC 2.0](https://www.jsonrpc.org/)
- Anthropic, [Introducing the Model Context Protocol](https://www.anthropic.com/news/model-context-protocol), 25 November 2024
- [Introducing the MCP Registry](https://blog.modelcontextprotocol.io/posts/2025-09-08-mcp-registry-preview/), MCP blog, 8 September 2025
- Anthropic, [Donating the Model Context Protocol and establishing the Agentic AI Foundation](https://www.anthropic.com/news/donating-the-model-context-protocol-and-establishing-of-the-agentic-ai-foundation), 9 December 2025, and [MCP joins the Agentic AI Foundation](https://blog.modelcontextprotocol.io/posts/2025-12-09-mcp-joins-agentic-ai-foundation/), MCP blog, the same day
- [Beta SDKs for the 2026-07-28 MCP Spec Release Candidate Are Here](https://blog.modelcontextprotocol.io/posts/sdk-betas-2026-07-28/), MCP blog, 29 June 2026
- David Soria Parra and Den Delimarsky, [The 2026-07-28 Specification](https://blog.modelcontextprotocol.io/posts/2026-07-28/), MCP blog, 28 July 2026
- Anthropic, Claude Code documentation: [Connect Claude Code to tools via MCP](https://code.claude.com/docs/en/mcp), [Connect to MCP servers](https://code.claude.com/docs/en/mcp-quickstart), [Glossary](https://code.claude.com/docs/en/glossary) and [Changelog](https://code.claude.com/docs/en/changelog), fetched 18 December 2026; the MCP page as archived on [10 March 2026](https://web.archive.org/web/20260310185158/https://code.claude.com/docs/en/mcp) and [12 March 2026](https://web.archive.org/web/20260312155344/https://code.claude.com/docs/en/mcp)
- This wiki's test runs of Claude Code in an isolated home directory, 18 December 2026, made with the harness in the repository's `scripts/claude-code-probe/`.
- Anthropic, [Get started with custom connectors using remote MCP](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), Claude Help Center, fetched 18 December 2026
- OpenAI, [Building MCP servers for plugins and API integrations](https://developers.openai.com/api/docs/mcp/), undated, fetched 18 December 2026
- OpenAI, [Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt), OpenAI Help Center, fetched 18 December 2026
- GitHub, [Model Context Protocol (MCP) support in VS Code is generally available](https://github.blog/changelog/2025-07-14-model-context-protocol-mcp-support-in-vs-code-is-generally-available/), 14 July 2025
- Microsoft, [Visual Studio Code 1.147 release notes](https://code.visualstudio.com/updates/v1_147), 18 November 2026
- GitHub Docs, [About default availability of Copilot features and models](https://docs.github.com/en/copilot/concepts/enterprise/default-availability) and [MCP server usage in your company](https://docs.github.com/en/copilot/concepts/enterprise/mcp-management), fetched 18 December 2026
- Google, [Gemini CLI: your open-source AI agent](https://blog.google/technology/developers/introducing-gemini-cli-open-source-ai-agent/), 25 June 2025
- Eric Holmes, [MCP is dead. Long live the CLI](https://ejholmes.github.io/2026/02/28/mcp-is-dead-long-live-the-cli.html), 28 February 2026
- OpenClaw, [pull request 48611](https://github.com/openclaw/openclaw/pull/48611), merged 17 March 2026, and [Connect MCP servers](https://docs.openclaw.ai/tools/mcp), fetched 18 December 2026
- Pi, [release notes for v0.99.0](https://github.com/earendil-works/pi/releases/tag/v0.99.0), 29 September 2026
