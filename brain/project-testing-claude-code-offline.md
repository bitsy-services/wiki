---
name: project-testing-claude-code-offline
description: How to verify a Claude Code config claim by running the real binary with nothing leaving the machine and the real ~/.claude untouched; the VS Code extension ships the binary
metadata:
  type: project
---

Pages in `ai/claude-accounts/` make claims about what Claude Code does with a
config. On 2026-10-30 every recipe on `switching.md` was checked this way, and
two documented-only behaviours (empty `CLAUDE_CONFIG_DIR`, and
`CLAUDE_CONFIG_DIR=~/.claude` not being the default) were re-confirmed on a
new version.

- **The binary.** No `claude` on `PATH` in the WSL clone, but the VS Code
  extension bundles one:
  `~/.vscode-server/extensions/anthropic.claude-code-<version>-linux-x64/resources/native-binary/claude`.
  Its `package.json` beside it gives each extension setting's `scope`.
- **The harness is in the repo**, at `scripts/claude-code-probe/` (since
  2026-12-18): a fake Messages API that records every request and can script
  `tool_use` replies, a stdio MCP server that logs everything it receives,
  `run-isolated.sh` for the isolation below, and its README's recipes. Use
  it instead of rebuilding a capture server in the scratchpad.
- **Isolation.** Run under `env -i HOME=<scratch dir> PATH=<stubs>:/usr/bin:/bin`.
  That keeps the real `~/.claude` and `~/.claude.json` out of reach and drops
  the parent session's `CLAUDE*` variables. Also set `CLAUDE_CODE_TMPDIR`
  inside the scratch folder, or the binary writes under `/tmp/claude-<uid>/`.
- **No traffic.** Set `ANTHROPIC_BASE_URL` to the fake API, and
  `HTTPS_PROXY`/`HTTP_PROXY` to the same port: it refuses and logs any other
  host. That is not belt and braces: on 2026-12-18 the onboarding screen of a
  fresh scratch home tried `api.anthropic.com` and `platform.claude.com`
  directly, despite `ANTHROPIC_BASE_URL`. Config commands (`claude mcp
  add/list/get/remove`) can run inside `unshare --map-current-user --net`.
  The saved requests show the credential header sent, the loaded `CLAUDE.md`
  text and the skills and tools listed, which proves an import or a symlink
  end to end. `claude auth status` (JSON: `configDirectory`, `authMethod`)
  needs no server at all.
- **Stop only what you started, by its pid file.** `fake-api.py` writes one.
  On 2026-12-18 a research agent killed a PID it had guessed before reading
  the file; say this in every brief that starts servers.
- **The binary beats the docs.** That session's runs contradicted or
  narrowed the documentation three times: tool search's `auto` threshold,
  `claude -p` starting unapproved `.mcp.json` servers in a folder never
  trusted, and `--bare` still applying a project's `env` block (which sent
  requests, the API key included, to the repository's `ANTHROPIC_BASE_URL`).
- **Logins.** Stub `xdg-open`, `wslview` and the other browser launchers on
  `PATH` before running `claude auth login` on a pty, or it opens a browser on
  the user's Windows desktop.
- **Shell functions.** `timeout`, `xargs` and `env` run the binary, not a
  shell function named `claude`, so a function test must call it bare.
- **zsh** is not installed; `apt-get download zsh zsh-common` plus `dpkg -x`
  into the scratchpad gives a working `usr/bin/zsh` (run with `-f`). direnv
  comes the same way (`apt-get download direnv`).
- **Screens a reader sees.** `scripts/claude-code-probe/pty-drive.py` sends
  keys on a regex and strips ANSI codes; it captures first-run onboarding
  (theme, then the login-method menu), the Console sign-in sub-menu, the
  status line, `/status` and the trust and MCP-approval dialogs. Set
  `hasCompletedOnboarding: true` in the scratch `.claude.json` (`json-set.py`)
  to get past onboarding. Quote menu labels from that capture, not from
  memory.
- **Run the page, not a retyping of it.** Extract each fenced block from the
  Markdown and execute it verbatim in a fresh `HOME` (an interactive
  `bash --rcfile … -i` fed on stdin runs the direnv hook between commands).
  Re-run after every review fix that touches a block.
- **VS Code facts that need no editor.** Setting scopes are in the
  extension's `package.json`; a `machine` setting cannot be per workspace.
  In a remote window it comes from one file per machine,
  `~/.vscode-server/data/Machine/settings.json` (see `machineSettingsResource`
  in the server's `out/server-main.js`), so remote settings are not per
  profile.

Related: [[global-numbers-beyond-their-sources]], [[project-harness-invariants]].
