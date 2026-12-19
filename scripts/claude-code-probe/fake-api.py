#!/usr/bin/env python3
"""A fake Anthropic Messages API on 127.0.0.1 that records every request.

Usage:
  python3 -I fake-api.py --out <dir> [--port N] [--answer]
                         [--step TOOL_NAME=JSON_INPUT]... [--final-text TEXT]
                         [--count-tokens error|chars4|N]

Point Claude Code at it with ANTHROPIC_BASE_URL=http://127.0.0.1:<port>.

It writes its port and process id to <dir>/port and <dir>/pid, so a script
can stop it with kill "$(cat <dir>/pid)".

Every request is numbered. Its body is saved as <dir>/NNNN.json (pretty-
printed when it parses as JSON, raw bytes otherwise), its method, path,
headers and the reply sent as <dir>/NNNN.meta.json, and a one-line summary
is appended to <dir>/requests.log.

Replies:
  - With no --step and no --answer, every request gets HTTP 400 with an
    Anthropic-style error body, so nothing is answered and the client stops.
  - With --answer or one or more --step, POST /v1/messages plays a script
    (with --answer alone, the script is just --final-text). A request
    that carries a non-empty "tools" array (the agent loop) is answered
    with step k as a tool_use block, where k is the number of assistant
    turns in the request that already contain a tool_use; once the steps
    run out it is answered with --final-text and stop_reason end_turn.
    A request without tools (a side query) gets a short text reply.
    Replies are server-sent events when the request has "stream": true,
    and a JSON message otherwise.
  - POST /v1/messages/count_tokens gets 400 by default; with
    --count-tokens chars4 an input_tokens estimate of the body's characters
    / 4; with --count-tokens N (an integer) always N.

It doubles as a refusing proxy. If HTTPS_PROXY / HTTP_PROXY point at it
(with NO_PROXY=127.0.0.1,localhost), any attempt to reach another host
arrives as CONNECT or as an absolute URL; it is logged to
<dir>/proxy-attempts.log and refused with 403, so nothing leaves the machine
by that route and every attempt is on record.
"""
import argparse
import datetime
import json
import os
import sys
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


class State:
    def __init__(self, args):
        self.args = args
        self.lock = threading.Lock()
        self.counter = 0
        self.steps = []
        for step in args.step or []:
            name, _, raw = step.partition("=")
            self.steps.append((name, json.loads(raw) if raw else {}))

    def next_number(self):
        with self.lock:
            self.counter += 1
            return self.counter

    def append(self, filename, line):
        with self.lock:
            with open(os.path.join(self.args.out, filename), "a", encoding="utf-8") as f:
                f.write(line + "\n")


def sse(events):
    out = []
    for name, data in events:
        out.append(f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n")
    return "".join(out).encode("utf-8")


def message_events(n, model, block, stop_reason):
    if block["type"] == "tool_use":
        start = dict(block, input={})
        delta = {"type": "input_json_delta",
                 "partial_json": json.dumps(block["input"], ensure_ascii=False)}
    else:
        start = {"type": "text", "text": ""}
        delta = {"type": "text_delta", "text": block["text"]}
    return [
        ("message_start", {"type": "message_start", "message": {
            "id": f"msg_fake_{n:04d}", "type": "message", "role": "assistant",
            "model": model, "content": [], "stop_reason": None, "stop_sequence": None,
            "usage": {"input_tokens": 100, "output_tokens": 1,
                      "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0}}}),
        ("content_block_start", {"type": "content_block_start", "index": 0,
                                 "content_block": start}),
        ("content_block_delta", {"type": "content_block_delta", "index": 0, "delta": delta}),
        ("content_block_stop", {"type": "content_block_stop", "index": 0}),
        ("message_delta", {"type": "message_delta",
                           "delta": {"stop_reason": stop_reason, "stop_sequence": None},
                           "usage": {"output_tokens": 20}}),
        ("message_stop", {"type": "message_stop"}),
    ]


def message_json(n, model, block, stop_reason):
    return {"id": f"msg_fake_{n:04d}", "type": "message", "role": "assistant",
            "model": model, "content": [block], "stop_reason": stop_reason,
            "stop_sequence": None,
            "usage": {"input_tokens": 100, "output_tokens": 20,
                      "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0}}


def tool_rounds(body):
    rounds = 0
    for message in body.get("messages") or []:
        content = message.get("content")
        if message.get("role") == "assistant" and isinstance(content, list):
            if any(isinstance(b, dict) and b.get("type") == "tool_use" for b in content):
                rounds += 1
    return rounds


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "fake-api/0.1"

    def log_message(self, fmt, *args):
        self.server.state.append("server.log", f"{now()} {self.address_string()} {fmt % args}")

    # --- proxy refusal -------------------------------------------------
    def refuse_proxy(self, target):
        self.server.state.append("proxy-attempts.log",
                                 f"{now()} {self.command} {target}")
        body = b"fake-api: refused, nothing leaves this machine\n"
        self.send_response(403)
        self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)
        self.close_connection = True

    def do_CONNECT(self):
        self.refuse_proxy(self.path)

    def local_path(self):
        if self.path.startswith(("http://", "https://")):
            parsed = urllib.parse.urlsplit(self.path)
            if parsed.hostname not in LOCAL_HOSTS:
                self.refuse_proxy(self.path)
                return None
            return parsed.path + (("?" + parsed.query) if parsed.query else "")
        return self.path

    # --- recording -----------------------------------------------------
    def record(self, n, path, raw):
        state = self.server.state
        body = None
        try:
            body = json.loads(raw) if raw else None
            with open(os.path.join(state.args.out, f"{n:04d}.json"), "w", encoding="utf-8") as f:
                json.dump(body, f, indent=2, ensure_ascii=False)
        except (json.JSONDecodeError, UnicodeDecodeError):
            with open(os.path.join(state.args.out, f"{n:04d}.json"), "wb") as f:
                f.write(raw)
        return body

    def write_meta(self, n, path, reply):
        state = self.server.state
        meta = {"n": n, "t": now(), "method": self.command, "path": path,
                "headers": dict(self.headers.items()), "reply": reply}
        with open(os.path.join(state.args.out, f"{n:04d}.meta.json"), "w", encoding="utf-8") as f:
            json.dump(meta, f, indent=2, ensure_ascii=False)

    def respond(self, status, payload, content_type="application/json", extra=None):
        data = payload if isinstance(payload, bytes) else json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("request-id", "req_fake")
        for key, value in (extra or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(data)

    def error(self, status, kind, message):
        return status, {"type": "error", "error": {"type": kind, "message": message}}

    # --- dispatch ------------------------------------------------------
    def handle_any(self):
        path = self.local_path()
        if path is None:
            return
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b""
        state = self.server.state
        n = state.next_number()
        body = self.record(n, path, raw)
        route = path.split("?")[0]
        summary = {"n": n, "method": self.command, "path": path}
        if isinstance(body, dict):
            summary["model"] = body.get("model")
            summary["stream"] = body.get("stream")
            tools = body.get("tools") or []
            summary["tools"] = len(tools)
            summary["messages"] = len(body.get("messages") or [])

        if self.command == "POST" and route == "/v1/messages/count_tokens":
            mode = state.args.count_tokens
            if mode == "chars4" or mode.isdigit():
                estimate = int(mode) if mode.isdigit() else max(1, len(raw) // 4)
                reply = {"status": 200, "kind": "count_tokens", "input_tokens": estimate}
                self.write_meta(n, path, reply)
                state.append("requests.log", json.dumps(dict(summary, reply=reply)))
                self.respond(200, {"input_tokens": estimate})
                return
            status, payload = self.error(400, "invalid_request_error",
                                         "fake-api: count_tokens is not answered")
        elif self.command == "POST" and route == "/v1/messages" and (state.steps or state.args.answer):
            self.scripted(n, path, body if isinstance(body, dict) else {}, summary)
            return
        elif self.command == "POST" and route == "/v1/messages":
            status, payload = self.error(400, "invalid_request_error",
                                         "fake-api: this server only records requests")
        else:
            status, payload = self.error(404, "not_found_error",
                                         f"fake-api: no route for {self.command} {route}")
        reply = {"status": status, "body": payload}
        self.write_meta(n, path, reply)
        state.append("requests.log", json.dumps(dict(summary, reply={"status": status})))
        self.respond(status, payload)

    def scripted(self, n, path, body, summary):
        state = self.server.state
        model = body.get("model") or "claude-fake"
        if body.get("tools"):
            k = tool_rounds(body)
            if k < len(state.steps):
                name, tool_input = state.steps[k]
                block = {"type": "tool_use", "id": f"toolu_fake_{n:04d}",
                         "name": name, "input": tool_input}
                stop = "tool_use"
            else:
                block = {"type": "text", "text": state.args.final_text}
                stop = "end_turn"
        else:
            block = {"type": "text", "text": "fake-api: side reply"}
            stop = "end_turn"
        reply = {"status": 200, "stream": bool(body.get("stream")), "block": block,
                 "stop_reason": stop}
        self.write_meta(n, path, reply)
        state.append("requests.log", json.dumps(dict(summary, reply={
            "status": 200, "type": block["type"], "name": block.get("name")})))
        if body.get("stream"):
            data = sse(message_events(n, model, block, stop))
            self.respond(200, data, content_type="text/event-stream",
                         extra={"Cache-Control": "no-cache"})
        else:
            self.respond(200, message_json(n, model, block, stop))

    do_GET = handle_any
    do_POST = handle_any
    do_PUT = handle_any
    do_DELETE = handle_any
    do_HEAD = handle_any


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True, help="directory for the captures")
    parser.add_argument("--port", type=int, default=0, help="port on 127.0.0.1 (0 picks one)")
    parser.add_argument("--step", action="append",
                        help="TOOL_NAME=JSON_INPUT; one tool_use reply per agent turn")
    parser.add_argument("--final-text", default="fake-api: done",
                        help="text of the reply after the last step")
    parser.add_argument("--answer", action="store_true",
                        help="answer /v1/messages (with --final-text) even with no --step")
    parser.add_argument("--count-tokens", default="error",
                        help="error (HTTP 400), chars4 (body length / 4), or a fixed integer")
    args = parser.parse_args()
    os.makedirs(args.out, exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    server.state = State(args)
    port = server.server_address[1]
    with open(os.path.join(args.out, "port"), "w") as f:
        f.write(f"{port}\n")
    with open(os.path.join(args.out, "pid"), "w") as f:
        f.write(f"{os.getpid()}\n")
    print(f"fake-api listening on http://127.0.0.1:{port}, saving to {args.out}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
