"""Demo data and starter templates.

All demo data is fictional and labelled as such. No real venue, organiser or
infrastructure information is used.
"""
from __future__ import annotations

import math
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .models import (
    Activity,
    Dependency,
    Event,
    FailureScenario,
    Floor,
    Participant,
    Resource,
    User,
    VenueObject,
    VenueRoom,
)
from .security import hash_password
from .utils.calculations import from_minutes, to_minutes

DEMO_EMAIL = "demo@eventshield.dev"
DEMO_NAME = "Demo Organiser"


def _add_resources(db: Session, event: Event, rows: list[dict]) -> dict[str, Resource]:
    created: dict[str, Resource] = {}
    for row in rows:
        resource = Resource(event_id=event.id, **row)
        db.add(resource)
        created[row["name"]] = resource
    db.flush()
    return created


def _add_activities(db: Session, event: Event, rows: list[dict]) -> dict[str, Activity]:
    created: dict[str, Activity] = {}
    for row in rows:
        activity = Activity(event_id=event.id, **row)
        db.add(activity)
        created[row["name"]] = activity
    db.flush()
    return created


def _link(db: Session, event: Event, resources: dict[str, Resource], activities: dict[str, Activity], edges: list[tuple]) -> None:
    for source_kind, source_name, target_kind, target_name, strength, note in edges:
        source = (resources if source_kind == "resource" else activities).get(source_name)
        target = (resources if target_kind == "resource" else activities).get(target_name)
        if source is None or target is None:
            continue
        db.add(
            Dependency(
                event_id=event.id,
                source_type=source_kind,
                source_id=source.id,
                target_type=target_kind,
                target_id=target.id,
                dependency_type="precedes" if (source_kind == target_kind == "activity") else "supports",
                strength=strength,
                note=note,
            )
        )


def apply_starter_template(db: Session, event: Event) -> None:
    """Give a newly created event a working baseline model that respects event start/end times."""
    p = max(1, int(event.expected_participants))
    capacity = max(1, int(event.venue_capacity))
    power = round(p * 0.15, 1)
    band = round(p * 0.05, 1)
    water = round(p * 3.0, 1)
    food = round(p * 1.5, 1)
    staff = max(1, math.ceil(p / 40))
    kits = max(1, math.ceil(p * 0.02))
    main_hall = event.venue_name or "Main Hall"

    resources = _add_resources(
        db,
        event,
        [
            {
                "name": "Main electricity supply", "category": "electricity", "unit": "kW", "available_quantity": power,
                "required_quantity": power, "allocated_quantity": round(power * 0.85, 1), "priority": "critical", "location": "Power Room",
                "notes": "Starter template estimate: 0.15 kW per participant.",
            },
            {
                "name": "Backup generator", "category": "electricity", "unit": "kW", "available_quantity": round(power * 0.8, 1),
                "required_quantity": 0, "allocated_quantity": 0, "priority": "critical", "status": "standby", "is_backup": True,
                "backup_for": "electricity", "location": "Power Room", "notes": "Starter template backup with about 80% coverage.",
            },
            {
                "name": "Internet connection", "category": "internet", "unit": "Mbps", "available_quantity": band,
                "required_quantity": band, "allocated_quantity": round(band * 0.8, 1), "priority": "critical", "location": "Network Room",
                "notes": "Starter template estimate: 0.05 Mbps per participant.",
            },
            {
                "name": "Main water supply", "category": "water", "unit": "litre", "available_quantity": water,
                "required_quantity": water, "allocated_quantity": round(water * 0.9, 1), "priority": "critical", "location": "Water Tank",
                "notes": "Starter template estimate: 3 litres per participant.",
            },
            {
                "name": "Food counters", "category": "food", "unit": "meal", "available_quantity": food,
                "required_quantity": food, "allocated_quantity": round(food * 0.9, 1), "priority": "high", "location": "Food Area",
                "notes": "Starter template estimate: 1.5 meals per participant.",
            },
            {
                "name": "Technical staff", "category": "staff", "unit": "person", "available_quantity": staff,
                "required_quantity": staff, "allocated_quantity": staff, "priority": "high", "location": "Venue",
                "notes": "Starter template estimate: 1 staff member per 40 participants.",
            },
            {
                "name": main_hall, "category": "rooms", "unit": "seat", "available_quantity": capacity,
                "required_quantity": p, "allocated_quantity": min(p, capacity), "priority": "critical", "location": event.venue_name or "Venue",
                "notes": "Main venue room from the event details.",
            },
            {
                "name": "Sound system", "category": "equipment", "unit": "unit", "available_quantity": 1,
                "required_quantity": 1, "allocated_quantity": 1, "priority": "high", "location": "Stage",
                "notes": "Starter template equipment item.",
            },
            {
                "name": "First-aid kits", "category": "emergency", "unit": "kit", "available_quantity": kits,
                "required_quantity": kits, "allocated_quantity": kits, "priority": "medium", "location": "Medical Post",
                "notes": "Starter template estimate: 2 kits per 100 participants.",
            },
        ],
    )

    # Dynamic time-slot partitioning inside [event.start_time, event.end_time]
    win_start = to_minutes(event.start_time)
    win_end = to_minutes(event.end_time)
    if win_end <= win_start + 30:
        win_end = min(23 * 60 + 50, win_start + 8 * 60)
    total = win_end - win_start
    s1, e1 = win_start, win_start + max(15, int(total * 0.15))
    s2, e2 = e1, win_start + max(30, int(total * 0.45))
    s3, e3 = e2, win_start + max(45, int(total * 0.60))
    s4, e4 = e3, win_start + max(60, int(total * 0.85))
    s5, e5 = e4, win_end

    attendance = min(p, capacity)
    activities = _add_activities(
        db,
        event,
        [
            {"name": "Opening Session", "room": main_hall, "start_time": from_minutes(s1), "end_time": from_minutes(e1), "priority": "critical", "expected_attendance": attendance},
            {"name": "Main Programme", "room": main_hall, "start_time": from_minutes(s2), "end_time": from_minutes(e2), "priority": "high", "expected_attendance": attendance},
            {"name": "Lunch Break", "room": "Food Area", "start_time": from_minutes(s3), "end_time": from_minutes(e3), "priority": "high", "expected_attendance": p},
            {"name": "Afternoon Session", "room": main_hall, "start_time": from_minutes(s4), "end_time": from_minutes(e4), "priority": "high", "expected_attendance": attendance},
            {"name": "Closing Ceremony", "room": main_hall, "start_time": from_minutes(s5), "end_time": from_minutes(e5), "priority": "high", "expected_attendance": attendance},
        ],
    )

    _link(
        db,
        event,
        resources,
        activities,
        [
            ("resource", "Main electricity supply", "resource", "Sound system", 1.0, "Amplifiers and mixing desk need mains power"),
            ("resource", "Main electricity supply", "activity", "Opening Session", 1.0, "Stage power"),
            ("resource", "Sound system", "activity", "Opening Session", 0.9, "PA for announcements"),
            ("resource", main_hall, "activity", "Opening Session", 1.0, "Venue room"),
            ("resource", "Main electricity supply", "activity", "Main Programme", 1.0, "Stage power"),
            ("resource", "Sound system", "activity", "Main Programme", 0.9, "PA"),
            ("resource", main_hall, "activity", "Main Programme", 1.0, "Venue room"),
            ("resource", "Food counters", "activity", "Lunch Break", 1.0, "Catering"),
            ("resource", "Main water supply", "activity", "Lunch Break", 0.7, "Drinking water and hygiene"),
            ("resource", "Main electricity supply", "activity", "Afternoon Session", 1.0, "Stage power"),
            ("resource", "Sound system", "activity", "Afternoon Session", 0.8, "PA"),
            ("resource", main_hall, "activity", "Afternoon Session", 1.0, "Venue room"),
            ("resource", "Main electricity supply", "activity", "Closing Ceremony", 1.0, "Stage power"),
            ("resource", "Sound system", "activity", "Closing Ceremony", 0.9, "PA"),
            ("resource", main_hall, "activity", "Closing Ceremony", 1.0, "Venue room"),
        ],
    )

    # Starter single-floor layout for immediate 3D Digital Twin rendering
    floor = Floor(event_id=event.id, name="Ground Floor", level=0, width_m=48.0, depth_m=32.0, height_m=5.0)
    db.add(floor)
    db.flush()
    hall_room = VenueRoom(
        event_id=event.id, floor_id=floor.id, resource_id=resources[main_hall].id,
        name=main_hall, room_type="hall", x=4.0, y=4.0, width=24.0, depth=18.0, height=5.0,
        capacity=capacity, color="#5F9990", doors=[{"wall": "south", "offset": 0.5, "width": 3.0}],
    )
    food_room = VenueRoom(
        event_id=event.id, floor_id=floor.id, resource_id=resources["Food counters"].id,
        name="Food Area", room_type="food", x=31.0, y=4.0, width=13.0, depth=10.0, height=4.0,
        capacity=max(50, p // 2), color="#E8B84D", doors=[{"wall": "west", "offset": 0.5, "width": 2.4}],
    )
    power_room = VenueRoom(
        event_id=event.id, floor_id=floor.id, resource_id=resources["Main electricity supply"].id,
        name="Power Room", room_type="power", x=31.0, y=17.0, width=6.0, depth=6.0, height=4.0,
        capacity=4, color="#F26A38", doors=[{"wall": "north", "offset": 0.5, "width": 1.2}],
    )
    db.add_all([hall_room, food_room, power_room])
    db.flush()
    db.add_all([
        VenueObject(event_id=event.id, floor_id=floor.id, room_id=hall_room.id, name="Main Stage", object_type="stage", x=10.0, y=6.0, z=0.0, width=12.0, depth=4.0, height=1.2),
        VenueObject(event_id=event.id, floor_id=floor.id, room_id=hall_room.id, resource_id=resources["Sound system"].id, name="Sound System", object_type="sound_system", x=8.0, y=7.0, z=0.0, width=1.6, depth=1.2, height=2.2),
        VenueObject(event_id=event.id, floor_id=floor.id, room_id=power_room.id, resource_id=resources["Backup generator"].id, name="Backup Generator", object_type="generator", x=33.0, y=19.0, z=0.0, width=2.4, depth=1.4, height=1.8),
        VenueObject(event_id=event.id, floor_id=floor.id, room_id=food_room.id, resource_id=resources["Food counters"].id, name="Food Station 1", object_type="food_station", x=34.0, y=7.0, z=0.0, width=6.0, depth=1.5, height=1.1),
    ])
    db.flush()


def _seed_techfest_venue_and_participants(db: Session, event: Event, resources: dict[str, Resource]) -> None:
    """Seed realistic 2-floor 2D/3D digital twin venue and sample participants for TECHFEST 2027."""
    existing_floors = db.scalar(select(Floor.id).where(Floor.event_id == event.id))
    if existing_floors is None:
        g = Floor(event_id=event.id, name="Ground Floor (Main Campus)", level=0, width_m=64.0, depth_m=42.0, height_m=5.5, notes="Main Auditorium, Food Court, Registration, Power & Network Rooms.")
        f1 = Floor(event_id=event.id, name="First Floor (Academic Wing)", level=1, width_m=64.0, depth_m=42.0, height_m=4.5, notes="Seminar Halls A & B and Robotics Workshop Lab.")
        db.add_all([g, f1])
        db.flush()

        def rm(floor, name, rtype, x, y, w, d, h, cap, color, res_name=None, doors=None, notes=""):
            res = resources.get(res_name) if res_name else None
            obj = VenueRoom(
                event_id=event.id, floor_id=floor.id, resource_id=res.id if res else None,
                name=name, room_type=rtype, x=x, y=y, width=w, depth=d, height=h,
                capacity=cap, color=color, doors=doors or [], notes=notes,
            )
            db.add(obj)
            return obj

        aud = rm(g, "Main Auditorium", "hall", 4, 4, 28, 22, 5.5, 800, "#5F9990", "Main Auditorium", [{"wall": "east", "offset": 0.45, "width": 3.5}, {"wall": "south", "offset": 0.5, "width": 3.5}], "Primary stage and keynote venue.")
        corridor = rm(g, "Central Atrium", "corridor", 32, 4, 8, 34, 4.5, 400, "#3A4449", None, [{"wall": "south", "offset": 0.5, "width": 4.0}], "Main circulation spine connecting blocks.")
        reg = rm(g, "Registration Desk", "registration", 4, 28, 16, 10, 4.0, 120, "#5F9990", "Registration computers", [{"wall": "south", "offset": 0.5, "width": 3.0}, {"wall": "east", "offset": 0.5, "width": 2.4}], "Badge printing & QR check-in lobby.")
        med = rm(g, "Medical Post", "medical", 22, 28, 10, 10, 4.0, 20, "#D94B45", "First-aid kits", [{"wall": "east", "offset": 0.5, "width": 1.6}], "First-aid and emergency response desk.")
        food = rm(g, "Food Court", "food", 40, 4, 20, 16, 4.5, 400, "#E8B84D", "Food counters", [{"wall": "west", "offset": 0.5, "width": 3.2}], "Catering counters and dining area.")
        power = rm(g, "Power Room", "power", 40, 22, 10, 8, 4.2, 6, "#F26A38", "Main electricity supply", [{"wall": "west", "offset": 0.5, "width": 1.5}], "Main switchgear and standby diesel generator.")
        net = rm(g, "Network Room", "network", 50, 22, 10, 8, 4.2, 4, "#5F9990", "Internet connection", [{"wall": "north", "offset": 0.5, "width": 1.2}], "Fibre termination and 4G failover router.")
        water = rm(g, "Water Utility Bay", "storage", 40, 31, 10, 7, 4.0, 4, "#5F9990", "Main water supply", [{"wall": "west", "offset": 0.5, "width": 1.8}], "Overhead tank riser and tanker hookup.")
        transit = rm(g, "Transit Bay", "entrance", 50, 31, 10, 7, 4.0, 80, "#778187", "Shuttle buses", [{"wall": "south", "offset": 0.5, "width": 4.0}], "Main shuttle drop-off entrance.")

        hall_a = rm(f1, "Seminar Hall A", "seminar", 4, 4, 22, 16, 4.5, 300, "#5F9990", "Seminar Hall A", [{"wall": "east", "offset": 0.5, "width": 2.4}], "Coding Hackathon hall.")
        hall_b = rm(f1, "Seminar Hall B", "seminar", 4, 22, 22, 15, 4.5, 200, "#5F9990", "Seminar Hall B", [{"wall": "east", "offset": 0.5, "width": 2.4}], "Cloud Native Tech Talks.")
        wlab = rm(f1, "Workshop Lab", "lab", 32, 4, 26, 16, 4.5, 120, "#E8B84D", "Workshop Lab", [{"wall": "west", "offset": 0.5, "width": 2.4}], "Robotics Challenge arena.")
        upper_corr = rm(f1, "Upper Gallery", "corridor", 26, 4, 6, 33, 4.2, 200, "#3A4449", None, [], "First floor walkway.")
        db.flush()

        def obj(floor, room, name, otype, x, y, w, d, h, res_name=None, z=0.0, rot=0.0, qty=1):
            res = resources.get(res_name) if res_name else None
            db.add(VenueObject(
                event_id=event.id, floor_id=floor.id, room_id=room.id if room else None,
                resource_id=res.id if res else None, name=name, object_type=otype,
                x=x, y=y, z=z, width=w, depth=d, height=h, rotation=rot, quantity=qty,
            ))

        # Ground floor objects
        obj(g, aud, "Main Stage", "stage", 8, 6, 20, 5, 1.3)
        obj(g, aud, "Stage Lighting Rig", "lighting_rig", 9, 6.5, 18, 0.8, 0.6, "Stage lighting", z=4.2)
        obj(g, aud, "Sound System PA (L/R)", "sound_system", 6.5, 7, 1.8, 1.4, 2.8, "Sound system")
        obj(g, aud, "Main Projector Array", "projector", 16.5, 15, 2.2, 1.4, 0.8, "Projector", z=3.8)
        obj(g, aud, "Auditorium Seating A", "chair", 8, 14, 9, 9, 0.9, "Main Auditorium", qty=400)
        obj(g, aud, "Auditorium Seating B", "chair", 19, 14, 9, 9, 0.9, "Main Auditorium", qty=400)
        obj(g, reg, "Check-in Desk Bank", "desk", 6, 31, 11, 1.8, 1.1, "Registration computers", qty=10)
        obj(g, reg, "Registration Terminals", "computer", 7, 31.3, 9, 0.9, 0.7, "Registration computers", z=1.1, qty=20)
        obj(g, med, "First-Aid Station", "first_aid", 25, 31.5, 4, 2.2, 1.2, "First-aid kits", qty=10)
        obj(g, food, "Food Counter North", "food_station", 42, 6, 15, 1.8, 1.1, "Food counters", qty=6)
        obj(g, food, "Food Counter South", "food_station", 42, 10, 15, 1.8, 1.1, "Food counters", qty=6)
        obj(g, food, "Dining Tables", "table", 43, 14, 14, 4, 0.8, None, qty=24)
        obj(g, power, "Main Switchgear", "generator", 41.5, 23.5, 3.0, 1.8, 2.4, "Main electricity supply")
        obj(g, power, "Backup Diesel Generator", "generator", 45.5, 23.5, 3.2, 2.0, 2.2, "Backup generator")
        obj(g, net, "Primary Fibre Rack", "server_rack", 51.5, 23.5, 2.0, 1.4, 2.4, "Internet connection")
        obj(g, net, "Backup 4G Failover Rack", "server_rack", 55.0, 23.5, 2.0, 1.4, 2.4, "Backup 4G internet link")
        obj(g, water, "Main Water Tank", "water_tank", 41.5, 32.5, 3.2, 3.2, 3.2, "Main water supply")
        obj(g, water, "Backup Water Tanker", "water_tank", 46.0, 33.0, 2.8, 2.0, 2.2, "Backup water tanker")
        obj(g, transit, "Shuttle Bus Bay", "bus", 51.5, 32.5, 7.0, 2.8, 2.8, "Shuttle buses", qty=8)
        obj(g, corridor, "Main Exit Sign", "exit_sign", 35.5, 36.8, 1.8, 0.3, 0.6, None, z=3.2)

        # First floor objects
        obj(f1, hall_a, "Hackathon Team Tables", "table", 6, 7, 16, 10, 0.8, "Seminar Hall A", qty=30)
        obj(f1, hall_b, "Seminar Seating", "chair", 6, 25, 16, 9, 0.9, "Seminar Hall B", qty=200)
        obj(f1, wlab, "Robotics Arena", "stage", 36, 7, 16, 9, 0.8, "Workshop Lab")
        obj(f1, upper_corr, "Upper Stair Landing", "door", 27.5, 20, 3.0, 1.0, 2.2)

    existing_participants = db.scalar(select(Participant.id).where(Participant.event_id == event.id))
    if existing_participants is None:
        sample_people = [
            ("Aarav Sharma", "aarav.demo@eventshield.dev", "organiser", "Core Ops", "Central Atrium", True),
            ("Priya Nair", "priya.demo@eventshield.dev", "organiser", "Core Ops", "Main Auditorium", True),
            ("Rohan Das", "rohan.demo@eventshield.dev", "staff", "AV Crew", "Main Auditorium", True),
            ("Meera Patel", "meera.demo@eventshield.dev", "staff", "Facilities", "Power Room", True),
            ("Vikram Sen", "vikram.demo@eventshield.dev", "mentor", "AI Track", "Seminar Hall A", True),
            ("Ananya Roy", "ananya.demo@eventshield.dev", "mentor", "Cloud Track", "Seminar Hall B", False),
            ("Dr. Kabir Verma", "kabir.demo@eventshield.dev", "judge", "Finals Panel", "Main Auditorium", True),
            ("Neha Kulkarni", "neha.demo@eventshield.dev", "judge", "Hackathon Jury", "Seminar Hall A", False),
            ("Siddharth Bose", "sid.demo@eventshield.dev", "volunteer", "Check-in Team", "Registration Desk", True),
            ("Tanya Gupta", "tanya.demo@eventshield.dev", "attendee", "Team Circuit", "Workshop Lab", True),
            ("Karan Mehta", "karan.demo@eventshield.dev", "attendee", "Team Pulse", "Seminar Hall A", True),
            ("Ishita Dey", "ishita.demo@eventshield.dev", "speaker", "Keynote", "Main Auditorium", True),
        ]
        for name, email, role, team, room, checked in sample_people:
            db.add(Participant(
                event_id=event.id, name=name, email=email, role=role,
                team_name=team, assigned_room=room, checked_in=checked,
                notes="Fictional demonstration record.",
            ))
    db.flush()


def ensure_demo(db: Session) -> tuple[User, Event]:
    """Create the fictional demo account and TECHFEST 2027 event if missing."""
    user = db.scalar(select(User).where(User.email == DEMO_EMAIL))
    if user is None:
        user = User(
            name=DEMO_NAME,
            email=DEMO_EMAIL,
            organisation="EVENTSHIELD Demo",
            password_hash=hash_password(str(settings.effective_demo_password())),
            is_demo=True,
        )
        db.add(user)
        db.flush()

    event = db.scalar(select(Event).where(Event.user_id == user.id, Event.name == "TECHFEST 2027"))
    if event is not None:
        res_map = {r.name: r for r in db.scalars(select(Resource).where(Resource.event_id == event.id))}
        _seed_techfest_venue_and_participants(db, event, res_map)
        db.commit()
        return user, event

    event = Event(
        user_id=user.id,
        name="TECHFEST 2027",
        category="Technical Festival",
        status="planned",
        description=(
            "Fictional college technical festival used for the EVENTSHIELD demonstration. "
            "1,000 expected participants across four rooms, one main stage and a food court."
        ),
        event_date=date(2027, 2, 20),
        end_date=date(2027, 2, 20),
        start_time="09:00",
        end_time="19:00",
        expected_participants=1000,
        venue_name="TechFest Campus",
        venue_capacity=1500,
        rooms_count=4,
        organiser_name="Demo Organiser",
        organiser_email="demo@eventshield.dev",
        organiser_phone="+00-0000-000000",
    )
    db.add(event)
    db.flush()

    resources = _add_resources(
        db,
        event,
        [
            {"name": "Main electricity supply", "category": "electricity", "unit": "kW", "available_quantity": 1000, "required_quantity": 1000, "allocated_quantity": 860, "priority": "critical", "location": "Power Room", "notes": "Fictional main supply for the campus."},
            {"name": "Backup generator", "category": "electricity", "unit": "kW", "available_quantity": 850, "required_quantity": 0, "allocated_quantity": 0, "priority": "critical", "status": "standby", "is_backup": True, "backup_for": "electricity", "location": "Power Room", "notes": "Fictional diesel generator on standby (85% coverage)."},
            {"name": "Internet connection", "category": "internet", "unit": "Mbps", "available_quantity": 600, "required_quantity": 400, "allocated_quantity": 380, "priority": "critical", "location": "Network Room", "notes": "Fictional fibre link."},
            {"name": "Backup 4G internet link", "category": "internet", "unit": "Mbps", "available_quantity": 150, "required_quantity": 0, "allocated_quantity": 0, "priority": "high", "status": "standby", "is_backup": True, "backup_for": "internet", "location": "Network Room", "notes": "Fictional 4G failover bonder (37.5% coverage)."},
            {"name": "Registration computers", "category": "equipment", "unit": "unit", "available_quantity": 20, "required_quantity": 20, "allocated_quantity": 18, "priority": "high", "location": "Registration Desk", "notes": "Fictional check-in desks."},
            {"name": "Main water supply", "category": "water", "unit": "litre", "available_quantity": 2500, "required_quantity": 3000, "allocated_quantity": 2400, "priority": "critical", "location": "Water Tank", "notes": "Fictional campus tank; below the 3 litre/participant standard."},
            {"name": "Backup water tanker", "category": "water", "unit": "litre", "available_quantity": 1000, "required_quantity": 0, "allocated_quantity": 0, "priority": "high", "status": "standby", "is_backup": True, "backup_for": "water", "location": "Service Gate", "notes": "Fictional on-call tanker."},
            {"name": "Food counters", "category": "food", "unit": "meal", "available_quantity": 1200, "required_quantity": 1500, "allocated_quantity": 1150, "priority": "high", "location": "Food Court", "notes": "Fictional caterer commitment; 300 meals short of the 1.5/participant standard."},
            {"name": "Main Auditorium", "category": "rooms", "unit": "seat", "available_quantity": 800, "required_quantity": 800, "allocated_quantity": 700, "priority": "critical", "location": "Block A", "notes": "Fictional main hall."},
            {"name": "Seminar Hall A", "category": "rooms", "unit": "seat", "available_quantity": 300, "required_quantity": 300, "allocated_quantity": 250, "priority": "high", "location": "Block A", "notes": "Fictional seminar room."},
            {"name": "Seminar Hall B", "category": "rooms", "unit": "seat", "available_quantity": 200, "required_quantity": 200, "allocated_quantity": 180, "priority": "high", "location": "Block B", "notes": "Fictional seminar room."},
            {"name": "Workshop Lab", "category": "rooms", "unit": "seat", "available_quantity": 120, "required_quantity": 120, "allocated_quantity": 100, "priority": "high", "location": "Block C", "notes": "Fictional robotics workshop room."},
            {"name": "Stage lighting", "category": "equipment", "unit": "rig", "available_quantity": 1, "required_quantity": 1, "allocated_quantity": 1, "priority": "high", "location": "Main Auditorium", "notes": "Fictional lighting rig."},
            {"name": "Sound system", "category": "equipment", "unit": "system", "available_quantity": 2, "required_quantity": 2, "allocated_quantity": 2, "priority": "high", "location": "Main Auditorium", "notes": "Fictional PA and stage monitors."},
            {"name": "Projector", "category": "equipment", "unit": "unit", "available_quantity": 3, "required_quantity": 3, "allocated_quantity": 3, "priority": "medium", "location": "Main Auditorium", "notes": "Fictional lecture hall projectors."},
            {"name": "Technical staff", "category": "staff", "unit": "person", "available_quantity": 30, "required_quantity": 25, "allocated_quantity": 26, "priority": "high", "location": "TechFest Campus", "notes": "Fictional volunteer technical crew."},
            {"name": "Security staff", "category": "staff", "unit": "person", "available_quantity": 20, "required_quantity": 15, "allocated_quantity": 16, "priority": "high", "location": "TechFest Campus", "notes": "Fictional campus security support."},
            {"name": "Shuttle buses", "category": "transportation", "unit": "seat", "available_quantity": 400, "required_quantity": 500, "allocated_quantity": 380, "priority": "high", "location": "Transit Point", "notes": "Fictional 400-seat shuttle capacity; 100 seats short of the standard."},
            {"name": "First-aid kits", "category": "emergency", "unit": "kit", "available_quantity": 10, "required_quantity": 20, "allocated_quantity": 10, "priority": "medium", "location": "Medical Post", "notes": "Fictional first-aid kits; 10 short of the standard."},
        ],
    )

    activities = _add_activities(
        db,
        event,
        [
            {"name": "Inauguration Ceremony", "description": "Opening ceremony with lamp lighting and welcome address.", "room": "Main Auditorium", "start_time": "09:00", "end_time": "10:00", "priority": "critical", "expected_attendance": 700},
            {"name": "Keynote: Future of AI", "description": "Guest keynote with live slides and Q&A.", "room": "Main Auditorium", "start_time": "10:15", "end_time": "11:15", "priority": "high", "expected_attendance": 700},
            {"name": "Robotics Challenge", "description": "Team robotics rounds with registration scoring.", "room": "Workshop Lab", "start_time": "11:00", "end_time": "13:00", "priority": "high", "expected_attendance": 100},
            {"name": "Coding Hackathon", "description": "Online judge based hackathon sprint.", "room": "Seminar Hall A", "start_time": "10:00", "end_time": "17:00", "priority": "high", "expected_attendance": 250},
            {"name": "Tech Talks: Cloud Native", "description": "Lightning talks with live demos.", "room": "Seminar Hall B", "start_time": "11:30", "end_time": "13:00", "priority": "medium", "expected_attendance": 180},
            {"name": "Esports Showcase", "description": "Streamed gaming finals on the main screen.", "room": "Main Auditorium", "start_time": "13:00", "end_time": "15:00", "priority": "medium", "expected_attendance": 500},
            {"name": "Lunch and Networking", "description": "Catered lunch for attendees and judges.", "room": "Food Court", "start_time": "13:00", "end_time": "14:00", "priority": "high", "expected_attendance": 1000},
            {"name": "Startup Pitch Finals", "description": "Final pitches with projector and PA.", "room": "Main Auditorium", "start_time": "15:00", "end_time": "17:00", "priority": "high", "expected_attendance": 600},
            {"name": "Cultural Night", "description": "Closing performances with stage lighting.", "room": "Main Auditorium", "start_time": "17:30", "end_time": "19:00", "priority": "high", "expected_attendance": 800},
        ],
    )

    _link(
        db,
        event,
        resources,
        activities,
        [
            ("resource", "Main electricity supply", "resource", "Registration computers", 1.0, "Check-in desks need mains power"),
            ("resource", "Main electricity supply", "resource", "Stage lighting", 1.0, "Lighting rig has no independent supply"),
            ("resource", "Main electricity supply", "resource", "Sound system", 1.0, "Amplifiers and mixing desk need mains power"),
            ("resource", "Main electricity supply", "resource", "Projector", 1.0, "Projectors need mains power"),
            ("resource", "Internet connection", "resource", "Registration computers", 0.9, "Online check-in and badge printing sync"),
            ("resource", "Sound system", "activity", "Inauguration Ceremony", 1.0, "PA for announcements"),
            ("resource", "Main electricity supply", "activity", "Inauguration Ceremony", 0.9, "Stage power"),
            ("resource", "Main Auditorium", "activity", "Inauguration Ceremony", 1.0, "Venue room"),
            ("resource", "Main electricity supply", "activity", "Keynote: Future of AI", 1.0, "Stage and AV power"),
            ("resource", "Projector", "activity", "Keynote: Future of AI", 0.9, "Slides"),
            ("resource", "Sound system", "activity", "Keynote: Future of AI", 0.9, "Speech reinforcement"),
            ("resource", "Main Auditorium", "activity", "Keynote: Future of AI", 1.0, "Venue room"),
            ("resource", "Main electricity supply", "activity", "Robotics Challenge", 0.9, "Charging and arena power"),
            ("resource", "Registration computers", "activity", "Robotics Challenge", 0.6, "Score entry"),
            ("resource", "Workshop Lab", "activity", "Robotics Challenge", 1.0, "Venue room"),
            ("resource", "Internet connection", "activity", "Coding Hackathon", 1.0, "Online judge and submission portal"),
            ("resource", "Registration computers", "activity", "Coding Hackathon", 0.8, "Team terminals"),
            ("resource", "Main electricity supply", "activity", "Coding Hackathon", 0.6, "Participant laptops and network gear"),
            ("resource", "Seminar Hall A", "activity", "Coding Hackathon", 1.0, "Venue room"),
            ("resource", "Internet connection", "activity", "Tech Talks: Cloud Native", 0.8, "Live demos"),
            ("resource", "Projector", "activity", "Tech Talks: Cloud Native", 0.9, "Slides"),
            ("resource", "Seminar Hall B", "activity", "Tech Talks: Cloud Native", 1.0, "Venue room"),
            ("resource", "Internet connection", "activity", "Esports Showcase", 1.0, "Live game servers and stream"),
            ("resource", "Projector", "activity", "Esports Showcase", 0.6, "Main screen"),
            ("resource", "Main electricity supply", "activity", "Esports Showcase", 1.0, "Stage and AV power"),
            ("resource", "Main Auditorium", "activity", "Esports Showcase", 1.0, "Venue room"),
            ("resource", "Food counters", "activity", "Lunch and Networking", 1.0, "Catering"),
            ("resource", "Main water supply", "activity", "Lunch and Networking", 0.7, "Drinking water and hygiene"),
            ("resource", "Main electricity supply", "activity", "Startup Pitch Finals", 1.0, "Stage and AV power"),
            ("resource", "Projector", "activity", "Startup Pitch Finals", 0.9, "Pitch slides"),
            ("resource", "Sound system", "activity", "Startup Pitch Finals", 0.8, "Speech reinforcement"),
            ("resource", "Main Auditorium", "activity", "Startup Pitch Finals", 1.0, "Venue room"),
            ("resource", "Main electricity supply", "activity", "Cultural Night", 1.0, "Stage and AV power"),
            ("resource", "Sound system", "activity", "Cultural Night", 1.0, "Performance audio"),
            ("resource", "Stage lighting", "activity", "Cultural Night", 0.9, "Stage lighting"),
            ("resource", "Main Auditorium", "activity", "Cultural Night", 1.0, "Venue room"),
        ],
    )

    scenarios = [
        ("Main electricity failure", "The main supply trips during the event. Use the backup generator as recovery.", ["Main electricity supply"], 1.0, 120, []),
        ("Main electricity failure + generator", "Same outage with the backup generator activated.", ["Main electricity supply"], 1.0, 120, ["Backup generator"]),
        ("Internet outage", "The primary fibre link fails.", ["Internet connection"], 1.0, 90, []),
        ("Water supply disruption", "The main water tank is contaminated or offline.", ["Main water supply"], 1.0, 180, []),
        ("Food supply shortage", "The caterer delivers late or short.", ["Food counters"], 0.8, 120, []),
        ("Main hall unavailable", "A structural or safety issue closes the Main Auditorium.", ["Main Auditorium"], 1.0, 240, []),
        ("Transportation disruption", "Shuttle buses are delayed on route.", ["Shuttle buses"], 0.8, 90, []),
        ("Staff shortage", "A third of the technical crew is unavailable.", ["Technical staff"], 0.7, 240, []),
        ("Multi-system failure", "Electricity and internet fail together.", ["Main electricity supply", "Internet connection"], 1.0, 90, []),
    ]
    for name, description, targets, severity, duration, backups in scenarios:
        target_ids = [resources[t].id for t in targets if t in resources]
        backup_ids = [resources[b].id for b in backups if b in resources]
        db.add(
            FailureScenario(
                event_id=event.id,
                name=name,
                description=description,
                target_resource_ids=target_ids,
                severity=severity,
                duration_minutes=duration,
                activated_backup_ids=backup_ids,
            )
        )

    _seed_techfest_venue_and_participants(db, event, resources)
    db.commit()
    return user, event


def seed_if_enabled(db: Session) -> None:
    if settings.seed_demo:
        ensure_demo(db)
