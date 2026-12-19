# MCP — Writing Standard

These pages are for engineers who use AI coding agents: connecting Model
Context Protocol (MCP) servers to an agent, deciding between an MCP server and
a command-line tool, and building an API of their own for agents to call.
`_index.md` is the section's landing page and the wiki's link target for "MCP"
as a concept, so it keeps the definition first.

## One reader question per page

| Page | The reader's question |
| --- | --- |
| `_index.md` | What is MCP, and what happens when I connect a server? |
| `claude-code.md` | How do I add, use and manage MCP servers in Claude Code? |
| `mcp-or-cli.md` | Should my agent use an MCP server or a CLI? Is MCP dead? |
| `api-for-agents.md` | How do I build an API that agents use well, and use it from my own agents? |

The first paragraph of each page is the answer. The rest follows the questions
a cold reader asks next, in the order they arise. A page closes with
`## Related` and `## Sources`.

`claude-code.md` is a procedure, shaped like `../claude-accounts/switching.md`:
the command first, steps a reader can follow without opening another tab, the
why in a few bullets, then pitfalls ordered by severity, the ones that expose
credentials or data first. It recommends one way to do each step and says when
that way does not apply.

## Claude Code is the harness

The pages show Claude Code. Other harnesses (Cursor, VS Code, Claude Desktop,
ChatGPT) get a sentence where their behaviour differs in a way the reader
would act on, never a second procedure. The running example is the AI
section's: Claude Code writing a page for this wiki. Its instances here are
real files, such as `scripts/check-content.py`, whose output reaches Claude
Code through the Stop hook in `.claude/hooks/verify.sh`. Never invent a
transcript or a quotation from it.

## Commands are run, not recalled

Every command and every quoted output on these pages comes from a run of
Claude Code in an isolated home, with the harness in
`scripts/claude-code-probe/`; the version goes in the commit message, not on
the page, except in the dated `## Status` section. Re-run a command after any
edit that touches it.

## Quarantine what rots

The current specification version, the protocol's steward, which clients
support it, and the state of the MCP-versus-CLI debate go in the dated
`## Status` section of `_index.md`. Other pages link to it rather than
restating it. A Claude Code default that a procedure depends on (an output
cap, a threshold) may appear on `claude-code.md`, worded as the documentation
words it, and a limit a server's author designs against (result size, name
and description length) on `api-for-agents.md` too. When one changes, grep
the section for it.

## Claims about the debate

- Name the view and quote it: who said it, where, and when.
- Give each side its strongest argument, not its loudest.
- Keep apart what was measured (with its setup), what a vendor says about its
  own product, and what someone predicts. A source that sells MCP tooling, or
  a rival to it, is named as such.
- A report seen only secondhand is reported as secondhand.

## Vocabulary

- *MCP server*: the program or URL that offers tools. *Client*: the harness's
  connection to one server. *Host* only where the distinction matters.
- *Tool*, *resource* and *prompt* in the sense the specification gives them.
- *Local server* for one the harness starts as a process and talks to over
  standard input and output; *remote server* for one reached over HTTP.
