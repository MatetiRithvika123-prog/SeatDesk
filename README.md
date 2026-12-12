# SeatDesk

SeatDesk is a secured intercity bus seat-inventory, booking, payment, cancellation, and operations desk built with FastAPI, SQLAlchemy 2.x, SQLite, and a plain HTML/CSS/JavaScript browser client.

## 1. Run

Run these commands from a clean clone of the repository:

```bash
python -m venv .venv
```

Activate the virtual environment:

- Windows (PowerShell):
  ```powershell
  .venv\Scripts\Activate.ps1
  ```
- macOS / Linux:
  ```bash
  source .venv/bin/activate
  ```

Install dependencies, configure `.env`, seed the database, and start both servers:

```bash
pip install -r requirements.txt
cp .env.example .env
python load_seed.py
uvicorn main:app --port 8000
```

In a second terminal (with the virtual environment activated or any Python 3.11+ interpreter), serve the browser client:

```bash
python -m http.server 5500 --directory web
```

Open `http://localhost:5500` in your browser. Interactive API documentation is available at `http://127.0.0.1:8000/docs`.

## 2. Configuration

Environment variables (read from `.env` via `python-dotenv`):

| Variable | Default / `.env.example` value | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///./seatdesk.db` | SQLAlchemy database connection URL (defaults to local SQLite when unset) |
| `JWT_SECRET` | `seatdesk-dev-secret-change-in-production-2026` | HS256 JWT signing secret (development-only 45-character value in `.env.example`) |
| `JWT_EXPIRE_MINUTES` | `60` | JWT token lifetime in minutes |
| `LLM_MODE` | `mock` | Trip-search parser mode (`mock` uses offline `mock_llm.py`; `gemini` uses hosted Gemini API) |
| `GEMINI_API_KEY` | *(blank)* | API key required only when `LLM_MODE=gemini` |

### Switching to PostgreSQL or Hosted Gemini

- **PostgreSQL:** Install `psycopg[binary]` or `psycopg2-binary` and set `DATABASE_URL=postgresql://user:password@host:5432/dbname` in `.env`. Because `load_seed.py` inserts explicit `id` values, advance each table sequence afterwards so newly created rows do not collide:
  ```sql
  SELECT setval(pg_get_serial_sequence('users', 'id'), (SELECT MAX(id) FROM users));
  SELECT setval(pg_get_serial_sequence('routes', 'id'), (SELECT MAX(id) FROM routes));
  SELECT setval(pg_get_serial_sequence('trips', 'id'), (SELECT MAX(id) FROM trips));
  SELECT setval(pg_get_serial_sequence('bookings', 'id'), (SELECT MAX(id) FROM bookings));
  SELECT setval(pg_get_serial_sequence('ledger', 'id'), (SELECT MAX(id) FROM ledger));
  ```
- **Hosted Gemini (`LLM_MODE=gemini`):** Install `google-genai`, set `LLM_MODE=gemini`, and set `GEMINI_API_KEY` in `.env` (never commit `.env`).

## 3. Endpoint table

| Method & Path | Role | Success | Failure |
| --- | --- | --- | --- |
| `GET /health` | Anyone | `200` `{"status": "ok"}` | — |
| `POST /auth/register` | Anyone | `201` Bearer token | `400` duplicate email; `422` password < 8 chars or > 72 bytes, or invalid body |
| `POST /auth/login` | Anyone | `200` Bearer token | `401` `Wrong email or password` |
| `GET /auth/me` | Any signed-in user | `200` user profile (no `password_hash`) | `401` missing, invalid, or expired token |
| `GET /trips` | Anyone | `200` paged upcoming trips | `422` invalid query parameters |
| `GET /trips/{trip_id}` | Anyone | `200` single trip | `404` unknown trip |
| `POST /bookings` | `passenger` | `201` held booking + background log | `400` departed or insufficient seats; `401`; `403`; `404`; `422` |
| `GET /bookings` | `passenger` (own), `operator` (all) | `200` paged bookings | `401`; `403` for `conductor` |
| `POST /bookings/{booking_id}/pay` | `passenger` (owner) | `200` confirmed booking + charge ledger | `400` not held; `401`; `403`; `404` |
| `PATCH /bookings/{booking_id}/status` | `operator`, `conductor` | `200` updated booking | `400` invalid transition; `401`; `403`; `404`; `422` invalid status |
| `POST /bookings/{booking_id}/cancel` | `passenger` (owner) | `200` `{id, status, refund_inr}` | `400` not cancellable; `401`; `403`; `404` |
| `GET /operator/summary` | `operator` | `200` revenue, status counts, busiest route | `401`; `403` |
| `POST /operator/release-stale-holds` | `operator` | `200` `{released, booking_ids}` | `401`; `403` |
| `GET /routes/{route_id}/timetable` | Anyone | `200` merged operator trips | `404` unknown route; `422` missing `operator_a` or `operator_b` |
| `POST /ai/search` | Anyone | `200` `{parsed, total, trips}` | `422` invalid body; `502` empty or invalid model reply |
| `GET /advisories/search` | Anyone | `200` ranked advisory matches | `422` `q` < 3 chars or `top_k` outside `1..8` |

## 4. Algorithms

| Function | Approach | Time Complexity | Measured Counts (`n = 50` fares) |
| --- | --- | --- | --- |
| `merge_sorted(a, b, key)` | Two-pointer merge, ties favour `a` | $O(n + m)$ | — |
| `second_highest_fare(fares)` | Single pass tracking top two distinct values | $O(n)$ | — |
| `duplicate_bookings(bookings)` | Dictionary counting of `(passenger_id, trip_id)` | $O(n + k \log k)$ | — |
| `pairs_for_budget_nested(fares, budget)` | Two nested loops over $i < j$ | $O(n^2)$ | `1225` comparisons |
| `pairs_for_budget_hashed(fares, budget)` | Single pass with hash map of seen values + sort of matches | $O(n)$ pass | `50` lookups |

A Python dictionary lookup computes the key's hash and jumps directly to its hash-table slot in $O(1)$ average time, so each lookup takes constant time rather than scanning earlier elements as the list grows.

## 5. Verification log

### Seed loader (Part A)

```text
> python seed_data.py
{'users': 20, 'routes': 10, 'trips': 50, 'bookings': 110, 'ledger': 102}

> python load_seed.py
loaded: users=20 routes=10 trips=50 bookings=110 ledger=102

> python load_seed.py
loaded: users=20 routes=10 trips=50 bookings=110 ledger=102
```

### SQL reports R1–R5 (`sql/reports.sql`)

```text
=== Q1 (R1) ===
('Bengaluru', 'Chennai', 6, 24, 16440)
('Chennai', 'Bengaluru', 9, 21, 12230)
('Bengaluru', 'Hyderabad', 11, 27, 33070)
('Hyderabad', 'Bengaluru', 7, 21, 27900)
('Pune', 'Mumbai', 8, 21, 6620)
('Mumbai', 'Pune', 10, 29, 9730)
('Mumbai', 'Goa', 7, 17, 15450)
('Goa', 'Mumbai', 16, 38, 37440)
('Pune', 'Goa', 8, 24, 22100)
('Hyderabad', 'Pune', 10, 18, 14220)

=== Q2 (R2) ===
('AC Seater', 67750)
('AC Sleeper', 70000)

=== Q3 (R3) ===
(13, 'Bengaluru', 'Hyderabad', 0)
(17, 'Hyderabad', 'Bengaluru', 0)
(20, 'Hyderabad', 'Bengaluru', 0)
(50, 'Hyderabad', 'Pune', 0)

=== Q4 (R4) ===
(8, '2026-12-01 08:40:00')
(11, '2026-12-01 08:02:00')
(14, '2026-12-01 08:34:00')
(25, '2026-12-01 08:02:00')
(28, '2026-12-01 08:07:00')
(58, '2026-12-01 08:41:00')
(63, '2026-12-01 08:44:00')
(78, '2026-12-01 08:29:00')
(104, '2026-12-01 08:36:00')
(105, '2026-12-01 08:09:00')
(106, '2026-12-01 08:20:00')
(107, '2026-12-01 08:21:00')

=== Q5 (R5) ===
('charge', 90, 195670)
('refund', 12, 12965)
```

**R3 interpretation:** An `INNER JOIN` between `trips` and `bookings` would return only the `46` trips that have at least one booking, omitting the `4` unbooked trips. Using `COUNT(*)` instead of `COUNT(b.id)` in R3 would report `1` for each of those four empty trips because the `LEFT JOIN` produces one NULL-extended row for every unmatched trip, and `COUNT(*)` counts rows rather than non-NULL booking keys.

### Part C checkpoints (Algorithms, Timetable, AI Search, Advisory Search)

```text
C1 unit & seed checkpoints:
- merge_sorted([360, 540, 1320], [375, 540, 900]) -> [360, 375, 540, 540, 900, 1320]
- merge_sorted([], [5]) -> [5]
- merge_sorted([(1, 'a'), (2, 'a')], [(1, 'b'), (2, 'b')], key=lambda t: t[0]) -> [(1, 'a'), (1, 'b'), (2, 'a'), (2, 'b')]
- second_highest_fare([920, 700, 920, 690, 700]) -> 700; [500, 500] -> None; [] -> None
- second_highest_fare(seed fares) -> 1500 (max 1530)
- duplicate_bookings(seed bookings) -> [(6, 15), (15, 48), (18, 47), (20, 43)]
- budget=1000: pairs=[(0, 25), (2, 24), (23, 42), (27, 42)], nested comparisons=1225, hashed lookups=50
- budget=1500: pairs=[(0, 34), (2, 33), (17, 29), (20, 30), (20, 43), (25, 40), (35, 45), (35, 47), (42, 44), (45, 46), (46, 47)], nested comparisons=1225, hashed lookups=50
- cosine_similarity unit values: 1.0, 0.0, 0.0, 1.0, 0.5 (within 1e-9)

C2 GET /routes/{route_id}/timetable:
- route 1 (Coastline Express & Highway Kings): [{'trip_id': 2, 'operator': 'Highway Kings', 'departure_at': '2026-12-01 18:00:00'}, {'trip_id': 3, 'operator': 'Coastline Express', 'departure_at': '2026-12-02 06:15:00'}, {'trip_id': 4, 'operator': 'Highway Kings', 'departure_at': '2026-12-02 21:45:00'}, {'trip_id': 5, 'operator': 'Coastline Express', 'departure_at': '2026-12-03 10:00:00'}]
- swapped parameters: identical list
- operator_a=Highway Kings&operator_b=Nobody -> trip ids [2, 4]
- /routes/999/timetable -> 404; missing param -> 422

C3 POST /ai/search:
- "Pune to Goa under 800" -> 200 total=2 ids=[42, 43]
- "I need an AC sleeper from Mumbai to Goa below INR 1,200" -> 200 total=0 ids=[]
- "non ac bus Hyderabad to Pune" -> 200 total=2 ids=[47, 48]
- "anything leaving Chennai" -> 200 total=4 ids=[7, 8, 9, 10]
- "cheap bus to Bengaluru within 600 rupees" -> 200 total=3 ids=[8, 9, 10]
- "hello there" -> 502; "Delhi to Jaipur under 500" -> 502; invalid body -> 422

C4 GET /advisories/search:
- "refund for cancelling a ticket" -> [{'id': 1, 'title': 'Cancellation and refund policy', 'score': 0.4042}, {'id': 3, 'title': 'Boarding time', 'score': 0.3397}, {'id': 8, 'title': 'Delayed departure', 'score': 0.2981}]
- "luggage kg allowance" -> [{'id': 2, 'title': 'Luggage allowance', 'score': 0.6236}, {'id': 6, 'title': 'Rest stops', 'score': 0.2722}, {'id': 3, 'title': 'Boarding time', 'score': 0.2265}]
- "pay seat hold within minutes" -> [{'id': 5, 'title': 'Seat hold timer', 'score': 0.6025}, {'id': 7, 'title': 'Child fares', 'score': 0.2683}, {'id': 3, 'title': 'Boarding time', 'score': 0.2631}]
- "child ticket" -> [{'id': 7, 'title': 'Child fares', 'score': 0.4243}, {'id': 3, 'title': 'Boarding time', 'score': 0.2774}, {'id': 8, 'title': 'Delayed departure', 'score': 0.1826}]
- GET /advisories/search?q=ab -> 422
```

### Part B walkthrough (W01–W28), JWT security, and CORS

```text
W01: 200 {'status': 'ok'}
W02: 401 {'detail': 'Wrong email or password'} (also >72-byte password -> 401)
W03: 200 {'id': 5, 'email': 'aarav@mail.test', 'full_name': 'Aarav Rao', 'role': 'passenger'} (no password_hash)
W04: 401 {'detail': 'Not authenticated'}
JWT Tamper/Wrong-Secret/Expired: 401 {'detail': 'Invalid or expired token'}
W05: 201 {'token_type': 'bearer', 'has_token': True}
W06: 400 {'detail': 'Email already registered'}
W07: 422 (short password and >72-byte password)
W08: 200 X-Process-Time: 0.008261 total=40 page=1 limit=10 ids=[2, 3, 4, 5, 7, 8, 9, 10, 12, 13] first={'id': 2, 'origin': 'Bengaluru', 'destination': 'Chennai', 'operator': 'Highway Kings', 'departure_at': '2026-12-01 18:00:00', 'bus_type': 'AC Sleeper', 'fare_inr': 920, 'seats_left': 26}
W09: 200 total=4 ids=[42, 43, 44, 45]
W10: 200 total=12 ids=[5, 8, 9, 10, 22, 23, 24, 25, 27, 28]
W11: 200 total=2 ids=[42, 43]
W12: 200 total=40 page=2 limit=15 ids=[20, 22, 23, 24, 25, 27, 28, 29, 30, 32, 33, 34, 35, 37, 38]
W13: 422 (max_fare=0), 422 (limit=51)
W14: 200 {'id': 22, 'origin': 'Pune', 'destination': 'Mumbai', 'operator': 'Highway Kings', 'departure_at': '2026-12-01 18:00:00', 'bus_type': 'AC Seater', 'fare_inr': 280, 'seats_left': 35} | 404
W15: 403 {'detail': 'Insufficient permissions'}
W16: 200 {'revenue_inr': 182705, 'bookings_by_status': {'cancelled': 18, 'completed': 16, 'confirmed': 62, 'held': 14}, 'busiest_route': 'Goa to Mumbai', 'busiest_route_seats': 38}
W17: 200 {'released': 12, 'booking_ids': [8, 11, 14, 25, 28, 58, 63, 78, 104, 105, 106, 107]} | {'released': 0, 'booking_ids': []}
W18: 200 {'revenue_inr': 182705, 'bookings_by_status': {'cancelled': 30, 'completed': 16, 'confirmed': 62, 'held': 2}, 'busiest_route': 'Goa to Mumbai', 'busiest_route_seats': 34}
W19: 201 {'id': 111, 'trip_id': 22, 'passenger_id': 5, 'seats': 3, 'amount_inr': 840, 'status': 'held', 'created_at': '2026-12-01 09:00:00'} (notifications.log updated; GET /trips/22 seats_left=32)
W20: [422, 422, 404, 400, 403, 401]
W21: created 112-115 (amount_inr=8940 each), seats_left=0, final 400: {'detail': 'Not enough seats available: 0 seats are left'}
W22: 403 (diya), 200 confirmed (aarav), 400 (aarav again)
W23: 200 {'revenue_inr': 183545, 'bookings_by_status': {'cancelled': 30, 'completed': 16, 'confirmed': 63, 'held': 6}, 'busiest_route': 'Bengaluru to Hyderabad', 'busiest_route_seats': 47}
W24: [403, 400, 422, 200 (boarded), 400, 200 (completed), 400 (cancel completed)]
W25: {'id': 3, 'status': 'cancelled', 'refund_inr': 740} {'id': 18, 'status': 'cancelled', 'refund_inr': 2034} {'id': 1, 'status': 'cancelled', 'refund_inr': 0} 400 {'id': 6, 'status': 'cancelled', 'refund_inr': 0} 403
W26: 200 total=5 ids=[38, 112, 113, 114, 115]
W27: aarav total=15 ids=[22, 27, 28, 35, 41, 62, 72, 82, 91, 106] | conductor 403 | ops total=115
W28: 200 {'revenue_inr': 180771, 'bookings_by_status': {'cancelled': 34, 'completed': 17, 'confirmed': 59, 'held': 5}, 'busiest_route': 'Bengaluru to Hyderabad', 'busiest_route_seats': 45}
Ledger after W28: total=105, refunds=14

CORS preflight OPTIONS /bookings:
- Origin: http://localhost:5500, Access-Control-Request-Method: POST -> 200, access-control-allow-origin: http://localhost:5500
- Origin: http://evil.test, Access-Control-Request-Method: POST -> 400, access-control-allow-origin header absent
```

### Frontend checkpoints (F1–F10)

Executed against live servers (`http://localhost:5500` and `http://127.0.0.1:8000`) on a freshly seeded database using a Node.js DOM harness running the served `web/js/api.js` and `web/js/app.js`:

```text
F1: 10 cards | message: 40 trips found
F2: http://127.0.0.1:8000/trips?origin=Pune&destination=Goa | 4 cards | 4 trips found | first card: Pune to Goa
F3: Max fare must be a positive whole number (for "abc" and "0") | requests sent: 0
F4: 10 cards | 12 trips found
F5: empty | No trips found
F6: Please log in first | requests sent: 0
F7: Wrong email or password | token: null
F8: Logged in as diya@mail.test | token parts: 3
F9: Seat held: booking #111, INR 620
F10: seats left 41 seats left -> 40 seats left | message still: Seat held: booking #111, INR 620
```
