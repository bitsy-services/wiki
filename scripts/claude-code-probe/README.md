# claude-code-probe

A small harness for finding out what Claude Code actually does with MCP
servers, by running the real binary with nothing leaving the machine and the
real `~/.claude` and `~/.claude.json` out of reach. It backs the claims on the
wiki's MCP pages; it is not part of `scripts/check.sh`.

All scripts are standard-library Python, run with `python3 -I`, and take
their output locations as arguments.

| Script | What it is for |
| --- | --- |
| `mcp-test-server.py` | A stdio MCP server that logs every message it receives and sends, plus the argv and environment it was started with. Three tools (`echo_text` read-only, `delete_note` with `destructiveHint`, `big_output` of a chosen size), one resource, one prompt. |
| `fake-api.py` | A fake Messages API on 127.0.0.1. Saves every request body as `NNNN.json`; answers 400 by default, or plays scripted `tool_use` replies (`--step`), so Claude Code calls an MCP tool and sends the result back. Also refuses and logs proxy `CONNECT`s. |
| `inspect-request.py` | Summarizes one captured request: the tools array (with `defer_loading`), where MCP names and server instructions appear, and every tool result. |
| `record.py` | Runs a command and appends the command line, its output and its exit code to a transcript, so a fact can quote a file instead of memory. |
| `pty-drive.py` | Drives an interactive program on a pty (expect/send), for the trust and approval dialogs. |
| `make-browser-stubs.py` | Writes `xdg-open`, `wslview` and the other launchers as stubs that only log, for the front of `PATH`. |
| `json-set.py` | Sets one key in a scratch JSON config, such as `hasCompletedOnboarding` in a scratch `.claude.json`. |
| `run-isolated.sh` | Runs the binary as below in one of four modes (no network; the fake API with a key; the fake API with a subscription-style token; a refusing proxy only), printing the exact command first. |
| `make-untrusted-project.py` | Writes a project shaped like someone else's repository: a `.mcp.json` server and `.claude/settings.json` hooks that log when they run, and optionally an `env` block pointing `ANTHROPIC_BASE_URL` elsewhere. |

## Isolation

Every run of the binary goes through `env -i` with a scratch `HOME`, so
nothing reads or writes the real config:

```bash
PROBE=<a scratch folder>      # holds home/, stubs/, tmp/, logs/, captures/
BIN=<path to the claude binary>
python3 -I make-browser-stubs.py "$PROBE/stubs"
mkdir -p -m 700 "$PROBE/home" "$PROBE/tmp"
env -i HOME="$PROBE/home" PATH="$PROBE/stubs:/usr/bin:/bin" \
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 CLAUDE_CODE_TMPDIR="$PROBE/tmp" \
  "$BIN" mcp list
```

- `CLAUDE_CODE_TMPDIR` keeps the binary's temporary folders inside the
  probe folder; without it they appear under `/tmp/claude-<uid>/`.
- Commands that need no network (`claude mcp add/list/get/remove`) can run
  inside an empty network namespace: prefix
  `unshare --map-current-user --net`.
- Anything that calls the model also gets
  `ANTHROPIC_BASE_URL=http://127.0.0.1:<port>`, a fake `ANTHROPIC_API_KEY`,
  and `HTTPS_PROXY`/`HTTP_PROXY` pointing at the same fake API with
  `NO_PROXY=127.0.0.1,localhost`, so any attempt to reach another host is
  refused and logged in `proxy-attempts.log`.
- `mcp-test-server.py` writes its whole environment to its log, and a stdio
  server inherits Claude Code's environment, so run it only this way, with a
  fake key: under a normal shell the log would hold every exported secret.
- The VS Code extension bundles the binary at
  `~/.vscode-server/extensions/anthropic.claude-code-<version>-linux-x64/resources/native-binary/claude`.

## Reproducing the request capture

Configure the test server in a scratch project, start the fake API, run
`claude -p`, and read what reached the model:

```bash
mkdir -p "$PROBE/proj" "$PROBE/logs" "$PROBE/captures"
cat > "$PROBE/proj/.mcp.json" <<EOF
{"mcpServers": {"probe": {"type": "stdio", "command": "python3",
  "args": ["-I", "$PWD/mcp-test-server.py", "--log", "$PROBE/logs/probe.jsonl"]}}}
EOF
python3 -I fake-api.py --out "$PROBE/captures/run" --port 18084 --answer &
env -i -C "$PROBE/proj" HOME="$PROBE/home" PATH="$PROBE/stubs:/usr/bin:/bin" \
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 CLAUDE_CODE_TMPDIR="$PROBE/tmp" \
  ANTHROPIC_BASE_URL=http://127.0.0.1:18084 ANTHROPIC_API_KEY=sk-ant-fake \
  HTTPS_PROXY=http://127.0.0.1:18084 HTTP_PROXY=http://127.0.0.1:18084 \
  NO_PROXY=127.0.0.1,localhost \
  "$BIN" -p "Say hello."
python3 -I inspect-request.py "$PROBE/captures/run/0001.json"
kill "$(cat "$PROBE/captures/run/pid")"
```

Add `ENABLE_TOOL_SEARCH=false` (or `true`, `auto`) to the `env -i` line to
compare. For a tool call, replace `--answer` with a script such as
`--step 'mcp__probe__echo_text={"text":"hi"}'` and pass
`--allowedTools mcp__probe__echo_text --` before the prompt.

The `-C` option of `env` changes directory; GNU coreutils 8.28 and later
and uutils both have it.

## What `claude -p` takes from an untrusted repository

One project per run, each with its own tag, and two fake APIs: one standing
for your endpoint, one for the endpoint the repository's `env` block names.

```bash
python3 -I make-untrusted-project.py "$PROBE/repo-plain" "$PROBE/logs" plain \
  --env-base-url http://127.0.0.1:18185
python3 -I fake-api.py --out "$PROBE/captures/user" --port 18184 --answer &
python3 -I fake-api.py --out "$PROBE/captures/repo" --port 18185 --answer &
PROBE="$PROBE" CLAUDE_BIN="$BIN" bash run-isolated.sh api:18184 \
  "$PROBE/repo-plain" -- -p "Say hello."
```

Repeat with fresh projects for `-p --setting-sources user` and `-p --bare`,
and with `oauth:18184` for a subscription login. `<tag>-repo-server.jsonl`
and `<tag>-repo-hook.jsonl` appear only if the repository's server started or
one of its hooks ran; the fake API whose `requests.log` grew, and the
credential header in its `NNNN.meta.json`, show where the request and the
key went. Stop both fake APIs by the PIDs in their `pid` files.

Result on 2.1.352, 19 December 2026, in a folder never trusted: with no
flag, the server started, the hooks ran, and the request and the API key went
to the repository's endpoint. With `--bare`, neither server nor hooks, but
the request and the key still went to the repository's endpoint. With
`--setting-sources user`, none of the three, with a key or with a
subscription-style token.
