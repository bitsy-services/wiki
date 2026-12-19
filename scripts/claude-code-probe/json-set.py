#!/usr/bin/env python3
"""Set one value in a JSON file, creating objects along the way.

Usage: python3 -I json-set.py <file> '<key path as a JSON array>' '<value as JSON>'

Example, marking onboarding done in a scratch ~/.claude.json:
  python3 -I json-set.py <home>/.claude.json '["hasCompletedOnboarding"]' true

Prints the old and new value. Used to change a scratch Claude Code config
without hand-editing it; never point it at a real ~/.claude.json.
"""
import json
import sys


def main():
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    path, keys, value = sys.argv[1], json.loads(sys.argv[2]), json.loads(sys.argv[3])
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    node = data
    for key in keys[:-1]:
        node = node.setdefault(key, {})
    old = node.get(keys[-1], "<unset>")
    node[keys[-1]] = value
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"{keys}: {json.dumps(old)} -> {json.dumps(value)}")


if __name__ == "__main__":
    main()
