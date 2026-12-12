"""SeatDesk FastAPI application: auth, trips, bookings, operator desk, timetable, AI & policy search."""
import logging
import time
from datetime import datetime, timedelta

from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from advisories import ADVISORIES
from algo import cosine_similarity, merge_sorted
from db import get_db
from llm_client import LLMOutputError, extract_trip_query
from mock_llm import mock_embed
from models import Booking, Ledger, Route, Trip, User
from schemas import (
    AISearchRequest,
    AISearchResponse,
    AdvisoryMatchOut,
    BookingCreate,
    BookingListResponse,
    BookingOut,
    BookingStatusUpdate,
    CancelBookingOut,
    HealthOut,
    LoginRequest,
    OperatorSummaryOut,
    RegisterRequest,
    ReleaseHoldsOut,
    TimetableEntryOut,
    TokenOut,
    TripListResponse,
    TripOut,
    UserOut,
)
from security import (
    create_access_token,
    get_current_user,
    hash_password,
    require_role,
    verify_password,
)
from seed_data import DESK_NOW, FMT

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("seatdesk")

app = FastAPI(title="SeatDesk API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5500"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_process_time_header(request: Request, call_next):
    """Measure request duration, attach X-Process-Time header, and log one line."""
    start = time.perf_counter()
    response = await call_next(request)
    elapsed = time.perf_counter() - start
    response.headers["X-Process-Time"] = f"{elapsed:.6f}"
    logger.info("%s %s -> %s (%.6fs)", request.method, request.url.path, response.status_code, elapsed)
    return response


def hours_until(departure_at: str, now: str) -> float:
    """Return hours from `now` until `departure_at` using YYYY-MM-DD HH:MM:SS timestamps."""
    return (datetime.strptime(departure_at, FMT) - datetime.strptime(now, FMT)).total_seconds() / 3600


def write_notification(booking_id: int, trip_id: int, passenger_id: int, seats: int) -> None:
    """Append a single booking notification line to notifications.log after response delivery."""
    with open("notifications.log", "a", encoding="utf-8") as log_file:
        log_file.write(
            f"booking {booking_id}: trip={trip_id} passenger={passenger_id} "
            f"seats={seats} status=held created_at={DESK_NOW}\n"
        )


def batch_seats_left(db: Session, trips: list[Trip]) -> dict[int, int]:
    """Compute seats_left for each trip in `trips` in a single grouped query."""
    if not trips:
        return {}
    trip_ids = [t.id for t in trips]
    booked_rows = (
        db.query(Booking.trip_id, func.coalesce(func.sum(Booking.seats), 0))
        .filter(Booking.trip_id.in_(trip_ids), Booking.status != "cancelled")
        .group_by(Booking.trip_id)
        .all()
    )
    booked_map = {trip_id: int(booked) for trip_id, booked in booked_rows}
    return {t.id: t.total_seats - booked_map.get(t.id, 0) for t in trips}


def trip_to_out(trip: Trip, seats_left: int) -> TripOut:
    return TripOut(
        id=trip.id,
        origin=trip.route.origin,
        destination=trip.route.destination,
        operator=trip.operator,
        departure_at=trip.departure_at,
        bus_type=trip.bus_type,
        fare_inr=trip.fare_inr,
        seats_left=seats_left,
    )


def query_filtered_trips(
    db: Session,
    origin: str | None = None,
    destination: str | None = None,
    bus_type: str | None = None,
    max_fare: int | None = None,
):
    """Build the shared upcoming-trips SQLAlchemy query ordered by Trip.id ascending."""
    q = (
        db.query(Trip)
        .join(Route, Trip.route_id == Route.id)
        .options(joinedload(Trip.route))
        .filter(Trip.departure_at >= DESK_NOW)
    )
    if origin is not None:
        q = q.filter(func.lower(Route.origin) == origin.lower())
    if destination is not None:
        q = q.filter(func.lower(Route.destination) == destination.lower())
    if bus_type is not None:
        q = q.filter(func.lower(Trip.bus_type) == bus_type.lower())
    if max_fare is not None:
        q = q.filter(Trip.fare_inr <= max_fare)
    return q.order_by(Trip.id.asc())


# Precompute advisory embeddings once from title + " " + text
ADVISORY_VECTORS = [
    (adv, mock_embed(f"{adv['title']} {adv['text']}"))
    for adv in ADVISORIES
]


@app.get("/health", response_model=HealthOut)
def health():
    return HealthOut(status="ok")


@app.post("/auth/register", response_model=TokenOut, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email already registered")
    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name,
        role="passenger",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return TokenOut(access_token=create_access_token(user.id, user.role))


@app.post("/auth/login", response_model=TokenOut)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Wrong email or password",
        )
    return TokenOut(access_token=create_access_token(user.id, user.role))


@app.get("/auth/me", response_model=UserOut)
def auth_me(current_user: User = Depends(get_current_user)):
    return current_user


@app.get("/trips", response_model=TripListResponse)
def list_trips(
    origin: str | None = None,
    destination: str | None = None,
    bus_type: str | None = None,
    max_fare: int | None = Query(default=None, gt=0),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
):
    q = query_filtered_trips(db, origin=origin, destination=destination, bus_type=bus_type, max_fare=max_fare)
    total = q.count()
    trips = q.offset((page - 1) * limit).limit(limit).all()
    seats_map = batch_seats_left(db, trips)
    items = [trip_to_out(t, seats_map[t.id]) for t in trips]
    return TripListResponse(items=items, total=total, page=page, limit=limit)


@app.get("/trips/{trip_id}", response_model=TripOut)
def get_trip(trip_id: int, db: Session = Depends(get_db)):
    trip = db.query(Trip).options(joinedload(Trip.route)).filter(Trip.id == trip_id).first()
    if trip is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
    seats_map = batch_seats_left(db, [trip])
    return trip_to_out(trip, seats_map[trip.id])


@app.post("/bookings", response_model=BookingOut, status_code=status.HTTP_201_CREATED)
def create_booking(
    payload: BookingCreate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("passenger")),
    db: Session = Depends(get_db),
):
    trip = db.query(Trip).filter(Trip.id == payload.trip_id).first()
    if trip is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
    if trip.departure_at < DESK_NOW:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Trip has already departed")

    seats_left = batch_seats_left(db, [trip])[trip.id]
    if payload.seats > seats_left:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Not enough seats available: {seats_left} seats are left",
        )

    booking = Booking(
        trip_id=trip.id,
        passenger_id=current_user.id,
        seats=payload.seats,
        amount_inr=payload.seats * trip.fare_inr,
        status="held",
        created_at=DESK_NOW,
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)

    background_tasks.add_task(write_notification, booking.id, booking.trip_id, booking.passenger_id, booking.seats)
    return booking


@app.get("/bookings", response_model=BookingListResponse)
def list_bookings(
    booking_status: str | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=50),
    current_user: User = Depends(require_role("passenger", "operator")),
    db: Session = Depends(get_db),
):
    q = db.query(Booking)
    if current_user.role == "passenger":
        q = q.filter(Booking.passenger_id == current_user.id)
    if booking_status is not None:
        q = q.filter(Booking.status == booking_status)
    q = q.order_by(Booking.id.asc())
    total = q.count()
    items = q.offset((page - 1) * limit).limit(limit).all()
    return BookingListResponse(items=items, total=total, page=page, limit=limit)


@app.post("/bookings/{booking_id}/pay", response_model=BookingOut)
def pay_booking(
    booking_id: int,
    current_user: User = Depends(require_role("passenger")),
    db: Session = Depends(get_db),
):
    booking = db.query(Booking).filter(Booking.id == booking_id).first()
    if booking is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")
    if booking.passenger_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your booking")
    if booking.status != "held":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only held bookings can be paid")

    booking.status = "confirmed"
    db.add(Ledger(booking_id=booking.id, entry_type="charge", amount_inr=booking.amount_inr))
    db.commit()
    db.refresh(booking)
    return booking


@app.patch("/bookings/{booking_id}/status", response_model=BookingOut)
def update_booking_status(
    booking_id: int,
    payload: BookingStatusUpdate,
    current_user: User = Depends(require_role("operator", "conductor")),
    db: Session = Depends(get_db),
):
    booking = db.query(Booking).filter(Booking.id == booking_id).first()
    if booking is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")

    allowed = {
        ("confirmed", "boarded"),
        ("boarded", "completed"),
    }
    if (booking.status, payload.status) not in allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot change booking status from {booking.status} to {payload.status}",
        )

    booking.status = payload.status
    db.commit()
    db.refresh(booking)
    return booking


@app.post("/bookings/{booking_id}/cancel", response_model=CancelBookingOut)
def cancel_booking(
    booking_id: int,
    current_user: User = Depends(require_role("passenger")),
    db: Session = Depends(get_db),
):
    booking = (
        db.query(Booking)
        .options(joinedload(Booking.trip))
        .filter(Booking.id == booking_id)
        .first()
    )
    if booking is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")
    if booking.passenger_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your booking")
    if booking.status not in ("held", "confirmed"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only held or confirmed bookings can be cancelled",
        )

    refund_inr = 0
    if booking.status == "confirmed":
        hrs = hours_until(booking.trip.departure_at, DESK_NOW)
        pct = 90 if hrs >= 24 else (50 if hrs >= 12 else 0)
        refund_inr = booking.amount_inr * pct // 100
        if refund_inr > 0:
            db.add(Ledger(booking_id=booking.id, entry_type="refund", amount_inr=refund_inr))

    booking.status = "cancelled"
    db.commit()
    return CancelBookingOut(id=booking.id, status="cancelled", refund_inr=refund_inr)


@app.get("/operator/summary", response_model=OperatorSummaryOut)
def operator_summary(
    current_user: User = Depends(require_role("operator")),
    db: Session = Depends(get_db),
):
    charge_sum = (
        db.query(func.coalesce(func.sum(Ledger.amount_inr), 0))
        .filter(Ledger.entry_type == "charge")
        .scalar()
    )
    refund_sum = (
        db.query(func.coalesce(func.sum(Ledger.amount_inr), 0))
        .filter(Ledger.entry_type == "refund")
        .scalar()
    )
    revenue_inr = int(charge_sum) - int(refund_sum)

    status_rows = db.query(Booking.status, func.count(Booking.id)).group_by(Booking.status).all()
    bookings_by_status = {s: int(cnt) for s, cnt in status_rows if cnt > 0}

    busiest = (
        db.query(Route.id, Route.origin, Route.destination, func.sum(Booking.seats).label("total_seats"))
        .join(Trip, Trip.route_id == Route.id)
        .join(Booking, Booking.trip_id == Trip.id)
        .filter(Booking.status != "cancelled")
        .group_by(Route.id, Route.origin, Route.destination)
        .order_by(func.sum(Booking.seats).desc(), Route.id.asc())
        .first()
    )
    if busiest is None:
        busiest_route = ""
        busiest_route_seats = 0
    else:
        busiest_route = f"{busiest.origin} to {busiest.destination}"
        busiest_route_seats = int(busiest.total_seats)

    return OperatorSummaryOut(
        revenue_inr=revenue_inr,
        bookings_by_status=bookings_by_status,
        busiest_route=busiest_route,
        busiest_route_seats=busiest_route_seats,
    )


@app.post("/operator/release-stale-holds", response_model=ReleaseHoldsOut)
def release_stale_holds(
    current_user: User = Depends(require_role("operator")),
    db: Session = Depends(get_db),
):
    cutoff = (datetime.strptime(DESK_NOW, FMT) - timedelta(minutes=15)).strftime(FMT)
    stale = (
        db.query(Booking)
        .filter(Booking.status == "held", Booking.created_at < cutoff)
        .order_by(Booking.id.asc())
        .all()
    )
    released_ids = [b.id for b in stale]
    for booking in stale:
        booking.status = "cancelled"
    db.commit()
    return ReleaseHoldsOut(released=len(released_ids), booking_ids=released_ids)


@app.get("/routes/{route_id}/timetable", response_model=list[TimetableEntryOut])
def route_timetable(
    route_id: int,
    operator_a: str = Query(...),
    operator_b: str = Query(...),
    db: Session = Depends(get_db),
):
    route = db.query(Route).filter(Route.id == route_id).first()
    if route is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Route not found")

    upcoming = (
        db.query(Trip)
        .filter(Trip.route_id == route_id, Trip.departure_at >= DESK_NOW)
        .order_by(Trip.departure_at.asc(), Trip.id.asc())
        .all()
    )
    list_a = [t for t in upcoming if t.operator == operator_a]
    list_b = [t for t in upcoming if t.operator == operator_b]
    merged = merge_sorted(list_a, list_b, key=lambda t: t.departure_at)
    return [
        TimetableEntryOut(trip_id=t.id, operator=t.operator, departure_at=t.departure_at)
        for t in merged
    ]


@app.post("/ai/search", response_model=AISearchResponse)
def ai_search(payload: AISearchRequest, db: Session = Depends(get_db)):
    try:
        parsed = extract_trip_query(payload.query)
    except LLMOutputError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))

    q = query_filtered_trips(
        db,
        origin=parsed.origin,
        destination=parsed.destination,
        bus_type=parsed.bus_type,
        max_fare=parsed.max_fare_inr,
    )
    total = q.count()
    trips = q.limit(5).all()
    seats_map = batch_seats_left(db, trips)
    return AISearchResponse(
        parsed=parsed,
        total=total,
        trips=[trip_to_out(t, seats_map[t.id]) for t in trips],
    )


@app.get("/advisories/search", response_model=list[AdvisoryMatchOut])
def search_advisories(
    q: str = Query(..., min_length=3),
    top_k: int = Query(default=3, ge=1, le=8),
):
    q_vec = mock_embed(q)
    scored = []
    for adv, adv_vec in ADVISORY_VECTORS:
        score = round(cosine_similarity(q_vec, adv_vec), 4)
        scored.append((adv["id"], adv["title"], score))
    scored.sort(key=lambda item: (-item[2], item[0]))
    return [
        AdvisoryMatchOut(id=adv_id, title=title, score=score)
        for adv_id, title, score in scored[:top_k]
    ]
