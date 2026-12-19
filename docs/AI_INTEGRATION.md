# Optional Gemini AI Integration

EVENTSHIELD integrates Google's official `google-genai` Python SDK in `backend/app/services/ai_engine.py`.

## Configuration
- Environment variable: `EVENTSHIELD_GEMINI_API_KEY`
- Optional model override: `EVENTSHIELD_GEMINI_MODEL` (default: `gemini-3.5-flash-lite`)

## Capabilities
- Natural-language event requirement extraction (Pydantic-validated `ParsedEventDraft`)
- Simulation outcome explanation grounded strictly in calculated backend metrics
- Failure scenario suggestions referencing real event resources
- Resource planning suggestions
- Executive report briefing summarization

## Deterministic Fallback
If `EVENTSHIELD_GEMINI_API_KEY` is unset or the API fails, every AI endpoint returns `ai_available: false` and `mode: "deterministic"` without fabricating responses. Core simulation, scoring, stress testing, scheduling, recovery and PDF export work 100% offline.
