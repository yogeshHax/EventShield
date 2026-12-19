"""Optional Gemini AI Engine using the official google-genai SDK.

AI strictly explains deterministic engine outputs or drafts Pydantic-validated event
configurations. All core simulations work offline without EVENTSHIELD_GEMINI_API_KEY.
When unavailable, returns clear deterministic status and NEVER fabricates AI text.
"""
from __future__ import annotations

import json
import logging
from typing import Any

from pydantic import BaseModel, Field

from ..config import settings

logger = logging.getLogger("eventshield.ai")


class ParsedEventDraft(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    category: str = Field(default="Hackathon", max_length=80)
    description: str = Field(default="", max_length=2000)
    expected_participants: int = Field(default=150, ge=1, le=500_000)
    teams_count: int = Field(default=0, ge=0, le=50_000)
    mentors_count: int = Field(default=0, ge=0, le=5_000)
    judges_count: int = Field(default=0, ge=0, le=5_000)
    staff_count: int = Field(default=0, ge=0, le=10_000)
    rooms_count: int = Field(default=4, ge=1, le=200)
    duration_hours: int = Field(default=24, ge=1, le=168)
    venue_capacity: int = Field(default=200, ge=1, le=1_000_000)
    food_stations: int = Field(default=1, ge=0, le=100)
    notes: list[str] = Field(default_factory=list)


class AIScenarioSuggestion(BaseModel):
    name: str = Field(max_length=160)
    description: str = Field(max_length=400)
    target_resource_names: list[str] = Field(default_factory=list)
    severity: float = Field(default=1.0, ge=0.1, le=1.0)
    duration_minutes: int = Field(default=90, ge=5, le=1440)
    rationale: str = Field(default="", max_length=500)


class AIScenarioList(BaseModel):
    scenarios: list[AIScenarioSuggestion] = Field(default_factory=list)


class AIResourcePlanItem(BaseModel):
    name: str = Field(max_length=120)
    category: str = Field(max_length=40)
    recommended_quantity: float = Field(ge=0)
    unit: str = Field(max_length=40)
    priority: str = Field(default="high")
    reason: str = Field(default="", max_length=300)


class AIResourcePlan(BaseModel):
    items: list[AIResourcePlanItem] = Field(default_factory=list)


def get_ai_status() -> dict[str, Any]:
    sdk_installed = False
    try:
        from google import genai  # noqa: F401

        sdk_installed = True
    except Exception:
        sdk_installed = False
    configured = settings.ai_configured
    return {
        "ai_available": bool(configured and sdk_installed),
        "api_key_configured": configured,
        "sdk_installed": sdk_installed,
        "model": settings.gemini_model,
        "mode": "gemini" if (configured and sdk_installed) else "deterministic",
        "env_var": "EVENTSHIELD_GEMINI_API_KEY",
        "message": (
            f"Gemini AI ready ({settings.gemini_model})."
            if (configured and sdk_installed)
            else (
                "EVENTSHIELD_GEMINI_API_KEY is not configured. Running in deterministic mode; "
                "all simulations, scoring, recovery and scheduling work offline."
                if not configured
                else "google-genai SDK is not installed. Running in deterministic mode."
            )
        ),
    }


def _client():
    from google import genai

    return genai.Client(api_key=settings.gemini_api_key.strip())


def _generate_text(prompt: str) -> str:
    client = _client()
    response = client.models.generate_content(
        model=settings.gemini_model,
        contents=prompt,
    )
    return (response.text or "").strip()


def _generate_json(prompt: str, schema_cls: type[BaseModel]) -> BaseModel:
    from google.genai import types

    client = _client()
    response = client.models.generate_content(
        model=settings.gemini_model,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=schema_cls,
        ),
    )
    raw = (response.text or "{}").strip()
    return schema_cls.model_validate(json.loads(raw))


def parse_event_prompt(user_prompt: str) -> dict[str, Any]:
    """Extract structured event requirements from natural language using Gemini (or report unavailable)."""
    status = get_ai_status()
    if not status["ai_available"]:
        return {
            "ai_available": False,
            "mode": "deterministic",
            "message": status["message"],
            "draft": None,
        }
    try:
        prompt = (
            "Extract structured event planning parameters from the organiser request below. "
            "Use conservative, realistic defaults when fields are omitted.\n\n"
            f"Request: {user_prompt}"
        )
        draft = _generate_json(prompt, ParsedEventDraft)
        return {
            "ai_available": True,
            "mode": "gemini",
            "model": settings.gemini_model,
            "draft": draft.model_dump(),
        }
    except Exception as exc:
        logger.warning("Gemini parse_event_prompt failed: %s", exc)
        return {
            "ai_available": False,
            "mode": "deterministic",
            "message": "AI request failed; please enter event details manually.",
            "draft": None,
        }


def explain_simulation(event_name: str, sim_results: dict[str, Any]) -> dict[str, Any]:
    """Explain a deterministic simulation result using Gemini, with deterministic summary fallback."""
    status = get_ai_status()
    if not status["ai_available"]:
        return {
            "ai_available": False,
            "mode": "deterministic",
            "message": status["message"],
            "explanation": None,
            "deterministic_summary": sim_results.get("summary", ""),
        }
    try:
        context = {
            "event": event_name,
            "scenario_name": sim_results.get("scenario_name"),
            "targets": sim_results.get("target_names"),
            "severity": sim_results.get("severity"),
            "duration_minutes": sim_results.get("duration_minutes"),
            "impact_score": sim_results.get("impact_score"),
            "resilience_before": sim_results.get("resilience_before"),
            "resilience_after": sim_results.get("resilience_after"),
            "affected_counts": sim_results.get("affected_counts"),
            "top_recovery_actions": [r.get("action") for r in sim_results.get("recovery_plan", [])[:5]],
            "schedule_counts": sim_results.get("schedule", {}).get("counts"),
        }
        prompt = (
            "You are EVENTSHIELD's operations briefing assistant. Explain the deterministic simulation "
            "results below in clear, concise, actionable language for an event organiser. Do NOT invent "
            "numbers or override the calculated resilience score.\n\n"
            f"Data:\n{json.dumps(context, indent=2)}"
        )
        return {
            "ai_available": True,
            "mode": "gemini",
            "model": settings.gemini_model,
            "explanation": _generate_text(prompt),
            "deterministic_summary": sim_results.get("summary", ""),
        }
    except Exception as exc:
        logger.warning("Gemini explain_simulation failed: %s", exc)
        return {
            "ai_available": False,
            "mode": "deterministic",
            "message": "AI explanation unavailable; showing deterministic summary.",
            "explanation": None,
            "deterministic_summary": sim_results.get("summary", ""),
        }


def suggest_scenarios(event_name: str, resources: list[Any]) -> dict[str, Any]:
    status = get_ai_status()
    primaries = [r.name for r in resources if not r.is_backup]
    if not status["ai_available"]:
        return {
            "ai_available": False,
            "mode": "deterministic",
            "message": status["message"],
            "scenarios": [],
        }
    try:
        prompt = (
            f"Propose 4 realistic high-value failure scenarios for event '{event_name}'. "
            f"Only reference target resource names from this list: {primaries}."
        )
        parsed = _generate_json(prompt, AIScenarioList)
        return {
            "ai_available": True,
            "mode": "gemini",
            "model": settings.gemini_model,
            "scenarios": [s.model_dump() for s in parsed.scenarios],
        }
    except Exception as exc:
        logger.warning("Gemini suggest_scenarios failed: %s", exc)
        return {
            "ai_available": False,
            "mode": "deterministic",
            "message": "AI scenario generation unavailable.",
            "scenarios": [],
        }


def plan_resources(event_name: str, participants: int, existing_categories: list[str]) -> dict[str, Any]:
    status = get_ai_status()
    if not status["ai_available"]:
        return {
            "ai_available": False,
            "mode": "deterministic",
            "message": status["message"],
            "items": [],
        }
    try:
        prompt = (
            f"Suggest practical event resources and quantities for '{event_name}' with "
            f"{participants} participants. Existing categories: {existing_categories}."
        )
        parsed = _generate_json(prompt, AIResourcePlan)
        return {
            "ai_available": True,
            "mode": "gemini",
            "model": settings.gemini_model,
            "items": [i.model_dump() for i in parsed.items],
        }
    except Exception as exc:
        logger.warning("Gemini plan_resources failed: %s", exc)
        return {
            "ai_available": False,
            "mode": "deterministic",
            "message": "AI resource planning unavailable.",
            "items": [],
        }


def summarize_report(report_payload: dict[str, Any]) -> dict[str, Any]:
    status = get_ai_status()
    if not status["ai_available"]:
        return {
            "ai_available": False,
            "mode": "deterministic",
            "message": status["message"],
            "executive_summary": None,
        }
    try:
        compact = {
            "event": report_payload.get("event", {}).get("name"),
            "participants": report_payload.get("event", {}).get("expected_participants"),
            "resilience": report_payload.get("resilience", {}).get("overall"),
            "label": report_payload.get("resilience", {}).get("label"),
            "shortages": [i.get("name") for i in report_payload.get("gaps", {}).get("shortage_items", [])[:6]],
            "spofs": [s.get("name") for s in report_payload.get("dependency", {}).get("single_points_of_failure", [])[:5]],
            "latest_simulation": (report_payload.get("latest_simulation") or {}).get("summary"),
        }
        prompt = (
            "Write a concise 4-6 sentence executive resilience briefing based strictly on the "
            "deterministic JSON metrics below. Include a brief reminder that scores are illustrative "
            "planning aids, not safety certifications.\n\n"
            f"{json.dumps(compact, indent=2)}"
        )
        return {
            "ai_available": True,
            "mode": "gemini",
            "model": settings.gemini_model,
            "executive_summary": _generate_text(prompt),
        }
    except Exception as exc:
        logger.warning("Gemini summarize_report failed: %s", exc)
        return {
            "ai_available": False,
            "mode": "deterministic",
            "message": "AI executive summary unavailable.",
            "executive_summary": None,
        }
