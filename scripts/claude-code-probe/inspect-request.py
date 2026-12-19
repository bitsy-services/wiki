#!/usr/bin/env python3
"""Summarize a Messages API request body captured by fake-api.py.

Usage: python3 -I inspect-request.py <NNNN.json> [--marker TEXT]... [--full-tools]

Prints:
  - the model, max_tokens, stream flag and the anthropic-beta header (from
    the NNNN.meta.json beside the body, when present);
  - every entry of the tools array: name, type, defer_loading, and the
    description length; with --full-tools, the whole definition of every
    tool whose name starts with mcp__;
  - each place a marker string occurs in the system prompt or the messages,
    with 200 characters of context either side (default markers: mcp__,
    MCP, PROBE-INSTRUCTIONS-MARKER, deferred);
  - every tool_use and tool_result block in the messages, with the result's
    length, error flag, and its first and last 300 characters.
"""
import json
import os
import sys

DEFAULT_MARKERS = ["mcp__", "MCP", "PROBE-INSTRUCTIONS-MARKER", "deferred"]


def texts(value, where):
    """Yield (where, text) for every string inside a system/messages value."""
    if isinstance(value, str):
        yield where, value
    elif isinstance(value, list):
        for i, item in enumerate(value):
            yield from texts(item, f"{where}[{i}]")
    elif isinstance(value, dict):
        for key, item in value.items():
            if key in ("text", "content", "input", "tool_use_id", "name") or isinstance(item, (list, dict)):
                yield from texts(item, f"{where}.{key}")


def result_text(content):
    if isinstance(content, str):
        return content
    parts = []
    for block in content or []:
        if isinstance(block, dict):
            if block.get("type") == "text":
                parts.append(block.get("text", ""))
            else:
                parts.append(json.dumps(block))
    return "".join(parts)


def main():
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    path = args[0]
    markers = []
    full_tools = False
    rest = args[1:]
    while rest:
        flag = rest.pop(0)
        if flag == "--marker" and rest:
            markers.append(rest.pop(0))
        elif flag == "--full-tools":
            full_tools = True
        else:
            sys.exit(f"unknown option {flag}")
    markers = markers or DEFAULT_MARKERS
    body = json.load(open(path, encoding="utf-8"))
    meta_path = path[:-5] + ".meta.json"
    beta = None
    if os.path.exists(meta_path):
        meta = json.load(open(meta_path, encoding="utf-8"))
        headers = {k.lower(): v for k, v in meta.get("headers", {}).items()}
        beta = headers.get("anthropic-beta")
    print(f"model={body.get('model')} max_tokens={body.get('max_tokens')} "
          f"stream={body.get('stream')} messages={len(body.get('messages') or [])}")
    print(f"anthropic-beta={beta}")
    tools = body.get("tools") or []
    print(f"tools: {len(tools)}")
    for tool in tools:
        desc = tool.get("description") or ""
        print(f"  - {tool.get('name')} type={tool.get('type')} "
              f"defer_loading={tool.get('defer_loading')} description_chars={len(desc)}")
    if full_tools:
        for tool in tools:
            if str(tool.get("name", "")).startswith("mcp__"):
                print(json.dumps(tool, indent=2, ensure_ascii=False))
    for marker in markers:
        print(f"== occurrences of {marker!r}")
        count = 0
        for where, text in list(texts(body.get("system"), "system")) + list(
                texts(body.get("messages"), "messages")):
            start = 0
            while True:
                i = text.find(marker, start)
                if i < 0:
                    break
                count += 1
                if count <= 12:
                    snippet = text[max(0, i - 200): i + 200].replace("\n", "\\n")
                    print(f"  {where} @{i}: ...{snippet}...")
                start = i + len(marker)
        print(f"  total: {count}")
    print("== tool_use / tool_result blocks")
    for mi, message in enumerate(body.get("messages") or []):
        content = message.get("content")
        if not isinstance(content, list):
            continue
        for block in content:
            if not isinstance(block, dict):
                continue
            if block.get("type") == "tool_use":
                print(f"  messages[{mi}] tool_use id={block.get('id')} name={block.get('name')} "
                      f"input={json.dumps(block.get('input'))}")
            elif block.get("type") == "tool_result":
                text = result_text(block.get("content"))
                print(f"  messages[{mi}] tool_result for={block.get('tool_use_id')} "
                      f"is_error={block.get('is_error')} chars={len(text)}")
                print(f"    first 300: {text[:300]!r}")
                print(f"    last 300: {text[-300:]!r}")


if __name__ == "__main__":
    main()
