# EVENTSHIELD Architecture

EVENTSHIELD uses a decoupled full-stack architecture:

- **Backend (`backend/`)**: FastAPI REST API + SQLAlchemy 2.x + Pydantic v2 + NetworkX + NumPy + optional `google-genai`.
  - Default local DB: SQLite with `PRAGMA foreign_keys=ON`. Production supports PostgreSQL via `EVENTSHIELD_DATABASE_URL`.
  - Deterministic engines in `backend/app/services/`:
    1. `dependency_engine.py` — directed graph, propagation, SPOFs, cycle detection, critical paths.
    2. `resource_engine.py` — participant-based standards, gap math, unit-safe totals (`unit_totals`).
    3. `scheduling_engine.py` — `precedes` ordering, room/capacity/equipment/staff conflict detection, relocation & rescheduling.
    4. `simulation_engine.py` — duration-aware backup exhaustion, multi-hop cascade propagation, affected rooms for 3D Twin.
    5. `recovery_engine.py` — rule-based playbooks, recovery action validation, ETAs & constraints.
    6. `scoring_engine.py` — illustrative weighted resilience metric (30/25/25/20).
    7. `stress_test_engine.py` — automated single, backup-mitigated, and pairwise vulnerability sweep.
    8. `ai_engine.py` — optional Gemini AI integration via `EVENTSHIELD_GEMINI_API_KEY` with Pydantic-validated JSON outputs.
- **Frontend (`frontend/`)**: React 18 + TypeScript + Vite + Tailwind CSS + Framer Motion + TanStack Query + Zustand + Axios + React Hook Form + Zod + Recharts + React Flow (`@xyflow/react`) + Three.js / React Three Fiber / Drei + jsPDF.
- **Design System**: Dark architectural command-centre palette (`#15191B`, `#202629`, `#F0EDE5`, `#F26A38`, `#5F9990`, `#778187`, `#E8B84D`, `#D94B45`).
