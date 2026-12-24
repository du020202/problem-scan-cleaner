#!/usr/bin/env python3
"""PreToolUse hook for the Supabase execute_sql tool.

Auto-allows a query when it is a single statement that matches a line in
allow.txt and no line in deny.txt, or a single do $$ ... $$ block that matches
no line in deny-do.txt. Otherwise prints nothing, so the normal
permission prompt still applies. When in doubt, it falls through to the prompt.
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def load(name):
    """Return compiled patterns from a list file, or None if the file is unusable."""
    try:
        lines = (HERE / name).read_text(encoding="utf-8").splitlines()
        return [re.compile(l.strip(), re.I) for l in lines
                if l.strip() and not l.strip().startswith("#")]
    except (OSError, re.error):
        return None


def is_allowed(query: str) -> bool:
    allow, deny = load("allow.txt"), load("deny.txt")
    if not allow or deny is None:  # missing or broken list: never auto-allow
        return False
    q = query.strip()
    if q.endswith(";"):
        q = q[:-1].rstrip()
    m = re.match(r"do\s+(\$\w*\$)", q, re.I)
    if m:  # a single do-block: judged by deny-do.txt instead
        tag, body = m.group(1), q[m.end():]
        deny_do = load("deny-do.txt")
        if not deny_do or not body.endswith(tag) or tag in body[: -len(tag)]:
            return False
        return not any(p.search(body) for p in deny_do)
    if ";" in q or "--" in q or "/*" in q:  # one statement, no comments to hide things in
        return False
    if any(p.search(q) for p in deny):
        return False
    return any(p.search(q) for p in allow)


def main() -> None:
    try:
        query = json.load(sys.stdin).get("tool_input", {}).get("query", "")
    except Exception:
        return
    if isinstance(query, str) and is_allowed(query):
        print(json.dumps({
            "hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "permissionDecision": "allow",
                "permissionDecisionReason": "Allowed by the lists in .claude/supabase-sql",
            }
        }))


if __name__ == "__main__":
    main()
