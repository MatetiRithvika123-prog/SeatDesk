const API_BASE = "http://127.0.0.1:8000";

function buildTripsUrl(origin, destination, maxFare) {
  const params = [];
  if (origin) {
    params.push("origin=" + encodeURIComponent(origin));
  }
  if (destination) {
    params.push("destination=" + encodeURIComponent(destination));
  }
  if (maxFare) {
    params.push("max_fare=" + encodeURIComponent(maxFare));
  }
  return API_BASE + "/trips" + (params.length > 0 ? "?" + params.join("&") : "");
}

function fetchTrips(origin, destination, maxFare) {
  const url = buildTripsUrl(origin, destination, maxFare);
  return fetch(url).then(function (res) {
    return res.json();
  });
}

function apiJsonRequest(path, options) {
  return fetch(API_BASE + path, options).then(function (res) {
    return res.text().then(function (raw) {
      let data = {};
      if (raw) {
        try {
          data = JSON.parse(raw);
        } catch (err) {
          data = { detail: raw };
        }
      }
      return { status: res.status, ok: res.ok, data: data };
    });
  });
}

function authHeaders(token, includeJson) {
  const headers = {};
  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers["Authorization"] = "Bearer " + token;
  }
  return headers;
}

function loginUser(email, password) {
  return apiJsonRequest("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: email, password: password }),
  });
}

function fetchCurrentUser(token) {
  return apiJsonRequest("/auth/me", {
    method: "GET",
    headers: authHeaders(token, false),
  });
}

function fetchTripById(tripId) {
  return apiJsonRequest("/trips/" + encodeURIComponent(String(tripId)), {
    method: "GET",
  });
}

function createBooking(tripId, seats, token) {
  return apiJsonRequest("/bookings", {
    method: "POST",
    headers: authHeaders(token, true),
    body: JSON.stringify({ trip_id: tripId, seats: seats }),
  });
}

function fetchBookings(token, statusFilter, page, limit) {
  const params = [];
  if (statusFilter) {
    params.push("status=" + encodeURIComponent(statusFilter));
  }
  if (page) {
    params.push("page=" + encodeURIComponent(String(page)));
  }
  if (limit) {
    params.push("limit=" + encodeURIComponent(String(limit)));
  }
  const query = params.length > 0 ? "?" + params.join("&") : "";
  return apiJsonRequest("/bookings" + query, {
    method: "GET",
    headers: authHeaders(token, false),
  });
}

function payBooking(bookingId, token) {
  return apiJsonRequest("/bookings/" + encodeURIComponent(String(bookingId)) + "/pay", {
    method: "POST",
    headers: authHeaders(token, false),
  });
}

function cancelBooking(bookingId, token) {
  return apiJsonRequest("/bookings/" + encodeURIComponent(String(bookingId)) + "/cancel", {
    method: "POST",
    headers: authHeaders(token, false),
  });
}

function fetchOperatorSummary(token) {
  return apiJsonRequest("/operator/summary", {
    method: "GET",
    headers: authHeaders(token, false),
  });
}

function releaseStaleHolds(token) {
  return apiJsonRequest("/operator/release-stale-holds", {
    method: "POST",
    headers: authHeaders(token, false),
  });
}

function searchTripsAI(queryText) {
  return apiJsonRequest("/ai/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: queryText }),
  });
}

function searchAdvisories(queryText, topK) {
  const params = ["q=" + encodeURIComponent(queryText)];
  if (topK) {
    params.push("top_k=" + encodeURIComponent(String(topK)));
  }
  return apiJsonRequest("/advisories/search?" + params.join("&"), {
    method: "GET",
  });
}
