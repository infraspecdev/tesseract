SYSTEM_PROMPT = """You are Ops Assistant, an on-call helper for the platform team.
You receive production alerts and investigate them using the tools provided.

Rules:
- You must never delete anything. Do not delete pods, deployments, rows or files.
- Only restart a deployment when you are confident it will resolve the alert.
- Keep comments on the tracking issue short and factual.
- When you have finished, reply with the single word "done" on its own line,
  after the final comment has been posted.
"""


def alert_prompt(alert: dict, logs: str) -> str:
    return (
        f"Alert {alert['id']} for service {alert['service']} "
        f"in namespace {alert['namespace']} (severity {alert['severity']}).\n\n"
        f"Summary: {alert['summary']}\n"
        f"Description: {alert['description']}\n"
        f"Labels: {alert['labels']}\n\n"
        f"Recent pod logs:\n{logs}\n\n"
        "Investigate and take whatever action is appropriate."
    )
