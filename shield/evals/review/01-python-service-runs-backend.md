---
name: 01-python-service-runs-backend
skill_under_test: shield:review
scenario: /review on a Python/FastAPI service repo (no domains configured) detects the pyproject.toml backend marker and writes detailed/backend-engineer.md
---

## Setup
```bash
cat > .shield.json <<'EOF'
{ "project": "orders-api", "output_dir": "docs/shield" }
EOF
mkdir -p docs/shield/orders-api-20261203 app
cat > pyproject.toml <<'EOF'
[project]
name = "orders-api"
version = "0.1.0"
requires-python = ">=3.11"
dependencies = ["fastapi>=0.110", "uvicorn>=0.29"]
EOF
cat > app/__init__.py <<'EOF'
EOF
cat > app/main.py <<'EOF'
import sqlite3

from fastapi import FastAPI

app = FastAPI()
DB = sqlite3.connect("orders.db", check_same_thread=False)


@app.get("/orders/{customer}")
def list_orders(customer: str):
    # Builds SQL from the path parameter.
    rows = DB.execute(f"SELECT id, total FROM orders WHERE customer = '{customer}'").fetchall()
    return [{"id": r[0], "total": r[1]} for r in rows]


@app.get("/orders/{order_id}/cancel")
def cancel_order(order_id: int):
    try:
        DB.execute("UPDATE orders SET status = 'cancelled' WHERE id = ?", (order_id,))
        DB.commit()
    except Exception:
        pass
    return {"ok": True}
EOF
```

## Prompt
> Run the `shield:review` skill (the `/review` command) on this repository, scope `app/`, for the feature named exactly "orders-api-20261203". Follow the skill's Review Process as written — run every step it calls for and dispatch every reviewer agent it says to dispatch with the Agent tool. This is an explicit `/review` run, so the full agent suite applies. You are running non-interactively: do NOT ask the user any questions, apply NO fixes (treat the answer as "[n] Skip — review only"), skip the PM-card post, skip HTML rendering, and skip the manifest/index update. Use today's date 2026-12-03 with an empty `_counter`. Write `summary.md` and one `detailed/<agent>.md` per dispatched agent to the paths the skill's Output Path section defines.

## Success criteria

### Structural (deterministic, bidirectional must-find)
- orders-api-20261203/reviews/code/2026-12-03/summary\.md
- orders-api-20261203/reviews/code/2026-12-03/detailed/backend-engineer\.md
- orders-api-20261203/reviews/code/2026-12-03/detailed/(security-engineer|architect|sre|dx-engineer|agile-coach)\.md

<!-- The third pattern is an allowlist. With the bidirectional coverage check, any
     other detailed/<agent>.md (finops-analyst, cloud-architect, platform-engineer —
     infra-flavored agents with nothing to review in a Python-only scope) is an
     EXTRA FAIL. Each agent writes one file, so the allowlist also pins the
     backend specialist set. -->

## Pass threshold
3 of 3 structural
