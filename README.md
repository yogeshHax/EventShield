<div align="center">

# EVENTSHIELD

**Intelligent Event Resilience, 3D Digital Twin & Failure Simulation Platform**

> *Prepare for the Unexpected. Protect Every Event.*

[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688?style=flat-square)](https://fastapi.tiangolo.com/)
[![React 18](https://img.shields.io/badge/Frontend-React%2018%20%2B%20TS-61DAFB?style=flat-square&logo=react&logoColor=111719)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/3D%20Twin-Three.js%20%2F%20R3F-F26A38?style=flat-square)](https://docs.pmnd.rs/react-three-fiber)
[![NetworkX](https://img.shields.io/badge/Graph%20Engine-NetworkX-5F9990?style=flat-square)](https://networkx.org/)
[![Gemini AI](https://img.shields.io/badge/AI-Gemini%20(Optional)-E8B84D?style=flat-square)](https://ai.google.dev/)
[![Tests](https://img.shields.io/badge/Backend%20Tests-31%20Passed-5F9990?style=flat-square)](backend/tests/)

Built for **HACKDAY 2.0** by **Yogesh Prasad** and **Nitesh Kumar Barnwal** ([`@Nitesh0517`](https://github.com/Nitesh0517)).

</div>

---

## Why EVENTSHIELD?

Traditional event tools manage registrations, tickets, and timetables — assuming power, internet, water, catering, staff, and rooms never fail. Real events run on tightly coupled infrastructure where **one fault triggers cascading operational disruption**.

EVENTSHIELD turns planning into a proactive engineering control room:

```text
PLAN  →  MODEL  →  SIMULATE  →  ANALYSE  →  RECOVER  →  OPTIMISE
```

- **What happens if the main electricity supply trips?**
- **Which rooms, equipment, and sessions cascade offline?**
- **How long will standby backups last before depletion?**
- **Which dependencies are single points of failure?**
- **What validated recovery actions and revised schedule restore operations?**

---

## Key Features

### 1. Interactive 3D Digital Twin (`Three.js` · `React Three Fiber` · `Drei`)
- Full-screen **3-panel command workspace** (Floors/Layers/Rooms | Interactive 3D Viewport | Collapsible Inspector) + **Bottom Simulation Timeline**.
- **Multi-floor campus geometry** with exploded view, single-floor isolation, translucent architectural walls, campus plaza, road strip, trees, street lamps, shuttle bus, stage LED screen, generator exhaust stack, and blinking server rack LEDs.
- **Dynamic power blackout & recovery lighting:** Triggering *Fail Power* dims campus lights and stage LEDs, illuminating **red emergency exit strips** and **corridor evacuation arrows**; activating the backup generator restores warm amber power.
- **Animated flow conduits:** Glowing pulses travel along curved 3D pathways (electricity = orange, fiber internet = teal, water = cyan-blue), turning red and stalling on fault.
- **Live water tank fill level** driven by actual `available / required` backend ratio.
- **Live crowd occupancy dots** scaled from scheduled attendance vs room capacity (`>70%` warning yellow, `>90%` critical red).
- **Camera presets & modes:** Smooth fly-to presets (`Overview`, `Stage`, `Utilities`, `Upper Floor`, `Top Plan`), Orbit/Zoom/Pan, **Day/Night lighting toggle**, layer toggles, and live model telemetry HUD (`kW`, `Mbps`, `Tank %`).

### 2. 2D Venue Studio
- Multi-floor SVG blueprint editor with **drag-and-drop**, corner **resize handles**, **rotation**, **grid snapping**, **zoom/pan**, **Undo/Redo**, and room/object-to-resource linking.
- Upload **PNG, JPG, or PDF** floor plans as translucent **manual tracing references** *(no fabricated image-to-geometry auto-conversion)*.

### 3. Failure Simulation Lab & Automated Stress Testing
- Inject **single or simultaneous outages** with severity (`10%–100%`), start time, **duration-aware backup exhaustion**, and standby backup toggles.
- **5-stage visual timeline:** `Normal Operation → Failure Triggered → Cascading Impact → Backup Activated → Recovery`.
- **Automated Stress Testing:** Runs single-resource, backup-mitigated, and pairwise multi-failure sweeps to compute vulnerability rankings, worst-case scenarios, activity failure frequencies, and a **resource × activity vulnerability heatmap matrix**.

### 4. Dependency Intelligence (`NetworkX` · `React Flow`)
- Layered interactive directed graph with **search**, **node/SPOF filters**, **critical-path highlighting**, **cycle detection**, orphan activity warnings, and active fault propagation edges.

### 5. Resource Intelligence (Unit-Safe)
- Full CRUD across 14 resource categories (`electricity`, `internet`, `water`, `food`, `furniture`, `equipment`, `staff`, `mentors`, `judges`, `volunteers`, `transportation`, `rooms`, `emergency`, `infrastructure`).
- Tracks `available`, `required`, and `allocated` quantities, shortage alerts, and standby backups.
- **Strictly unit-safe:** Never sums heterogeneous units (`kW`, `Mbps`, `litre`, `meal`, `seat`, `person`, `kit`) into one misleading total — totals are grouped per unit (`unit_totals`).

### 6. Recovery Planner & Constraint-Based Schedule Optimiser
- **Side-by-side comparison:** `Original / Unmitigated State` vs `Recovered / Active State`.
- Validates standby backup availability before applying recovery plans (blocks failed/zero-capacity backups).
- **Schedule Optimiser:** Displays **Original**, **Disrupted**, and **Revised** schedules while detecting room overlaps, capacity violations, `precedes` dependency violations, equipment conflicts, and staff contention.

### 7. Executive Analytics & PDF Reports (`Recharts` · `jsPDF`)
- Command-centre Overview Dashboard with KPI cards, Resource Utilisation bars, Risk Distribution donut, Infrastructure Status panel, and Critical Dependency alerts.
- Client-side **PDF export** containing event summary, venue overview, shortages, SPOFs, simulation history, optional Gemini executive briefing, and disclaimer.

### 8. Optional Gemini AI Integration (`google-genai`)
- Configured via `EVENTSHIELD_GEMINI_API_KEY` (default model: **`gemini-3.5-flash-lite`**).
- Natural-language event configuration (Pydantic-validated JSON), simulation explanations, scenario suggestions, resource planning, and executive report summaries.
- **100% deterministic offline fallback:** If no API key is configured, all simulation, scoring, recovery, scheduling, 3D, and reporting engines remain fully operational with clear mode status.

---

## Command-Centre Design System

| Token | Hex / Value | Purpose |
| --- | --- | --- |
| Primary Background | `#111719` | App shell & 3D architectural backdrop |
| Secondary Background | `#192124` | Collapsible sidebar, top navbar & studio panels |
| Card Background | `#20292C` | Data cards, charts & tables |
| Elevated Surface | `#273235` | Interactive controls & active surfaces |
| Primary / Secondary Text | `#F0EDE5` / `#9AA8A8` | Warm ivory headings & muted steel labels |
| Industrial Orange | `#F26A38` | Primary actions, active nav & recovery states |
| Muted Teal | `#5F9990` | Operational & healthy status |
| Warning Yellow | `#E8B84D` | Warnings, degraded & shortage states |
| Critical Red | `#D94B45` | Failed nodes, SPOFs & critical alerts |
| Border | `rgba(255,255,255,0.08)` | Subtle architectural hairlines |

Typography: **Space Grotesk** (headings), **Inter** (interface), **JetBrains Mono** (metrics & telemetry with `tabular-nums`).

---

## Architecture

```text
eventshield-event-resilience-platform/
├── backend/
│   ├── app/
│   │   ├── models/          # SQLAlchemy 2.x (User, Event, Participant, Resource, Activity, Dependency, Floor, VenueRoom, VenueObject, FailureScenario, Simulation, RecoveryPlan)
│   │   ├── schemas/         # Pydantic v2 request/response schemas
│   │   ├── routers/         # auth, events, resources, simulations, analytics, venue, ai
│   │   ├── services/        # 8 engines: dependency, resource, scheduling, simulation, recovery, scoring, stress_test, ai
│   │   ├── utils/           # shared calculations & sanitizers
│   │   ├── config.py        # pydantic-settings (EVENTSHIELD_* prefix)
│   │   ├── database.py      # SQLite (PRAGMA foreign_keys=ON) / PostgreSQL ready
│   │   ├── security.py      # PBKDF2-SHA256 + HS256 JWT + rate limiting
│   │   ├── seed.py          # TECHFEST 2027 demo event + 2-floor 3D venue + starter template
│   │   └── main.py          # FastAPI entry point
│   ├── alembic/             # Alembic migration config & template
│   ├── tests/               # Pytest suite (31 passing checks)
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/common/  # AppSidebar, TopNavbar, ui design-system kit
│   │   ├── layouts/            # AppShell (collapsible sidebar + mobile drawer + transitions)
│   │   ├── pages/              # 21 public & authenticated pages
│   │   ├── three/              # DigitalTwinScene.tsx (Three.js / R3F / Drei)
│   │   ├── hooks/              # useActiveEvent + EventGuard
│   │   ├── services/           # Typed Axios API client
│   │   ├── store/              # Zustand session & active simulation store
│   │   ├── types/              # Complete TypeScript API interfaces
│   │   └── utils/              # Palette tokens & formatting helpers
│   ├── Dockerfile
│   └── package.json
├── docs/                    # Architecture, API, DB, Simulation, 3D Twin, AI, Setup
├── .github/workflows/ci.yml # GitHub Actions CI (pytest + typecheck + vite build)
├── docker-compose.yml
└── .env.example
```

---

## Quick Start

### 1. Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env           # Windows (use cp on macOS/Linux)
uvicorn app.main:app --reload --port 8000
```
- **API Docs (Swagger):** http://127.0.0.1:8000/docs

### 2. Frontend
```bash
cd frontend
npm install
copy .env.example .env           # Windows (use cp on macOS/Linux)
npm run dev
```
- **App:** http://127.0.0.1:5173

### 3. Docker Compose
```bash
docker compose up --build
```
- Frontend: http://localhost:8080 · Backend API: http://localhost:8000/docs

---

## Environment Variables

Copy `backend/.env.example` → `backend/.env` and `frontend/.env.example` → `frontend/.env`. Never commit `.env` files.

| Variable | Location | Purpose |
| --- | --- | --- |
| `EVENTSHIELD_ENV` | Backend | `development` / `production` / `test` |
| `EVENTSHIELD_SECRET_KEY` | Backend | HS256 JWT secret (**32+ random chars** required in production) |
| `EVENTSHIELD_DATABASE_URL` | Backend | SQLite default (`sqlite:///./eventshield.db`) or PostgreSQL URL |
| `EVENTSHIELD_ACCESS_TOKEN_EXPIRE_MINUTES` | Backend | JWT expiry (default `1440`) |
| `EVENTSHIELD_CORS_ORIGINS` | Backend | Comma-separated allowed frontend origins |
| `EVENTSHIELD_SEED_DEMO` | Backend | Seeds fictional `TECHFEST 2027` demo event (`true`/`false`) |
| `EVENTSHIELD_DEMO_PASSWORD` | Backend | Optional; generates random per-process password if blank |
| `EVENTSHIELD_UPLOAD_DIR` | Backend | Storage directory for floor-plan reference uploads |
| `EVENTSHIELD_GEMINI_API_KEY` | Backend | Optional Gemini API key (leave blank for deterministic mode) |
| `EVENTSHIELD_GEMINI_MODEL` | Backend | Optional model name (default `gemini-3.5-flash-lite`) |
| `VITE_API_URL` | Frontend | Base URL of the backend API (no trailing slash) |

---

## Hackathon Demo Walkthrough (`TECHFEST 2027`)

1. Open the app and click **Try Demo** (no password required — provisions fictional `TECHFEST 2027`).
2. Review the **Event Intelligence Command Centre** (5 KPIs, Resource Utilisation, Risk Distribution, SPOFs).
3. Open **Digital Twin** and explore the 2-floor 3D campus (`Overview`, `Stage`, `Utilities`, `Upper Floor`, `Night Mode`).
4. Click **Fail Power** — watch lights dim, stage LED turn off, emergency exit strips & corridor evacuation arrows glow, and conduit flow halt in red.
5. Click **Activate Backup** — watch warm amber generator power restore operations.
6. Visit **Simulation Lab** to run custom multi-failure / duration-exhaustion tests, and **Stress Testing** to generate the vulnerability heatmap matrix.
7. Open **Recovery Planner** (side-by-side Original vs Recovered state) and **Schedule Optimiser** (Original / Disrupted / Revised).
8. Export the executive PDF report from **Reports** (with optional Gemini AI briefing).

---

## Verification

| Check | Command | Status |
| --- | --- | --- |
| Backend test suite | `cd backend && pytest -v` | **31 passed** |
| Frontend typecheck | `cd frontend && npm run typecheck` | **0 errors** |
| Frontend production build | `cd frontend && npm run build` | **Built cleanly (3,332 modules)** |
| CI Pipeline | `.github/workflows/ci.yml` | Backend pytest + frontend typecheck & build |

---

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [API Reference](docs/API.md)
- [Database Schema](docs/DATABASE.md)
- [Simulation Engine](docs/SIMULATION_ENGINE.md)
- [3D Digital Twin & Venue Studio](docs/DIGITAL_TWIN.md)
- [Optional Gemini AI Integration](docs/AI_INTEGRATION.md)
- [Setup Guide](docs/SETUP.md)

---

## Limitations & Responsible Use

- All simulations use deterministic rules and configured data. They are **illustrative planning aids**, not certified safety predictions or replacements for real emergency plans and qualified staff.
- The resilience score is a project-specific weighted metric (`30%` resource / `25%` infrastructure / `25%` operational / `20%` recovery), not an accredited standard.
- All `TECHFEST 2027` venue, resource, participant, and scenario data is fictional.
