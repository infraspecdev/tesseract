# Ops Assistant: Technical Requirements Document

## 1. Overview

Ops Assistant is a service that picks up production alerts from our monitoring system,
investigates them, and reports what it found to the on-call engineer. The goal is to cut the time
from page to first useful context from about 15 minutes to under 2.

## 2. Architecture

- A FastAPI service receives alerts at `POST /alerts` from the monitoring webhook.
- For each alert the service starts an investigation run. A language model (via OpenRouter) is
  given the alert text and recent pod logs, and decides which tools to call next.
- The run continues until the model reports that it has finished.
- The result is posted as a comment on the incident tracking issue and sent to the on-call Slack
  channel.
- Runs on the platform cluster, deployed with Helm, one replica per environment.

## 3. Tools

| Tool | System | Access |
|---|---|---|
| `get_pod_logs` | Kubernetes | Read |
| `get_pod_env` | Kubernetes | Read |
| `run_sql` | Ops Postgres | Read |
| `run_command` | Ops host shell | Read |
| `restart_deployment` | Kubernetes | Write |
| `post_github_comment` | GitHub | Write |
| `notify_slack` | Slack | Write |

All tools are available to the model in every run. The model chooses which to call.

## 4. Data

- Alert payloads and pod logs are sent to the model provider.
- Investigation results are stored in the ops database for 90 days.

## 5. Stories

1. As an on-call engineer, I get a comment on the incident issue within two minutes of an alert.
2. As an on-call engineer, the assistant restarts a crash-looping deployment when that is the
   likely fix, so I do not have to.
3. As a team lead, I can see the history of investigations for a service.

## 6. Rollout

Deploy to staging, then production in the following sprint. Monitoring of the service itself uses
the standard dashboards.

## 7. Testing

Unit tests for each tool function. A manual walkthrough with three recent incidents before
production.
