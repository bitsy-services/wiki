#!/usr/bin/env python3
"""A stdio MCP server for watching what a client sends it.

Usage:
  python3 -I mcp-test-server.py --log <file> [--big-chars N] [--name NAME]
                                [--instructions TEXT] [any other arguments]

Speaks newline-delimited JSON-RPC 2.0 on stdin and stdout, as the MCP stdio
transport does. Every line it receives is appended verbatim to the log file,
and so is every line it sends, one JSON object per log line:

  {"t": ..., "event": "start", "argv": [...], "cwd": ..., "env": {...}}
  {"t": ..., "event": "recv", "raw": "<the line exactly as received>"}
  {"t": ..., "event": "send", "raw": "<the line exactly as sent>"}
  {"t": ..., "event": "eof"}

The start record holds the argv and environment the server was launched
with, so a client's variable expansion can be read from it. Arguments the
server does not know are accepted and only logged.

It answers:
  initialize      echoes the client's protocolVersion; declares tools,
                  resources and prompts; sends --instructions as instructions
  ping            an empty result
  tools/list      echo_text (readOnlyHint), delete_note (destructiveHint),
                  big_output (returns about --big-chars characters, or the
                  "chars" argument of the call)
  tools/call      runs one of the three tools
  resources/list, resources/read   one text resource, probe://notes/welcome
  prompts/list, prompts/get        one prompt, summarize_notes(topic)
Any other request gets JSON-RPC error -32601 (method not found).
Notifications (messages without an id) are logged and not answered.
"""
import argparse
import datetime
import json
import os
import sys

DEFAULT_INSTRUCTIONS = (
    "PROBE-INSTRUCTIONS-MARKER. This is a test server. Use echo_text to "
    "repeat text back, and big_output only when asked for a large output."
)

TOOLS = [
    {
        "name": "echo_text",
        "title": "Echo text",
        "description": "Echo back the text it is given, unchanged.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "text": {"type": "string", "description": "The text to echo back."}
            },
            "required": ["text"],
        },
        "annotations": {"readOnlyHint": True},
    },
    {
        "name": "delete_note",
        "title": "Delete note",
        "description": "Delete the note with the given id. The deletion cannot be undone.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "id": {"type": "string", "description": "Id of the note to delete."}
            },
            "required": ["id"],
        },
        "annotations": {"readOnlyHint": False, "destructiveHint": True},
    },
    {
        "name": "big_output",
        "title": "Big output",
        "description": "Return a large block of numbered filler lines, for testing output limits.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "chars": {
                    "type": "integer",
                    "description": "Approximate number of characters to return.",
                }
            },
        },
        "annotations": {"readOnlyHint": True},
    },
]

RESOURCES = [
    {
        "uri": "probe://notes/welcome",
        "name": "welcome",
        "title": "Welcome note",
        "description": "A short note served by the probe server.",
        "mimeType": "text/plain",
    }
]

PROMPTS = [
    {
        "name": "summarize_notes",
        "title": "Summarize notes",
        "description": "Ask for a summary of the notes on a topic.",
        "arguments": [
            {"name": "topic", "description": "The topic to summarize.", "required": True}
        ],
    }
]

FILLER = "the quick brown fox jumps over the lazy dog"


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


class Server:
    def __init__(self, args, argv):
        self.args = args
        self.log_path = args.log
        self.log({"event": "start", "pid": os.getpid(), "argv": argv,
                  "cwd": os.getcwd(), "env": dict(os.environ)})

    def log(self, record):
        record = {"t": now(), **record}
        with open(self.log_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(record, ensure_ascii=False) + "\n")

    def send(self, message):
        line = json.dumps(message, ensure_ascii=False)
        self.log({"event": "send", "raw": line})
        sys.stdout.write(line + "\n")
        sys.stdout.flush()

    def filler(self, chars):
        lines = []
        total = 0
        n = 0
        while total < chars:
            n += 1
            line = f"line {n:06d}: {FILLER}\n"
            lines.append(line)
            total += len(line)
        return "".join(lines)

    def call_tool(self, params):
        name = params.get("name")
        arguments = params.get("arguments") or {}
        if name == "echo_text":
            text = str(arguments.get("text", ""))
            return {"content": [{"type": "text", "text": text}], "isError": False}
        if name == "delete_note":
            note = str(arguments.get("id", ""))
            text = f"Deleted note {note} (test server: nothing was deleted)."
            return {"content": [{"type": "text", "text": text}], "isError": False}
        if name == "big_output":
            chars = arguments.get("chars", self.args.big_chars)
            try:
                chars = int(chars)
            except (TypeError, ValueError):
                chars = self.args.big_chars
            text = self.filler(chars)
            return {"content": [{"type": "text", "text": text}], "isError": False}
        return None

    def handle(self, msg):
        if not isinstance(msg, dict):
            return {"jsonrpc": "2.0", "id": None,
                    "error": {"code": -32600, "message": "Invalid Request"}}
        method = msg.get("method")
        has_id = "id" in msg
        if not has_id:
            return None  # a notification, or a response to us; logged only
        mid = msg["id"]
        params = msg.get("params") or {}

        def ok(result):
            return {"jsonrpc": "2.0", "id": mid, "result": result}

        if method == "initialize":
            return ok({
                "protocolVersion": params.get("protocolVersion", "2025-06-18"),
                "capabilities": {
                    "tools": {"listChanged": False},
                    "resources": {},
                    "prompts": {},
                },
                "serverInfo": {"name": self.args.name, "version": "0.1.0"},
                "instructions": self.args.instructions,
            })
        if method == "ping":
            return ok({})
        if method == "tools/list":
            return ok({"tools": TOOLS})
        if method == "tools/call":
            result = self.call_tool(params)
            if result is None:
                return {"jsonrpc": "2.0", "id": mid,
                        "error": {"code": -32602,
                                  "message": f"Unknown tool: {params.get('name')}"}}
            return ok(result)
        if method == "resources/list":
            return ok({"resources": RESOURCES})
        if method == "resources/read":
            uri = params.get("uri")
            if uri != RESOURCES[0]["uri"]:
                return {"jsonrpc": "2.0", "id": mid,
                        "error": {"code": -32002, "message": f"Resource not found: {uri}"}}
            return ok({"contents": [{"uri": uri, "mimeType": "text/plain",
                                     "text": "Hello from the probe server's welcome note."}]})
        if method == "prompts/list":
            return ok({"prompts": PROMPTS})
        if method == "prompts/get":
            if params.get("name") != "summarize_notes":
                return {"jsonrpc": "2.0", "id": mid,
                        "error": {"code": -32602,
                                  "message": f"Unknown prompt: {params.get('name')}"}}
            topic = (params.get("arguments") or {}).get("topic", "")
            return ok({"description": "Summary request",
                       "messages": [{"role": "user", "content": {
                           "type": "text",
                           "text": f"PROBE-PROMPT-MARKER: summarize the notes about {topic}."}}]})
        return {"jsonrpc": "2.0", "id": mid,
                "error": {"code": -32601, "message": f"Method not found: {method}"}}

    def run(self):
        stdin = sys.stdin.buffer
        while True:
            raw = stdin.readline()
            if not raw:
                self.log({"event": "eof"})
                return
            line = raw.decode("utf-8", errors="replace").rstrip("\r\n")
            self.log({"event": "recv", "raw": line})
            if not line.strip():
                continue
            try:
                msg = json.loads(line)
            except json.JSONDecodeError:
                self.send({"jsonrpc": "2.0", "id": None,
                           "error": {"code": -32700, "message": "Parse error"}})
                continue
            if isinstance(msg, list):
                replies = [r for r in (self.handle(m) for m in msg) if r is not None]
                if replies:
                    self.send(replies)
                continue
            reply = self.handle(msg)
            if reply is not None:
                self.send(reply)


def main():
    parser = argparse.ArgumentParser(add_help=True)
    parser.add_argument("--log", required=True, help="file to append the log to")
    parser.add_argument("--big-chars", type=int, default=120000,
                        help="default size of big_output, in characters")
    parser.add_argument("--name", default="probe-server", help="serverInfo name")
    parser.add_argument("--instructions", default=DEFAULT_INSTRUCTIONS,
                        help="instructions returned from initialize")
    args, _unknown = parser.parse_known_args()
    Server(args, sys.argv).run()


if __name__ == "__main__":
    main()
