# Database Schema

Tables managed via SQLAlchemy 2.x (`backend/app/models/`) with Alembic config (`backend/alembic.ini`):

- `users`: accounts, PBKDF2 password hashes, demo flag
- `events`: event configuration, window, venue metadata, status
- `participants`: attendees, mentors, judges, staff, volunteers, organisers, speakers
- `resources`: primary & standby backup resources with `available`, `required`, and `allocated` quantities
- `activities`: scheduled sessions with room, time window, priority and attendance
- `dependencies`: directed edges (`supports`, `requires`, `precedes`) with `strength` (0.05..1.0)
- `floors`: multi-floor dimensions and optional uploaded floor-plan reference file metadata
- `venue_rooms`: 2D/3D room geometry, capacity, type, color, doors, optional `resource_id` link
- `venue_objects`: placed stages, generators, server racks, water tanks, desks, furniture, equipment
- `failure_scenarios`: reusable scenario presets linked to `Event` with cascade delete
- `simulations`: persisted run inputs, scores, and complete result payloads
- `recovery_plans`: validated backup activation plans with `draft`/`applied` status

SQLite enforces `PRAGMA foreign_keys=ON` on every connection.
