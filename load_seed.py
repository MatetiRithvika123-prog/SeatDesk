"""Deterministic, repeatable database seed loader for SeatDesk."""
import bcrypt

import seed_data
from db import Base, SessionLocal, engine
from models import Booking, Ledger, Route, Trip, User


def load():
    """Drop and recreate all tables, then load deterministic seed data in parent-to-child order."""
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    data = seed_data.build()
    demo_pw_bytes = data["demo_password"].encode("utf-8")

    db = SessionLocal()
    try:
        for u in data["users"]:
            pw_hash = bcrypt.hashpw(demo_pw_bytes, bcrypt.gensalt()).decode("utf-8")
            db.add(
                User(
                    id=u["id"],
                    email=u["email"],
                    password_hash=pw_hash,
                    full_name=u["full_name"],
                    role=u["role"],
                )
            )
        db.flush()

        for r in data["routes"]:
            db.add(Route(**r))
        db.flush()

        for t in data["trips"]:
            db.add(Trip(**t))
        db.flush()

        for b in data["bookings"]:
            db.add(Booking(**b))
        db.flush()

        for entry in data["ledger"]:
            db.add(Ledger(**entry))
        db.commit()
    finally:
        db.close()

    print(
        f"loaded: users={len(data['users'])} routes={len(data['routes'])} "
        f"trips={len(data['trips'])} bookings={len(data['bookings'])} ledger={len(data['ledger'])}"
    )


if __name__ == "__main__":
    load()
