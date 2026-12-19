# EVENTSHIELD API Reference

Interactive OpenAPI docs are served at `http://127.0.0.1:8000/docs`.

## Groups
- **System**: `GET /api/health`
- **Auth (`/api/auth`)**: `POST /register`, `POST /login`, `POST /demo`, `GET /me`, `PATCH /me` (requires `current_password` to change password), `POST /logout`
- **Events (`/api/events`)**: `GET`, `POST`, `GET /{id}`, `PATCH /{id}`, `POST /{id}/duplicate`, `DELETE /{id}`
- **Model (`/api/events/{id}`)**:
  - Resources: `GET/POST /resources`, `GET/PATCH/DELETE /resources/{rid}`
  - Activities: `GET/POST /activities`, `GET/PATCH/DELETE /activities/{aid}`
  - Dependencies: `GET/POST /dependencies`, `DELETE /dependencies/{did}`
  - Analysis: `GET /dependency-analysis`, `GET /gaps`, `GET /resilience`, `GET /schedule`
- **Venue & Participants (`/api/events/{id}`)**:
  - `GET /venue` (floors + rooms + objects)
  - `GET/POST /floors`, `PATCH/DELETE /floors/{fid}`, `POST/GET /floors/{fid}/floor-plan`
  - `GET/POST /venue-rooms`, `PATCH/DELETE /venue-rooms/{rid}`
  - `GET/POST /venue-objects`, `PATCH/DELETE /venue-objects/{oid}`
  - `GET/POST /participants`, `PATCH/DELETE /participants/{pid}`
- **Simulations, Stress Testing & Recovery (`/api/events/{id}`)**:
  - Scenarios: `GET/POST /scenarios`, `PATCH/DELETE /scenarios/{sid}`
  - Simulations: `POST/GET /simulations`, `GET/DELETE /simulations/{sid}`, `POST /simulations/compare`, `POST /simulations/{sid}/recover`
  - Stress Test: `POST /stress-test`
  - Recovery Plans: `GET/POST /recovery-plans`, `POST /recovery-plans/{pid}/apply`
- **Analytics & Reports (`/api/events/{id}`)**: `GET /analytics`, `GET /report`
- **AI (Optional Gemini)**: `GET /api/ai/status`, `POST /api/ai/parse-event`, `POST /api/events/{id}/ai/explain-simulation/{sid}`, `POST /api/events/{id}/ai/suggest-scenarios`, `POST /api/events/{id}/ai/plan-resources`, `POST /api/events/{id}/ai/executive-summary`
