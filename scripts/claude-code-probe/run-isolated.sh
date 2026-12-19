#!/usr/bin/env bash
# Run the Claude Code binary isolated, as README.md describes, and print the
# exact command first.
#
# Usage:
#   PROBE=<scratch folder> CLAUDE_BIN=<claude binary> \
#     run-isolated.sh <mode> <project-dir> [NAME=value ...] -- [claude args...]
#
# PROBE must hold home/, stubs/ (from make-browser-stubs.py) and tmp/.
# Modes:
#   net0        no network at all (unshare --map-current-user --net), for
#               claude mcp add/list/get/remove
#   api:PORT    fake-api.py on PORT answers the model; a fake ANTHROPIC_API_KEY;
#               HTTPS_PROXY and HTTP_PROXY point at the same port, which
#               refuses and logs any attempt to reach another host
#   oauth:PORT  as api:PORT, but signed in with a fake CLAUDE_CODE_OAUTH_TOKEN,
#               as a subscription is, and no ANTHROPIC_API_KEY
#   loc:PORT    no credentials, the refusing proxy on PORT; for reaching a
#               local endpoint such as a test HTTP server
# NAME=value pairs go on the env -i line after the defaults, so they can
# override them.
set -u
: "${PROBE:?set PROBE to a scratch folder holding home/, stubs/ and tmp/}"
: "${CLAUDE_BIN:?set CLAUDE_BIN to the claude binary}"
if [ $# -lt 2 ]; then
  sed -n '2,22p' "$0"
  exit 2
fi
mode=$1
dir=$2
shift 2
extra=()
while [ $# -gt 0 ] && [ "$1" != "--" ]; do
  extra+=("$1")
  shift
done
[ $# -gt 0 ] && shift
base=(env -i -C "$dir" HOME="$PROBE/home" PATH="$PROBE/stubs:/usr/bin:/bin"
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 CLAUDE_CODE_TMPDIR="$PROBE/tmp")
case "$mode" in
  net0)
    cmd=(unshare --map-current-user --net "${base[@]}" "${extra[@]}" "$CLAUDE_BIN" "$@") ;;
  api:*)
    port=${mode#api:}
    cmd=("${base[@]}" ANTHROPIC_BASE_URL="http://127.0.0.1:$port"
         ANTHROPIC_API_KEY=sk-ant-api03-fake-probe-key-not-real-0000
         HTTPS_PROXY="http://127.0.0.1:$port" HTTP_PROXY="http://127.0.0.1:$port"
         NO_PROXY=127.0.0.1,localhost "${extra[@]}" "$CLAUDE_BIN" "$@") ;;
  oauth:*)
    port=${mode#oauth:}
    cmd=("${base[@]}" ANTHROPIC_BASE_URL="http://127.0.0.1:$port"
         CLAUDE_CODE_OAUTH_TOKEN=sk-ant-oat01-fake-probe-token-not-real-0000
         HTTPS_PROXY="http://127.0.0.1:$port" HTTP_PROXY="http://127.0.0.1:$port"
         NO_PROXY=127.0.0.1,localhost "${extra[@]}" "$CLAUDE_BIN" "$@") ;;
  loc:*)
    port=${mode#loc:}
    cmd=("${base[@]}" HTTPS_PROXY="http://127.0.0.1:$port" HTTP_PROXY="http://127.0.0.1:$port"
         NO_PROXY=127.0.0.1,localhost "${extra[@]}" "$CLAUDE_BIN" "$@") ;;
  *)
    echo "unknown mode: $mode" >&2
    exit 2 ;;
esac
printf '+'
printf ' %q' "${cmd[@]}"
printf '\n'
exec "${cmd[@]}"
