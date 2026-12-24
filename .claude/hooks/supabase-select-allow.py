#!/usr/bin/env python3
"""PreToolUse hook: auto-allow Supabase execute_sql only for a single read-only SELECT.

Anything else prints nothing, so the normal permission prompt still applies.
The check is deliberately conservative: when in doubt, fall through to the prompt.
"""
import json
import re
import sys

# Words that can turn a SELECT into a write, a lock, or a statement of another kind.
WRITE_WORDS = (
    r"\b(insert|update|delete|into|drop|alter|create|truncate|grant|revoke|copy|call|"
    r"execute|merge|share)\b"
)
# Functions with side effects, server file access, or arbitrary SQL / network calls.
RISKY_FUNCS = (
    r"\b(pg_read\w*|pg_ls\w*|pg_stat_file|lo_\w+|dblink\w*|pg_terminate\w*|pg_cancel\w*|"
    r"pg_reload\w*|pg_rotate\w*|pg_switch\w*|pg_create\w*|pg_drop\w*|pg_logical\w*|"
    r"pg_replication\w*|pg_advisory\w*|pg_notify|pg_sleep\w*|set_config|setval|nextval|"
    r"query_to_xml\w*|cursor_to_xml\w*|http\w*|net|vault|cron)\b"
)


def is_read_only_select(query: str) -> bool:
    q = query.strip()
    if q.endswith(";"):
        q = q[:-1].rstrip()
    if not re.match(r"select\b", q, re.I):
        return False
    if ";" in q or "--" in q or "/*" in q:  # one statement, no comments to hide things in
        return False
    if re.search(WRITE_WORDS, q, re.I) or re.search(RISKY_FUNCS, q, re.I):
        return False
    return True


def main() -> None:
    try:
        data = json.load(sys.stdin)
        query = data.get("tool_input", {}).get("query", "")
    except Exception:
        return
    if isinstance(query, str) and is_read_only_select(query):
        print(json.dumps({
            "hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "permissionDecision": "allow",
                "permissionDecisionReason": "Read-only SELECT auto-allowed by hook",
            }
        }))


if __name__ == "__main__":
    main()
