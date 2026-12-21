---
name: global-prompt-log-hook-dirties-main
description: The kit's prompt-log hook creates an empty log file even for the prompts it filters out, so one AskUserQuestion on a clean main makes main look dirty to the next session
metadata:
  type: feedback
---

2026-12-20, GPU section session. The session's first act on a clean `main`
was an `AskUserQuestion`. The session restarted before the answer came back,
and the restarted session's SessionStart hook reported "tree 1 uncommitted
path(s)" on `main`: an empty, untracked
`brain/friction/project-prompt-log.md`. Under
`.claude/rules/kit/session-branches.md` that is the "main, dirty: stop and
ask" case, although the only dirt was the session's own empty log.

Root cause, read from the hook: the `PermissionRequest` command in the kit's
self-improvement slice (`slices/self-improvement/settings.json`) is
`jq -r 'select(.tool_name != "AskUserQuestion") | ...' >> ".../project-prompt-log.md"`.
`jq` prints nothing for the prompts it filters out, but the shell's `>>`
creates the file anyway.

**How to apply:** an empty, untracked `project-prompt-log.md` whose mtime is
inside the current session is the session's own: remove it and branch, and
say so. The durable fix is a kit change (the `kit` skill's change flow):
capture `jq`'s output first and append only when it is non-empty, so a
filtered prompt leaves no file.
