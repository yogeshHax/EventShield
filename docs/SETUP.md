# Setup Guide

## Local Development

### 1. Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate | macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend
```bash
cd frontend
npm install
copy .env.example .env
npm run dev
```
Open `http://127.0.0.1:5173`. Click **Try Demo** to launch **TECHFEST 2027** immediately (no password needed — in dev mode the demo password is randomly generated per process unless `EVENTSHIELD_DEMO_PASSWORD` is set).

### 3. Optional Gemini AI
Set `EVENTSHIELD_GEMINI_API_KEY` in `backend/.env`. Without it, EVENTSHIELD runs cleanly in deterministic mode.

### 4. Docker Compose
```bash
docker compose up --build
```
- Frontend: `http://localhost:8080`
- Backend API: `http://localhost:8000/docs`
