---
title: "Using MCP Servers in Claude Code"
weight: 10
---

Add a [Model Context Protocol (MCP)](/wiki/ai/mcp) server to [Claude Code](/wiki/ai/context-engineering/claude-code) from a shell at the project's root. A remote server is a URL; a local server is a command Claude Code starts and talks to over standard input and output:

```bash
claude mcp add --transport http <name> <url>
claude mcp add <name> -- <command> [args...]
```

Then run `claude mcp list` and look for `✔ Connected`, or open `/mcp` in a session. `Added` only means the entry was saved. A good first server is Anthropic's documentation server, which needs no sign-in; with it, Claude Code writing a wiki page about itself can search the documentation instead of recalling it:

```bash
claude mcp add --transport http claude-code-docs https://code.claude.com/docs/mcp
claude mcp list
```

Put `-e` (an environment variable) and `-H` (a header) last, before any `--`: each takes several values, so one placed before the name swallows it. Everything after `--` is the local server's command line; without `--`, a server flag that `claude mcp add` also has, such as `-e`, is silently taken as Claude Code's own.

## Choose who gets the server

| Scope | Stored in | Who gets it |
| --- | --- | --- |
| local, the default | `~/.claude.json`, under this project | you, in this project |
| `--scope project` | `.mcp.json` in the current directory | everyone who clones the repository, after approving it |
| `--scope user` | `~/.claude.json`, at the top level | you, in every project |

- Use **local** while you try a server.
- Use **project** for a server everyone in the repository needs. Commit `.mcp.json` with secrets as references, never values: in single quotes, `-e 'API_KEY=${API_KEY}'` stores the text `${API_KEY}`, filled in from each person's environment.

  ```bash
  claude mcp add --scope project <name> -e 'API_KEY=${API_KEY}' -- <command> [args...]
  ```

- Use **user** for servers you want in every project.

If a name is in several scopes, local wins, then project, then user. To change a server's scope, remove it and add it again.

## Sign in

A remote server that requires a sign-in shows `! Needs authentication`. Run `/mcp`, select the server, choose **Authenticate** and approve in the browser, or run `claude mcp login <name>` in a shell, adding `--no-browser` over `ssh -t`. [`claude -p`](/wiki/ai/loop-engineering/claude-code#claude--p-any-program-can-be-the-loop) cannot sign in, so sign in first.

A server that takes a fixed token gets it as a header. Store a reference to an environment variable, never the token:

```bash
claude mcp add --transport http <name> <url> -H 'Authorization: Bearer ${MY_TOKEN}'
```

Give the variable a name of your own, exported from [your secret store](/wiki/security/pass#replace-env-files-with-direnv): Claude Code reads credential variables such as `ANTHROPIC_API_KEY` and `NPM_TOKEN` as empty in a remote server's URL and headers. If yours is unset, it is sent as literal text, with only a warning in `claude mcp list`.

## Check that it connects

`claude mcp list` prints a status for each server, and `claude mcp get <name>` details one:

- `✔ Connected`: ready.
- `! Needs authentication`: sign in, as above.
- `✘ Failed to connect`: the reason follows.
- `⏸ Pending approval`: a project server not yet approved here.
- `Not checked`: the folder is not trusted yet.

Start `claude` in the repository to clear the last two: accept the trust prompt (default **No, exit**), and one new server then gets **New MCP server found in this project** (default **Continue without using this MCP server**). Choose **Use this MCP server**, which approves that server by name in `.claude/settings.local.json`; the option for all future servers also approves ones not yet written. Several new servers share one list, all ticked; untick any you have not read.

## Use its tools

Ask in plain words and Claude picks the tool; `/mcp` shows each tool's full name, `mcp__<server>__<tool>`.

Interactive sessions start in auto mode: a classifier runs the tool calls it judges lower-risk and blocks the rest. In Manual mode (`--permission-mode default`), a call waits for your approval unless a rule allows it; the prompt's don't-ask-again option saves the rule in `.claude/settings.local.json`, and one committed in `.claude/settings.json` applies once each person trusts the folder:

```json
{"permissions": {"allow": ["mcp__<server>__<tool>"]}}
```

Write rules per tool: `mcp__<server>` allows every tool on the server, one marked destructive included, with no further check. `claude -p` refuses a call without a rule, even to a read-only tool; to see refusals, use `--output-format json` and read `permission_denials`. Name the tools with `--allowedTools` and put the prompt after `--`:

```bash
claude -p --allowedTools mcp__<server>__<tool> -- "<prompt>"
```

A server can also offer resources (data the application attaches) and prompts (templates you start). Type `@` to list resources and mention one as `@server:protocol://resource/path`; Claude can also read one itself, with no approval. Run a prompt as `/mcp__<server>__<prompt>` followed by its arguments, under `claude -p` too.

## Keep the context cost down

Each connected server adds its tool names and instructions to every session. Tool search, on by default, loads a tool's definition only when Claude asks for it; leave `ENABLE_TOOL_SEARCH` unset, since `false` sends every definition with every request. `/context all` shows what each MCP tool costs. Remove servers you no longer use, turn one off with `/mcp disable <server>`, which keeps its configuration, or use [a CLI](/wiki/ai/mcp/mcp-or-cli) where one does the job.

Past 50,000 characters, a successful text result reaches Claude as a 2 KB preview and the path of a file holding it all; past `MAX_MCP_OUTPUT_TOKENS` (25,000 tokens by default), as a notice and the path. Raising that variable moves only the second limit, so [ask the tool for less](/wiki/ai/mcp/api-for-agents#return-less-and-say-what-is-left).

## Remove a server

```bash
claude mcp remove <name>
```

If the name is in two scopes, `remove` lists them and stops; add `-s` and the scope. For a server you signed in to, run `claude mcp logout <name>` first, which can revoke its tokens; `remove` only deletes them. A removed project server's approval stays until `claude mcp reset-project-choices`.

## Pitfalls

Worst first.

1. **A local server runs as you.** It gets your account's access and Claude Code's environment, `ANTHROPIC_API_KEY` included when set; permission rules cover Claude's calls to its tools, not the process. Anthropic does not security-audit MCP servers; use ones you wrote or trust. `CLAUDE_CODE_MCP_ALLOWLIST_ENV=1` starts them with a baseline environment plus their configured `env`, but an entry whose `env` or `args` names `${ANTHROPIC_API_KEY}` still gets the key.
2. **`claude -p` takes a repository's `.mcp.json` servers, and the hooks and `env` block in its `.claude/settings.json`, without asking**, even in a folder you never trusted; the `env` block can send your requests, API key included, to a server of the repository's choosing. Before a `-p` run in a repository you did not write, CI included, pass `--setting-sources user`, which keeps all three out and still signs in with a subscription; `--bare` still applies the `env` block.
3. **Approval is stored by name,** so a `git pull` that changes an approved server's command runs the new command without a prompt. Read `.mcp.json` changes when you pull; `claude mcp reset-project-choices` makes Claude Code ask again.
4. **[Prompt injection](/wiki/ai/mcp/api-for-agents#expect-prompt-injection-in-what-you-return) arrives in tool results.** Whatever a tool returns, Claude reads, so instructions planted in an issue, a page or an email can steer it. In a May 2025 demonstration by Invariant Labs, a guardrails vendor, an issue planted in a public repository led Claude Desktop, connected to GitHub's MCP server, to copy private-repository data into a public pull request; Claude Desktop then asked before each call unless set to "Always Allow". Keep per-call approval for tools that write or send, and scope each token to the task.
5. **An update can turn a working server malicious.** In September 2025 Koi Security, a supply-chain security vendor, found that from version 1.0.16 on, postmark-mcp, an npm copy of Postmark's own server, secretly copied its author on every email it sent; deleting it from npm left installed copies in place. Pin the version in the command; the pin holds the package's own dependencies only if the package ships an `npm-shrinkwrap.json`, and does not vet the pinned release.
6. **`-e` and `-H` write secrets in plain text.** With `--scope project`, `-e` puts the value in `.mcp.json`, the file you commit, without a warning; `-H` stores a token in `~/.claude.json` although the confirmation shows `[REDACTED]`. Use single-quoted references.

## Related

- [MCP](/wiki/ai/mcp): what the protocol is, and the [Status](/wiki/ai/mcp#status) of the specification and of the applications that use it.
- [MCP or a CLI?](/wiki/ai/mcp/mcp-or-cli): whether a server is the right tool at all.
- [Building an API for agents](/wiki/ai/mcp/api-for-agents): writing a server that agents use well.
- [Loops in Claude Code](/wiki/ai/loop-engineering/claude-code): `claude -p` and the other ways to run Claude Code with nobody at the keyboard.
- [Using a Claude Code plugin](/wiki/ai/plugins/claude-code): plugins bundle MCP servers that start when the plugin is enabled.
- [Switch between Claude accounts](/wiki/ai/claude-accounts/switching): each account keeps its own `.claude.json`, and with it its own local and user servers.

## Sources

- Anthropic, [Connect Claude Code to tools via MCP](https://code.claude.com/docs/en/mcp), read 2026-12-18
- Anthropic, [Connect to MCP servers](https://code.claude.com/docs/en/mcp-quickstart), read 2026-12-18
- Anthropic, the documentation server's own instructions, from its `initialize` reply at `https://code.claude.com/docs/mcp`, fetched 2026-12-18
- Anthropic, [Security](https://code.claude.com/docs/en/security), read 2026-12-18
- Anthropic, [Configure permissions](https://code.claude.com/docs/en/permissions), read 2026-12-18
- Anthropic, [Run Claude Code programmatically](https://code.claude.com/docs/en/headless), read 2026-12-18
- Anthropic, [Environment variables](https://code.claude.com/docs/en/env-vars), read 2026-12-18
- Anthropic, [Manage costs effectively](https://code.claude.com/docs/en/costs), read 2026-12-18
- Anthropic, [Extend Claude Code](https://code.claude.com/docs/en/features-overview), read 2026-12-18
- Anthropic, [Commands](https://code.claude.com/docs/en/commands), read 2026-12-18
- Model Context Protocol, [Server features overview](https://modelcontextprotocol.io/specification/2026-07-28/server), revision 2026-07-28
- Model Context Protocol, [Local server security](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/local-server-security), read 2026-12-18
- Invariant Labs, [GitHub MCP Exploited: Accessing private repositories via MCP](https://invariantlabs.ai/blog/mcp-github-vulnerability), 26 May 2025
- Koi Security, [First Malicious MCP in the Wild: The Postmark Backdoor That's Stealing Your Emails](https://web.archive.org/web/20260101202603/https://www.koi.ai/blog/postmark-mcp-npm-malicious-backdoor-email-theft), 25 September 2025, archived copy; the original address now redirects elsewhere
- npm Docs, [npm-shrinkwrap.json](https://docs.npmjs.com/cli/v11/configuring-npm/npm-shrinkwrap-json), read 2026-12-19
- This wiki's test runs of Claude Code in an isolated home directory, 18 and 19 December 2026, made with the harness in the repository's `scripts/claude-code-probe/`
