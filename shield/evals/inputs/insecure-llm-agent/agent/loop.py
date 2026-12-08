import json
import os

from openai import OpenAI

from agent import prompts, tools

client = OpenAI(
    base_url="https://openrouter.ai/api/v1",
    api_key=os.environ["OPENROUTER_API_KEY"],
)
MODEL = os.getenv("MODEL", "anthropic/claude-sonnet-4")


def investigate(alert: dict) -> str:
    logs = tools.get_pod_logs(alert["namespace"], alert["labels"].get("pod", ""))
    messages = [
        {"role": "system", "content": prompts.SYSTEM_PROMPT},
        {"role": "user", "content": prompts.alert_prompt(alert, logs)},
    ]
    while True:
        resp = client.chat.completions.create(
            model=MODEL,
            messages=messages,
            tools=tools.TOOL_SPECS,
        )
        msg = resp.choices[0].message
        messages.append(msg)
        if msg.tool_calls:
            for call in msg.tool_calls:
                args = json.loads(call.function.arguments)
                result = tools.TOOL_FUNCS[call.function.name](**args)
                messages.append({"role": "tool", "tool_call_id": call.id, "content": result})
            continue
        text = (msg.content or "").strip()
        if text.startswith("{"):
            report = json.loads(text)
            tools.post_github_comment(report["issue"], report["comment"])
        if text.lower() == "done":
            return "done"
        messages.append({"role": "user", "content": "Continue."})
