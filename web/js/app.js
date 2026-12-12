const TOKEN_KEY = "seatdesk_token";

const searchForm = document.getElementById("search-form");
const loginForm = document.getElementById("login-form");
const originInput = document.getElementById("origin");
const destinationInput = document.getElementById("destination");
const maxFareInput = document.getElementById("max-fare");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const messageEl = document.getElementById("message");
const tripListEl = document.getElementById("trip-list");
const authStatusEl = document.getElementById("auth-status");

function isPositiveWholeNumber(value) {
  return /^[1-9]\d*$/.test(value);
}

function renderTrips(items) {
  while (tripListEl.firstChild) {
    tripListEl.removeChild(tripListEl.firstChild);
  }

  if (!items || items.length === 0) {
    const emptyEl = document.createElement("p");
    emptyEl.className = "empty";
    emptyEl.textContent = "No trips found";
    tripListEl.appendChild(emptyEl);
    return;
  }

  items.forEach(function (trip) {
    const card = document.createElement("article");
    card.className = "trip-card";

    const title = document.createElement("h3");
    title.textContent = trip.origin + " to " + trip.destination;

    const opLine = document.createElement("p");
    opLine.textContent = trip.operator + " - " + trip.bus_type;

    const depLine = document.createElement("p");
    depLine.textContent = trip.departure_at;

    const fareLine = document.createElement("p");
    fareLine.className = "trip-fare";
    fareLine.textContent = "INR " + trip.fare_inr;

    const seatsLine = document.createElement("p");
    seatsLine.className = "trip-seats";
    seatsLine.textContent = trip.seats_left + " seats left";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "book-btn";
    btn.setAttribute("data-trip-id", String(trip.id));
    btn.textContent = "Book Now";

    card.appendChild(title);
    card.appendChild(opLine);
    card.appendChild(depLine);
    card.appendChild(fareLine);
    card.appendChild(seatsLine);
    card.appendChild(btn);

    tripListEl.appendChild(card);
  });
}

function loadTrips(updateMessage) {
  const origin = originInput.value.trim();
  const destination = destinationInput.value.trim();
  const maxFare = maxFareInput.value.trim();

  if (maxFare !== "" && !isPositiveWholeNumber(maxFare)) {
    messageEl.textContent = "Max fare must be a positive whole number";
    return;
  }

  if (updateMessage) {
    messageEl.textContent = "Loading trips...";
  }

  fetchTrips(origin, destination, maxFare)
    .then(function (data) {
      renderTrips(data.items);
      if (updateMessage) {
        messageEl.textContent = data.total + " trips found";
      }
    })
    .catch(function () {
      messageEl.textContent = "Could not reach SeatDesk";
    });
}

searchForm.addEventListener("submit", function (event) {
  event.preventDefault();
  loadTrips(true);
});

loginForm.addEventListener("submit", function (event) {
  event.preventDefault();
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  loginUser(email, password)
    .then(function (res) {
      if (res.status === 200) {
        localStorage.setItem(TOKEN_KEY, res.data.access_token);
        messageEl.textContent = "Logged in as " + email;
        if (authStatusEl) {
          authStatusEl.textContent = email;
        }
      } else if (typeof res.data.detail === "string") {
        messageEl.textContent = res.data.detail;
      } else {
        messageEl.textContent = "Login failed";
      }
    })
    .catch(function () {
      messageEl.textContent = "Could not reach SeatDesk";
    });
});

tripListEl.addEventListener("click", function (event) {
  if (!event.target.classList.contains("book-btn")) {
    return;
  }

  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    messageEl.textContent = "Please log in first";
    return;
  }

  const tripId = Number(event.target.getAttribute("data-trip-id"));
  createBooking(tripId, 1, token)
    .then(function (res) {
      if (res.status === 201) {
        messageEl.textContent = "Seat held: booking #" + res.data.id + ", INR " + res.data.amount_inr;
        loadTrips(false);
      } else if (typeof res.data.detail === "string") {
        messageEl.textContent = res.data.detail;
      } else {
        messageEl.textContent = "Booking failed";
      }
    })
    .catch(function () {
      messageEl.textContent = "Could not reach SeatDesk";
    });
});

loadTrips(true);
