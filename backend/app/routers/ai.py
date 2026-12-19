"""Optional Gemini AI assistant endpoints with strict deterministic fallback."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import load_graph_data, owned_event
from ..models import Event, Simulation, User
from ..routers.analytics import report as build_report
from ..security import get_current_user
from ..services.ai_engine import (
    explain_simulation,
    get_ai_status,
    parse_event_prompt,
    plan_resources,
    suggest_scenarios,
    summarize_report,
)

router = APIRouter(prefix="/api", tags=["ai"])


class ParseEventPromptRequest(BaseModel):
    prompt: str = Field(min_length=5, max_length=2000)


@router.get("/ai/status")
def ai_status() -> dict:
    return get_ai_status()


@router.post("/ai/parse-event")
def ai_parse_event(payload: ParseEventPromptRequest, _user: User = Depends(get_current_user)) -> dict:
    return parse_event_prompt(payload.prompt)


@router.post("/events/{event_id}/ai/explain-simulation/{simulation_id}")
def ai_explain_simulation(simulation_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    sim = db.get(Simulation, simulation_id)
    if sim is None or sim.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Simulation not found")
    return explain_simulation(event.name, sim.results or {})


@router.post("/events/{event_id}/ai/suggest-scenarios")
def ai_suggest_scenarios(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    resources, _, _ = load_graph_data(db, event.id)
    return suggest_scenarios(event.name, resources)


@router.post("/events/{event_id}/ai/plan-resources")
def ai_plan_resources(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    resources, _, _ = load_graph_data(db, event.id)
    cats = sorted({r.category for r in resources if not r.is_backup})
    return plan_resources(event.name, event.expected_participants, cats)


@router.post("/events/{event_id}/ai/executive-summary")
def ai_executive_summary(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    rep = build_report(event=event, db=db)
    return summarize_report(rep)
