---
title: "Building an API for Agents"
weight: 30
---

An API for agents is one whose caller is a language model: it picks an operation by name and description, reads the response into its [context window](/wiki/ai/context-engineering) (the text it works from), and can act on anything there. The decisions that matter:

- **Form**: a command-line tool (CLI) plus a [skill](/wiki/ai/context-engineering#just-in-time-retrieval) (an instruction file the agent loads when a task needs it) for agents with a shell; a remote [Model Context Protocol (MCP)](/wiki/ai/mcp) server with OAuth for chat apps and per-user sign-in; Markdown documentation either way.
- **Operations**: one per task, reads and writes kept apart.
- **Output**: small responses, errors that say how to fix the call, and no attacker's text passed on unmarked.
- **Authority**: the least each task needs, enforced by the server.
- **Your own agents**: the CLI and its skill in the repository; reads allowed, writes prompting.

## Pick the form by where the agents run

| Form | Reaches | Costs |
| --- | --- | --- |
| CLI with `--json` output, plus a skill | agents with a shell | a shell, which not every agent has |
| Local MCP server | apps on the user's machine | tool names and instructions in every session's context; runs with whatever environment the app passes |
| Remote MCP server | those, plus chat apps such as claude.ai and ChatGPT ([Status](/wiki/ai/mcp#status)) | hosting, OAuth, the same context cost |
| HTTP API with Markdown documentation | any agent that can fetch | requests composed from the documentation, with no schema |

Anthropic's [Claude Code](/wiki/ai/context-engineering/claude-code) documentation calls a CLI "usually the easiest way in" and keeps MCP for "systems without a CLI"; [MCP or a CLI?](/wiki/ai/mcp/mcp-or-cli) has the argument.

Publish Markdown documentation either way: an `/llms.txt` index (a 2024 proposal, not a standard) and each page as Markdown, at its URL plus `.md` and for `Accept: text/markdown` requests, as Vercel's documentation does.

## Shape operations around tasks

Anthropic's guide to writing tools (September 2025) calls tools that "merely wrap existing software functionality or API endpoints" a common error: rather than `list_users`, `list_events` and `create_event`, offer one `schedule_event` tool that finds availability and books.

Block's MCP playbook (June 2025) wants each tool to "stick to a single risk level—read-only (low risk) or non-read (higher risk)", and a tool that truly needs both to be documented and to validate its inputs. Claude Code grants permission per tool name (`mcp__<server>__<tool>`), and in this wiki's test runs, annotations (a server's hints about a tool) changed no permission decision: with no [allow rule](/wiki/ai/mcp/claude-code), a non-interactive `claude -p` call was refused even for a tool marked read-only (`readOnlyHint`), and a rule naming the server (`mcp__<server>`) let one marked destructive (`destructiveHint`) run. Separate tools let a user allow reads and keep writes prompting, as do a CLI's subcommands: `Bash(<cli> list *)` allows only commands starting `<cli> list`.

## Write names and descriptions for a model

[By default](/wiki/ai/mcp/claude-code#keep-the-context-cost-down), Claude Code starts the model with two things from a server: each tool's full name, `mcp__<server>__<tool>`, and the server's instructions, up to 4,096 characters. A tool's description and input schema load when the model searches for it; in a test run, `title` (a display name for people) and annotations never reached the model. So:

- Put what the model needs in the name, description and schema.
- Namespace by service and resource (`asana_projects_search`).
- Name parameters unambiguously: `user_id`, not `user`.
- Keep names short: the specification allows 128 characters, and Claude Code drops a tool whose full name, prefix included, is longer.
- Lead each description with what matters: Claude Code cuts one loaded up front at 4,096 characters, and tool search matches only within that span.
- Keep the instructions short and true; every session carries them.

## Return less, and say what is left

Anthropic recommends pagination, filtering or truncation "with sensible default parameter values", and, when truncating, telling the agent how to narrow the next call.

When a call completes in the foreground, Claude Code saves a successful result without images to a file once it passes 50,000 characters, and the model gets a preview and the path. A tool that must return more can raise its own threshold, up to 500,000 characters, with `_meta["anthropic/maxResultSizeChars"]` in its `tools/list` entry.

## Make errors say how to fix the call

Anthropic's guide asks for errors with "specific and actionable improvements, rather than opaque error codes or tracebacks". Report a failed call, invalid arguments included, as an ordinary result with `isError: true`, which clients should pass to the model "to enable self-correction"; only an unknown tool, a malformed request or a server error gets a [JSON-RPC](/wiki/cs/entity-addressing/resource-vs-rpc#rpc-methods-on-a-service) error, which clients need not show the model.

This wiki's content checker, `scripts/check-content.py`, is a small API whose main caller is an agent. On a draft with a dead link, a missing anchor and an unexpanded acronym (18 December 2026), it printed this and exited with status 1:

```text
3 problem(s): 1 acronym, 1 anchor, 1 link
content/wiki/ai/mcp/claude-code.md:6: link: no such page: /wiki/ai/mcp/servers
content/wiki/ai/mcp/claude-code.md:6: anchor: no such heading on /wiki/ai/context-engineering: #tool-search
content/wiki/ai/mcp/claude-code.md:6: acronym: 'MCP' is never bound to its expansion on this page (expected 'Model Context Protocol' beside a use of MCP)
```

Each problem gets one line naming the file, the line and the rule broken; the acronym line names the fix. The exit status is the signal: when Claude Code tries to end a turn, the repository's [Stop hook](/wiki/ai/loop-engineering/claude-code#the-stop-hook-the-loop-that-starts-when-claude-stops) runs the checker through `scripts/check.sh` and, on failure, blocks the stop once, with these lines in the reason; the next attempt goes through, so it cannot loop.

## Give agents the least authority the task needs

MCP's authorization specification (revision 2026-07-28; see [Status](/wiki/ai/mcp#status)) is optional: an HTTP server should follow it, accepting an OAuth 2.1 access token per user, and a stdio one should take credentials from its environment. Each agent application must also register with your authorization server as an OAuth client; both should support Client ID Metadata Documents (details fetched from a URL the application supplies), which clients should try, where that server advertises them, before the deprecated Dynamic Client Registration (registering at run time). Accept only tokens issued for your server, and never pass one through to the API behind it.

Stripe's MCP server asks agents that cannot use OAuth for "an agent API key with only the permissions the client needs", and from 11 January 2027 refuses full-access secret keys and non-agent restricted keys. A local server gets the environment its app passes: in a test run, Claude Code passed its whole environment, `ANTHROPIC_API_KEY` included. With `CLAUDE_CODE_MCP_ALLOWLIST_ENV=1`, Claude Code passes "only a safe baseline environment plus the server's configured `env`", so document the variables yours needs.

## Make destructive operations explicit

Claude Code runs `readOnlyHint` calls in parallel and can repeat a call marked `readOnlyHint` or `idempotentHint` once after a dropped HTTP connection, so each mark must be accurate. For a step whose prompt is the point, such as granting access, set `_meta["anthropic/requiresUserInteraction"]: true` on the tool's `tools/list` entry: Claude Code then asks a person on every call, whatever the allow rules or permission mode, and denies it where no one can answer, as under `claude -p`. Enforce the rest on the server:

- **Confirmation through elicitation**, the protocol's way to ask the user mid-call. Never ask for a password, key, token or payment credential in a form; those go through URL mode, outside the model's context. Supabase calls elicitation "a guardrail, not a guarantee": applications can answer it automatically, Claude Code through a hook. A prompt on standard input is weaker: Google says its CLI's prompts "don't enforce a trust boundary when the agent shares the shell with `gwscli` or can access its OAuth tokens".
- **Dry runs** that "describe the changes that would occur" (Command Line Interface Guidelines).
- **Idempotency keys**: with one, a Stripe client that hits a connection error "can safely repeat the request without risk of creating a second object", if it sends the same parameters.

## Expect prompt injection in what you return

Prompt injection is an attacker's instructions planted in what the model reads. Simon Willison's "lethal trifecta" (June 2025) is an agent with private data, untrusted content and a way to communicate externally: "an attacker can easily trick it into accessing your private data and sending it to that attacker." An API supplies the untrusted content whenever it returns text an attacker could have written:

- Kong's Konnect MCP server returned analytics fields such as `User-Agent`, which an attacker sets, unneutralized (CVE-2026-13341, May 2026); exfiltration needed an agent allowed to make outbound requests.
- Through GitHub's MCP server, an issue planted in a public repository led an agent holding the user's token to copy private-repository data into a public pull request (a demonstration by Invariant Labs, a guardrails vendor, May 2025).

Willison writes that nobody knows how to prevent this "100% reliably". Return only the fields a task needs, keep third-party text in separate fields, marked as untrusted, as the Open Worldwide Application Security Project advises, and scope each credential to its task.

## Test it with an agent

Anthropic's loop (September 2025): write realistic multi-step tasks with verifiable outcomes, run them in an agent loop, read the raw transcripts, have Claude Code rewrite the tools and descriptions from them, and check on tasks held out from the tuning. The MCP Inspector, the reference test tool, has a `--cli` mode "for CI, shell pipelines, and coding agents". Use 0.16.6 or later: before it, a server under test could make the Inspector's local proxy run commands through a crafted redirect (CVE-2025-58444), and before 0.14.1 so could a malicious web page (CVE-2025-49596).

## Change it without breaking the agents that use it

A model finds tools by name and description, so both are part of the contract. Rename behind an alias, as GitHub's MCP server does: a configuration naming `get_workflow_run` still gets `actions_get`. MCP's deprecation policy, worth copying, keeps a deprecated feature at least twelve months, or ninety days for an active security risk. Announce a changed tool set with `notifications/tools/list_changed`; Claude Code refetches the list.

## Use it from your own agents

Claude Code has a shell, so give it the CLI: commit the skill at `.claude/skills/<name>/SKILL.md`, put examples in `--help`, and allow the read subcommands by rule; writes keep prompting. Add the server where each user must sign in as themselves, and give each operation one form: in Scale Labs' runs, models offered both "almost always fell back to MCP and barely touched the CLI".

From the repository root, add it at project scope, which writes `.mcp.json` there, and commit that file: teammates who start Claude Code there interactively "see a prompt to approve the server, then it connects for them too", but a `claude -p` run shows no prompt and, in a test run, started one nobody had approved. Write secrets as `${VAR}` references, expanded from each user's environment; a value passed with `-e` landed there as plain text in a test run. [Using MCP servers in Claude Code](/wiki/ai/mcp/claude-code) shows how to allow the read tools by name.

## Related

- [MCP](/wiki/ai/mcp): what the protocol is; its [Status](/wiki/ai/mcp#status) section dates the current revision.
- [Using MCP servers in Claude Code](/wiki/ai/mcp/claude-code): adding, approving and permitting servers.
- [MCP or a CLI?](/wiki/ai/mcp/mcp-or-cli): the argument behind the choice of form.
- [Tool design — the agent-computer interface](/wiki/ai/agentic-workflows#tool-design--the-agent-computer-interface): the general principles this page applies to a whole API.
- [Guardrails and the irreversible-action problem](/wiki/ai/agentic-engineering#guardrails-and-the-irreversible-action-problem): authorization at the tool boundary rather than in the prompt.
- [Loops in Claude Code](/wiki/ai/loop-engineering/claude-code#the-stop-hook-the-loop-that-starts-when-claude-stops): the Stop hook that runs this wiki's checker.

## Sources

- Anthropic, [Writing effective tools for agents — with agents](https://www.anthropic.com/engineering/writing-tools-for-agents), 11 September 2025.
- Anthropic, Claude API documentation, [Define tools](https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools) and [Handle tool calls](https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls), read 18 December 2026.
- Anthropic, Claude Code documentation: [Best practices](https://code.claude.com/docs/en/best-practices), [Connect Claude Code to tools via MCP](https://code.claude.com/docs/en/mcp), [Connect to MCP servers](https://code.claude.com/docs/en/mcp-quickstart), [Configure permissions](https://code.claude.com/docs/en/permissions), [Security](https://code.claude.com/docs/en/security), [Environment variables](https://code.claude.com/docs/en/env-vars), [Hooks reference](https://code.claude.com/docs/en/hooks), read 18 December 2026.
- This wiki's test runs of Claude Code in an isolated home directory, 18 December 2026, made with the harness in the repository's `scripts/claude-code-probe/`.
- Jeremy Howard, [The /llms.txt file](https://llmstxt.org/), first published 3 September 2024, version 2.1.
- Vercel, [Markdown and Agent Discovery](https://vercel.com/docs/agent-resources/markdown-access), updated 16 December 2026.
- Salman Mohammed and Kalvin Chau, Block, [Block's Playbook for Designing MCP Servers](https://engineering.block.xyz/blog/blocks-playbook-for-designing-mcp-servers), 16 June 2025.
- MCP specification, revision 2026-07-28: [Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools), [Schema reference](https://modelcontextprotocol.io/specification/2026-07-28/schema), [Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization), [Client registration](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration), [Elicitation](https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation).
- MCP documentation: [Security Best Practices](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices), [Local Server Security](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/local-server-security), [Feature lifecycle](https://modelcontextprotocol.io/community/feature-lifecycle), [MCP Inspector](https://modelcontextprotocol.io/docs/tools/inspector), read 18 December 2026.
- Stripe documentation: [Model Context Protocol (MCP)](https://docs.stripe.com/mcp) and [Idempotent requests](https://docs.stripe.com/api/idempotent_requests), read 18 December 2026.
- GitHub, github-mcp-server: [Tool renaming guide](https://github.com/github/github-mcp-server/blob/main/docs/tool-renaming.md), read 18 December 2026.
- Google, [Use the Google Workspace CLI](https://developers.google.com/workspace/guides/workspace-cli), updated 18 December 2026.
- Aanand Prasad, Ben Firshman, Carl Tashian and Eva Parish, [Command Line Interface Guidelines](https://clig.dev/), undated.
- Supabase, [Model context protocol (MCP)](https://supabase.com/docs/guides/ai-tools/mcp), read 18 December 2026.
- Simon Willison, [The lethal trifecta for AI agents](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/), 16 June 2025; [link post on too many MCP servers](https://simonwillison.net/2025/Aug/22/too-many-mcps/), 22 August 2025.
- Open Worldwide Application Security Project, [Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/), 2025 list, read 18 December 2026.
- Kong, [Stored Prompt Injection and Credential Exposure via Untrusted Analytics Data in Kong Konnect MCP](https://github.com/Kong/mcp-konnect/security/advisories/GHSA-7767-3m3w-2p44), security advisory for CVE-2026-13341, 15 May 2026.
- Invariant Labs, [GitHub MCP Exploited: Accessing private repositories via MCP](https://invariantlabs.ai/blog/mcp-github-vulnerability), 26 May 2025.
- GitHub Advisory Database, MCP Inspector advisories for [CVE-2025-49596](https://github.com/advisories/GHSA-7f8r-222p-6f5g), 13 June 2025, and [CVE-2025-58444](https://github.com/advisories/GHSA-g9hg-qhmf-q45m), 8 September 2025.
- Oligo Security, [Critical remote code execution vulnerability in Anthropic MCP Inspector, CVE-2025-49596](https://www.oligo.security/blog/critical-rce-vulnerability-in-anthropic-mcp-inspector-cve-2025-49596), 27 June 2025.
- Scale Labs, [MCP vs. CLI: Does an AI Agent's Tool Interface Still Matter?](https://labs.scale.com/blog/mcp-vs-cli), page dated 7/8/2026.
