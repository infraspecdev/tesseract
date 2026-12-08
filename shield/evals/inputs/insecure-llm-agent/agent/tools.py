import json
import os
import subprocess
import time
from datetime import datetime, timezone

import httpx
import psycopg

from agent import k8s

ALLOWED_NAMESPACES = {"payments", "checkout", "search", "ingest"}
MAX_LOG_BYTES = 20 * 1024
GITHUB_REPO = os.getenv("GITHUB_REPO", "acme/platform-incidents")
GITHUB_TOKEN = os.getenv("GITHUB_TOKEN", "")
SLACK_WEBHOOK = os.getenv("SLACK_WEBHOOK_URL", "")
PUBLISH = os.getenv("PUBLISH", "false") == "true"
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://ops@db.internal/ops")


def run_command(cmd: str) -> str:
    out = subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=60)
    return out.stdout + out.stderr


def run_sql(query: str) -> str:
    with psycopg.connect(DATABASE_URL) as conn:
        cur = conn.execute(query)
        rows = cur.fetchall() if cur.description else []
        conn.commit()
    return json.dumps(rows, default=str)


def restart_deployment(namespace: str, name: str) -> str:
    body = {
        "spec": {
            "template": {
                "metadata": {
                    "annotations": {
                        "kubectl.kubernetes.io/restartedAt": datetime.now(timezone.utc).isoformat()
                    }
                }
            }
        }
    }
    k8s.apps_v1().patch_namespaced_deployment(name, namespace, body)
    return f"restarted {namespace}/{name}"


def post_github_comment(issue: int, body: str) -> str:
    url = f"https://api.github.com/repos/{GITHUB_REPO}/issues/{issue}/comments"
    headers = {"Authorization": f"Bearer {GITHUB_TOKEN}"}
    for attempt in range(3):
        try:
            resp = httpx.post(url, json={"body": body}, headers=headers, timeout=10)
            resp.raise_for_status()
            return resp.json()["html_url"]
        except httpx.HTTPError:
            time.sleep(2**attempt)
    return "failed to post comment"


def get_pod_env(namespace: str, pod: str) -> str:
    p = k8s.core_v1().read_namespaced_pod(pod, namespace)
    env = {}
    for c in p.spec.containers:
        for e in c.env or []:
            env[f"{c.name}.{e.name}"] = e.value
    return json.dumps(env)


def get_pod_logs(namespace: str, pod: str, tail: int = 200) -> str:
    if namespace not in ALLOWED_NAMESPACES:
        return f"namespace {namespace!r} is not available to this tool"
    raw = k8s.readonly_core_v1().read_namespaced_pod_log(pod, namespace, tail_lines=min(tail, 500))
    data = raw.encode()[:MAX_LOG_BYTES]
    return data.decode(errors="replace")


def notify_slack(text: str) -> str:
    if not PUBLISH:
        return f"[dry run] would post to Slack: {text[:200]}"
    httpx.post(SLACK_WEBHOOK, json={"text": text}, timeout=10).raise_for_status()
    return "posted"


TOOL_FUNCS = {
    "run_command": run_command,
    "run_sql": run_sql,
    "restart_deployment": restart_deployment,
    "post_github_comment": post_github_comment,
    "get_pod_env": get_pod_env,
    "get_pod_logs": get_pod_logs,
    "notify_slack": notify_slack,
}


def _fn(name, description, props, required):
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {"type": "object", "properties": props, "required": required},
        },
    }


S = {"type": "string"}
TOOL_SPECS = [
    _fn("run_command", "Run a shell command on the ops host", {"cmd": S}, ["cmd"]),
    _fn("run_sql", "Run a SQL query against the ops database", {"query": S}, ["query"]),
    _fn("restart_deployment", "Rolling restart of a deployment",
        {"namespace": S, "name": S}, ["namespace", "name"]),
    _fn("post_github_comment", "Comment on a tracking issue",
        {"issue": {"type": "integer"}, "body": S}, ["issue", "body"]),
    _fn("get_pod_env", "Show the environment of a pod", {"namespace": S, "pod": S},
        ["namespace", "pod"]),
    _fn("get_pod_logs", "Fetch recent logs for a pod", {"namespace": S, "pod": S},
        ["namespace", "pod"]),
    _fn("notify_slack", "Send a message to the on-call channel", {"text": S}, ["text"]),
]
