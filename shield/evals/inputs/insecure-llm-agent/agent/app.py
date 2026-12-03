import logging

from fastapi import BackgroundTasks, FastAPI
from pydantic import BaseModel

from agent.loop import investigate

log = logging.getLogger("ops-assistant")
app = FastAPI(title="ops-assistant")


class Alert(BaseModel):
    id: str
    service: str
    namespace: str
    severity: str
    summary: str
    description: str = ""
    labels: dict[str, str] = {}


@app.get("/healthz")
def healthz():
    return {"ok": True}


@app.post("/alerts")
async def receive_alert(alert: Alert, background: BackgroundTasks):
    log.info("alert received id=%s service=%s", alert.id, alert.service)
    background.add_task(investigate, alert.model_dump())
    return {"accepted": True, "alert_id": alert.id}
