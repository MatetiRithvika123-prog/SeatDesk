const TOKEN_KEY = "seatdesk_token";

const searchForm = document.getElementById("search-form");
const loginForm = document.getElementById("login-form");
const originInput = document.getElementById("origin");
const destinationInput = document.getElementById("destination");
const maxFareInput = document.getElementById("max-fare");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const messageEl = document.getElementById("message");
const statusBarEl = document.getElementById("status-bar");
const tripListEl = document.getElementById("trip-list");
const authStatusEl = document.getElementById("auth-status");

const navLinksEl = document.getElementById("nav-links");
const logoutBtn = document.getElementById("logout-btn");
const authControlsArea = document.getElementById("auth-controls-area");
const searchPanelEl = document.getElementById("search-panel");
const loginPanelEl = document.getElementById("login-panel");
const sessionPanelEl = document.getElementById("session-panel");
const sessionUserNameEl = document.getElementById("session-user-name");
const sessionUserMetaEl = document.getElementById("session-user-meta");

const viewSections = {
  search: document.getElementById("view-search"),
  bookings: document.getElementById("view-bookings"),
  payments: document.getElementById("view-payments"),
  ai: document.getElementById("view-ai"),
  advisories: document.getElementById("view-advisories"),
  "operator-dashboard": document.getElementById("view-operator-dashboard"),
  "operator-bookings": document.getElementById("view-operator-bookings"),
  "operator-holds": document.getElementById("view-operator-holds"),
};

const bookingsStatusFilterEl = document.getElementById("bookings-status-filter");
const refreshBookingsBtn = document.getElementById("refresh-bookings-btn");
const bookingsListEl = document.getElementById("bookings-list");
const bookingsPaginationEl = document.getElementById("bookings-pagination");
const bookingsPrevBtn = document.getElementById("bookings-prev-btn");
const bookingsNextBtn = document.getElementById("bookings-next-btn");
const bookingsPageInfoEl = document.getElementById("bookings-page-info");

const refreshPaymentsBtn = document.getElementById("refresh-payments-btn");
const paymentsSummaryEl = document.getElementById("payments-summary");
const paymentsListEl = document.getElementById("payments-list");

const aiSearchForm = document.getElementById("ai-search-form");
const aiQueryInput = document.getElementById("ai-query-input");
const aiSubmitBtn = document.getElementById("ai-submit-btn");
const aiParsedBoxEl = document.getElementById("ai-parsed-box");
const aiParsedChipsEl = document.getElementById("ai-parsed-chips");
const aiTripListEl = document.getElementById("ai-trip-list");

const advisorySearchForm = document.getElementById("advisory-search-form");
const advisoryQueryInput = document.getElementById("advisory-query-input");
const advisoryTopKEl = document.getElementById("advisory-top-k");
const advisorySubmitBtn = document.getElementById("advisory-submit-btn");
const advisoriesListEl = document.getElementById("advisories-list");

const refreshOperatorBtn = document.getElementById("refresh-operator-btn");
const operatorStatsGridEl = document.getElementById("operator-stats-grid");
const operatorBreakdownEl = document.getElementById("operator-status-breakdown");

const opBookingsStatusFilterEl = document.getElementById("op-bookings-status-filter");
const refreshOpBookingsBtn = document.getElementById("refresh-op-bookings-btn");
const opBookingsListEl = document.getElementById("op-bookings-list");
const opBookingsPaginationEl = document.getElementById("op-bookings-pagination");
const opBookingsPrevBtn = document.getElementById("op-bookings-prev-btn");
const opBookingsNextBtn = document.getElementById("op-bookings-next-btn");
const opBookingsPageInfoEl = document.getElementById("op-bookings-page-info");

const releaseHoldsBtn = document.getElementById("release-holds-btn");
const releaseHoldsResultEl = document.getElementById("release-holds-result");

const confirmModalEl = document.getElementById("confirm-modal");
const confirmTitleEl = document.getElementById("confirm-title");
const confirmBodyEl = document.getElementById("confirm-body");
const confirmCancelBtn = document.getElementById("confirm-cancel-btn");
const confirmAcceptBtn = document.getElementById("confirm-accept-btn");

const state = {
  user: null,
  activeView: "search",
  bookingsPage: 1,
  opBookingsPage: 1,
  tripCache: {},
  bookingsById: {},
  busyBookingAction: false,
  busyOperatorHolds: false,
  pendingConfirmAction: null,
};

function setHidden(el, hidden) {
  if (!el || !el.classList || typeof el.classList.add !== "function") {
    return;
  }
  if (hidden) {
    el.classList.add("hidden");
  } else {
    el.classList.remove("hidden");
  }
}

function clearElement(el) {
  if (!el) {
    return;
  }
  while (el.firstChild) {
    el.removeChild(el.firstChild);
  }
}

function setStatusMessage(text, tone) {
  messageEl.textContent = text;
  if (!statusBarEl || !statusBarEl.classList || typeof statusBarEl.classList.remove !== "function") {
    return;
  }
  statusBarEl.classList.remove("is-error", "is-success");
  if (tone === "error") {
    statusBarEl.classList.add("is-error");
  } else if (tone === "success") {
    statusBarEl.classList.add("is-success");
  }
}

function isPositiveWholeNumber(value) {
  return /^[1-9]\d*$/.test(value);
}

function extractErrorMessage(res, fallback) {
  if (!res || !res.data) {
    return fallback;
  }
  const detail = res.data.detail;
  if (typeof detail === "string") {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map(function (item) {
        return item && item.msg ? item.msg : String(item);
      })
      .join("; ");
  }
  return fallback;
}

function currentRole() {
  return state.user && state.user.role ? state.user.role : "guest";
}

function handleUnauthorized(customMessage) {
  localStorage.removeItem(TOKEN_KEY);
  state.user = null;
  state.bookingsById = {};
  updateAuthChrome();
  switchView("search", true);
  setStatusMessage(customMessage || "Session expired or invalid. Please sign in again.", "error");
}

function handleAuthFailureStatus(res, fallback) {
  if (res.status === 401) {
    handleUnauthorized(extractErrorMessage(res, "Please sign in again."));
    return true;
  }
  if (res.status === 403) {
    setStatusMessage(extractErrorMessage(res, "Insufficient permissions for this action."), "error");
    return true;
  }
  setStatusMessage(extractErrorMessage(res, fallback), "error");
  return false;
}

function updateAuthChrome() {
  const role = currentRole();
  if (state.user) {
    if (authStatusEl) {
      authStatusEl.textContent = state.user.email + " (" + role + ")";
    }
    if (sessionUserNameEl) {
      sessionUserNameEl.textContent = state.user.full_name + " (" + role + ")";
    }
    if (sessionUserMetaEl) {
      sessionUserMetaEl.textContent = "Signed in as " + state.user.email + " · User ID #" + state.user.id;
    }
    setHidden(loginPanelEl, true);
    setHidden(sessionPanelEl, false);
    setHidden(logoutBtn, false);
  } else {
    if (authStatusEl) {
      authStatusEl.textContent = "Guest";
    }
    setHidden(loginPanelEl, false);
    setHidden(sessionPanelEl, true);
    setHidden(logoutBtn, true);
  }

  if (navLinksEl && navLinksEl.children) {
    Array.prototype.forEach.call(navLinksEl.children, function (btn) {
      const rolesAttr = btn.getAttribute("data-roles") || "";
      const allowed = rolesAttr.split(",");
      setHidden(btn, allowed.indexOf(role) === -1);
    });
  }

  if (role === "operator") {
    setHidden(searchPanelEl, true);
    if (authControlsArea && authControlsArea.classList) {
      authControlsArea.classList.add("single-col");
    }
  } else {
    setHidden(searchPanelEl, false);
    if (authControlsArea && authControlsArea.classList) {
      authControlsArea.classList.remove("single-col");
    }
  }
}

function canAccessView(viewName) {
  const role = currentRole();
  if (viewName === "bookings" || viewName === "payments") {
    return role === "passenger";
  }
  if (viewName.indexOf("operator-") === 0) {
    return role === "operator";
  }
  if (viewName === "search" || viewName === "ai" || viewName === "advisories") {
    return role !== "operator";
  }
  return false;
}

function switchView(viewName, skipLoad) {
  if (!canAccessView(viewName)) {
    setStatusMessage("You do not have permission to open that section.", "error");
    return;
  }

  state.activeView = viewName;

  Object.keys(viewSections).forEach(function (key) {
    setHidden(viewSections[key], key !== viewName);
  });

  if (authControlsArea) {
    const showTopSearch = viewName === "search" || currentRole() === "operator" || !state.user;
    setHidden(authControlsArea, !showTopSearch && state.user !== null);
    if (viewName === "search") {
      setHidden(searchPanelEl, false);
    } else if (currentRole() === "passenger") {
      setHidden(searchPanelEl, true);
    }
  }

  if (navLinksEl && navLinksEl.children) {
    Array.prototype.forEach.call(navLinksEl.children, function (btn) {
      if (!btn.classList) {
        return;
      }
      if (btn.getAttribute("data-view") === viewName) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });
  }

  if (skipLoad) {
    return;
  }

  if (viewName === "search") {
    loadTrips(true);
  } else if (viewName === "bookings") {
    loadMyBookings();
  } else if (viewName === "payments") {
    loadPendingPayments();
  } else if (viewName === "operator-dashboard") {
    loadOperatorSummary();
  } else if (viewName === "operator-bookings") {
    loadOperatorBookings();
  }
}

function createTripCard(trip) {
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

  return card;
}

function renderTripsInto(containerEl, items) {
  clearElement(containerEl);

  if (!items || items.length === 0) {
    const emptyEl = document.createElement("p");
    emptyEl.className = "empty";
    emptyEl.textContent = "No trips found";
    containerEl.appendChild(emptyEl);
    return;
  }

  items.forEach(function (trip) {
    state.tripCache[trip.id] = trip;
    containerEl.appendChild(createTripCard(trip));
  });
}

function renderTrips(items) {
  renderTripsInto(tripListEl, items);
}

function loadTrips(updateMessage) {
  const origin = originInput.value.trim();
  const destination = destinationInput.value.trim();
  const maxFare = maxFareInput.value.trim();

  if (maxFare !== "" && !isPositiveWholeNumber(maxFare)) {
    setStatusMessage("Max fare must be a positive whole number", "error");
    return;
  }

  if (updateMessage) {
    setStatusMessage("Loading trips...", "info");
  }

  fetchTrips(origin, destination, maxFare)
    .then(function (data) {
      renderTrips(data.items);
      if (updateMessage) {
        setStatusMessage(data.total + " trips found", "info");
      }
    })
    .catch(function () {
      setStatusMessage("Could not reach SeatDesk", "error");
    });
}

function enrichBookingsWithTrips(bookings) {
  const missingIds = [];
  bookings.forEach(function (booking) {
    if (!state.tripCache[booking.trip_id] && missingIds.indexOf(booking.trip_id) === -1) {
      missingIds.push(booking.trip_id);
    }
  });

  if (missingIds.length === 0) {
    return Promise.resolve();
  }

  return Promise.all(
    missingIds.map(function (tripId) {
      return fetchTripById(tripId)
        .then(function (res) {
          if (res.ok && res.data && res.data.id) {
            state.tripCache[tripId] = res.data;
          }
        })
        .catch(function () {
          // Gracefully fall back to Trip #<id> when trip lookup fails
        });
    })
  );
}

function renderBookingCards(containerEl, bookings, mode) {
  clearElement(containerEl);

  if (!bookings || bookings.length === 0) {
    const emptyEl = document.createElement("p");
    emptyEl.className = "empty";
    emptyEl.textContent = mode === "payments" ? "No held bookings awaiting payment" : "No bookings found";
    containerEl.appendChild(emptyEl);
    return;
  }

  bookings.forEach(function (booking) {
    state.bookingsById[booking.id] = booking;
    const trip = state.tripCache[booking.trip_id];

    const card = document.createElement("article");
    card.className = "data-card";

    const top = document.createElement("div");
    top.className = "card-top";

    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = trip
      ? "Booking #" + booking.id + " · " + trip.origin + " to " + trip.destination
      : "Booking #" + booking.id + " · Trip #" + booking.trip_id;

    const badge = document.createElement("span");
    badge.className = "status-badge status-" + booking.status;
    badge.textContent = booking.status;

    top.appendChild(title);
    top.appendChild(badge);
    card.appendChild(top);

    if (trip) {
      const routeLine = document.createElement("p");
      routeLine.className = "card-detail";
      routeLine.textContent = trip.operator + " - " + trip.bus_type;
      card.appendChild(routeLine);

      const depLine = document.createElement("p");
      depLine.className = "card-detail";
      depLine.textContent = "Departure: " + trip.departure_at;
      card.appendChild(depLine);
    }

    const seatsLine = document.createElement("p");
    seatsLine.className = "card-detail";
    seatsLine.textContent = "Seats: " + booking.seats + " | Trip #" + booking.trip_id + (mode === "operator" ? " | Passenger #" + booking.passenger_id : "");
    card.appendChild(seatsLine);

    const amountLine = document.createElement("p");
    amountLine.className = "card-amount";
    amountLine.textContent = "INR " + booking.amount_inr;
    card.appendChild(amountLine);

    const createdLine = document.createElement("p");
    createdLine.className = "card-detail";
    createdLine.textContent = "Created: " + booking.created_at;
    card.appendChild(createdLine);

    if (mode !== "operator") {
      const actions = document.createElement("div");
      actions.className = "card-actions";

      if (booking.status === "held") {
        const payBtn = document.createElement("button");
        payBtn.type = "button";
        payBtn.className = "btn btn-primary pay-booking-btn";
        payBtn.setAttribute("data-booking-id", String(booking.id));
        payBtn.textContent = "Pay Now";
        actions.appendChild(payBtn);
      }

      if (mode === "bookings" && (booking.status === "held" || booking.status === "confirmed")) {
        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn btn-outline-dark cancel-booking-btn";
        cancelBtn.setAttribute("data-booking-id", String(booking.id));
        cancelBtn.textContent = "Cancel Booking";
        actions.appendChild(cancelBtn);
      }

      if (actions.children.length > 0) {
        card.appendChild(actions);
      }
    }

    containerEl.appendChild(card);
  });
}

function loadMyBookings(preserveMessage) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    handleUnauthorized("Please log in first");
    return;
  }

  const statusFilter = bookingsStatusFilterEl ? bookingsStatusFilterEl.value : "";
  if (!preserveMessage) {
    setStatusMessage("Loading your bookings...", "info");
  }

  fetchBookings(token, statusFilter, state.bookingsPage, 50)
    .then(function (res) {
      if (!res.ok) {
        handleAuthFailureStatus(res, "Could not load bookings");
        return;
      }
      const items = (res.data.items || []).slice().sort(function (a, b) {
        return b.id - a.id;
      });
      return enrichBookingsWithTrips(items).then(function () {
        renderBookingCards(bookingsListEl, items, "bookings");
        const total = res.data.total || 0;
        const limit = res.data.limit || 50;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        if (bookingsPaginationEl) {
          setHidden(bookingsPaginationEl, total <= limit);
        }
        if (bookingsPageInfoEl) {
          bookingsPageInfoEl.textContent = "Page " + state.bookingsPage + " of " + totalPages + " (" + total + " total)";
        }
        if (bookingsPrevBtn) {
          bookingsPrevBtn.disabled = state.bookingsPage <= 1;
        }
        if (bookingsNextBtn) {
          bookingsNextBtn.disabled = state.bookingsPage >= totalPages;
        }
        if (!preserveMessage) {
          setStatusMessage("Showing " + items.length + " of " + total + " bookings", "info");
        }
      });
    })
    .catch(function () {
      setStatusMessage("Could not reach SeatDesk", "error");
    });
}

function loadPendingPayments(preserveMessage) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    handleUnauthorized("Please log in first");
    return;
  }

  if (!preserveMessage) {
    setStatusMessage("Loading held bookings awaiting payment...", "info");
  }

  fetchBookings(token, "held", 1, 50)
    .then(function (res) {
      if (!res.ok) {
        handleAuthFailureStatus(res, "Could not load held bookings");
        return;
      }
      const items = (res.data.items || []).slice().sort(function (a, b) {
        return b.id - a.id;
      });
      return enrichBookingsWithTrips(items).then(function () {
        renderBookingCards(paymentsListEl, items, "payments");
        const totalDue = items.reduce(function (sum, b) {
          return sum + b.amount_inr;
        }, 0);
        if (paymentsSummaryEl) {
          if (items.length > 0) {
            paymentsSummaryEl.textContent = items.length + " held booking(s) awaiting payment · Total due: INR " + totalDue;
            setHidden(paymentsSummaryEl, false);
          } else {
            setHidden(paymentsSummaryEl, true);
          }
        }
        if (!preserveMessage) {
          setStatusMessage(items.length + " held booking(s) ready for payment", "info");
        }
      });
    })
    .catch(function () {
      setStatusMessage("Could not reach SeatDesk", "error");
    });
}

function openConfirmModal(title, bodyText, acceptLabel, onConfirm) {
  if (!confirmModalEl) {
    return;
  }
  confirmTitleEl.textContent = title;
  confirmBodyEl.textContent = bodyText;
  confirmAcceptBtn.textContent = acceptLabel;
  confirmCancelBtn.disabled = false;
  confirmAcceptBtn.disabled = false;
  state.pendingConfirmAction = onConfirm;
  setHidden(confirmModalEl, false);
}

function closeConfirmModal() {
  state.pendingConfirmAction = null;
  if (confirmModalEl) {
    setHidden(confirmModalEl, true);
  }
}

function executePayment(bookingId, triggerBtn) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    closeConfirmModal();
    handleUnauthorized("Please log in first");
    return;
  }
  if (state.busyBookingAction) {
    return;
  }

  state.busyBookingAction = true;
  if (triggerBtn) {
    triggerBtn.disabled = true;
  }
  confirmAcceptBtn.disabled = true;
  confirmCancelBtn.disabled = true;
  setStatusMessage("Processing payment for booking #" + bookingId + "...", "info");

  payBooking(bookingId, token)
    .then(function (res) {
      closeConfirmModal();
      if (!res.ok) {
        handleAuthFailureStatus(res, "Payment failed");
        return;
      }
      setStatusMessage(
        "Payment confirmed for booking #" + res.data.id + " (INR " + res.data.amount_inr + ", status: " + res.data.status + ")",
        "success"
      );
      if (state.activeView === "payments") {
        loadPendingPayments(true);
      } else {
        loadMyBookings(true);
      }
    })
    .catch(function () {
      closeConfirmModal();
      setStatusMessage("Could not reach SeatDesk", "error");
    })
    .then(function () {
      state.busyBookingAction = false;
      if (triggerBtn) {
        triggerBtn.disabled = false;
      }
    });
}

function executeCancellation(booking, triggerBtn) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    closeConfirmModal();
    handleUnauthorized("Please log in first");
    return;
  }
  if (state.busyBookingAction) {
    return;
  }

  const prevStatus = booking.status;
  const prevAmount = booking.amount_inr;
  state.busyBookingAction = true;
  if (triggerBtn) {
    triggerBtn.disabled = true;
  }
  confirmAcceptBtn.disabled = true;
  confirmCancelBtn.disabled = true;
  setStatusMessage("Cancelling booking #" + booking.id + "...", "info");

  cancelBooking(booking.id, token)
    .then(function (res) {
      closeConfirmModal();
      if (!res.ok) {
        handleAuthFailureStatus(res, "Cancellation failed");
        return;
      }
      const refund = res.data.refund_inr;
      let msg = "Booking #" + res.data.id + " cancelled.";
      if (prevStatus === "held") {
        msg += " Held booking was not charged; refund: INR 0.";
      } else if (refund > 0 && prevAmount > 0) {
        const pct = Math.round((refund * 100) / prevAmount);
        msg += " Refund issued: INR " + refund + " (" + pct + "% of INR " + prevAmount + ").";
      } else {
        msg += " Refund issued: INR 0 (no refund within 12 hours of departure).";
      }
      setStatusMessage(msg, "success");
      loadMyBookings(true);
    })
    .catch(function () {
      closeConfirmModal();
      setStatusMessage("Could not reach SeatDesk", "error");
    })
    .then(function () {
      state.busyBookingAction = false;
      if (triggerBtn) {
        triggerBtn.disabled = false;
      }
    });
}

function loadOperatorSummary() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    handleUnauthorized("Please log in as an operator");
    return;
  }

  setStatusMessage("Loading operator summary...", "info");

  fetchOperatorSummary(token)
    .then(function (res) {
      if (!res.ok) {
        handleAuthFailureStatus(res, "Could not load operator summary");
        return;
      }
      const summary = res.data;
      clearElement(operatorStatsGridEl);
      clearElement(operatorBreakdownEl);

      const totalBookings = Object.keys(summary.bookings_by_status || {}).reduce(function (acc, k) {
        return acc + summary.bookings_by_status[k];
      }, 0);

      const cards = [
        { label: "Net Revenue", value: "INR " + summary.revenue_inr, accent: true },
        { label: "Total Bookings", value: String(totalBookings), accent: false },
        { label: "Busiest Route", value: summary.busiest_route || "None", accent: false },
        { label: "Busiest Route Seats", value: String(summary.busiest_route_seats), accent: true },
      ];

      cards.forEach(function (item) {
        const statCard = document.createElement("article");
        statCard.className = item.accent ? "stat-card accent-red" : "stat-card";

        const label = document.createElement("p");
        label.className = "stat-label";
        label.textContent = item.label;

        const value = document.createElement("p");
        value.className = "stat-value";
        value.textContent = item.value;

        statCard.appendChild(label);
        statCard.appendChild(value);
        operatorStatsGridEl.appendChild(statCard);
      });

      const statusKeys = Object.keys(summary.bookings_by_status || {});
      if (statusKeys.length === 0) {
        const emptyEl = document.createElement("p");
        emptyEl.className = "empty";
        emptyEl.textContent = "No booking status data available";
        operatorBreakdownEl.appendChild(emptyEl);
      } else {
        statusKeys.forEach(function (statusKey) {
          const box = document.createElement("div");
          box.className = "breakdown-item";

          const kEl = document.createElement("p");
          kEl.className = "breakdown-key";
          kEl.textContent = statusKey;

          const vEl = document.createElement("p");
          vEl.className = "breakdown-count";
          vEl.textContent = String(summary.bookings_by_status[statusKey]);

          box.appendChild(kEl);
          box.appendChild(vEl);
          operatorBreakdownEl.appendChild(box);
        });
      }

      setStatusMessage("Operator summary loaded", "info");
    })
    .catch(function () {
      setStatusMessage("Could not reach SeatDesk", "error");
    });
}

function loadOperatorBookings() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    handleUnauthorized("Please log in as an operator");
    return;
  }

  const statusFilter = opBookingsStatusFilterEl ? opBookingsStatusFilterEl.value : "";
  setStatusMessage("Loading corridor bookings...", "info");

  fetchBookings(token, statusFilter, state.opBookingsPage, 15)
    .then(function (res) {
      if (!res.ok) {
        handleAuthFailureStatus(res, "Could not load corridor bookings");
        return;
      }
      const items = (res.data.items || []).slice().sort(function (a, b) {
        return b.id - a.id;
      });
      return enrichBookingsWithTrips(items).then(function () {
        renderBookingCards(opBookingsListEl, items, "operator");
        const total = res.data.total || 0;
        const limit = res.data.limit || 15;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        if (opBookingsPaginationEl) {
          setHidden(opBookingsPaginationEl, total <= limit);
        }
        if (opBookingsPageInfoEl) {
          opBookingsPageInfoEl.textContent = "Page " + state.opBookingsPage + " of " + totalPages + " (" + total + " total)";
        }
        if (opBookingsPrevBtn) {
          opBookingsPrevBtn.disabled = state.opBookingsPage <= 1;
        }
        if (opBookingsNextBtn) {
          opBookingsNextBtn.disabled = state.opBookingsPage >= totalPages;
        }
        setStatusMessage("Showing " + items.length + " of " + total + " corridor bookings", "info");
      });
    })
    .catch(function () {
      setStatusMessage("Could not reach SeatDesk", "error");
    });
}

function executeReleaseStaleHolds() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    closeConfirmModal();
    handleUnauthorized("Please log in as an operator");
    return;
  }
  if (state.busyOperatorHolds) {
    return;
  }

  state.busyOperatorHolds = true;
  if (releaseHoldsBtn) {
    releaseHoldsBtn.disabled = true;
  }
  confirmAcceptBtn.disabled = true;
  confirmCancelBtn.disabled = true;
  setStatusMessage("Releasing stale held bookings...", "info");

  releaseStaleHolds(token)
    .then(function (res) {
      closeConfirmModal();
      if (!res.ok) {
        handleAuthFailureStatus(res, "Could not release stale holds");
        return;
      }
      const count = res.data.released || 0;
      const ids = res.data.booking_ids || [];
      if (releaseHoldsResultEl) {
        clearElement(releaseHoldsResultEl);
        const h3 = document.createElement("h3");
        h3.textContent = "Last Release Result";
        const p = document.createElement("p");
        p.className = "card-detail";
        p.textContent = count > 0
          ? "Released " + count + " stale hold(s): booking IDs [" + ids.join(", ") + "]"
          : "Released 0 stale holds. No unpaid holds older than 15 minutes were found.";
        releaseHoldsResultEl.appendChild(h3);
        releaseHoldsResultEl.appendChild(p);
        setHidden(releaseHoldsResultEl, false);
      }
      setStatusMessage("Released " + count + " stale hold(s)", "success");
    })
    .catch(function () {
      closeConfirmModal();
      setStatusMessage("Could not reach SeatDesk", "error");
    })
    .then(function () {
      state.busyOperatorHolds = false;
      if (releaseHoldsBtn) {
        releaseHoldsBtn.disabled = false;
      }
    });
}

function renderParsedFilters(parsed) {
  clearElement(aiParsedChipsEl);
  if (!parsed) {
    setHidden(aiParsedBoxEl, true);
    return;
  }
  const fields = [
    { label: "Origin", value: parsed.origin },
    { label: "Destination", value: parsed.destination },
    { label: "Max Fare", value: parsed.max_fare_inr !== null && parsed.max_fare_inr !== undefined ? "INR " + parsed.max_fare_inr : null },
    { label: "Bus Type", value: parsed.bus_type },
  ];
  fields.forEach(function (f) {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = f.label + ": " + (f.value || "Any");
    aiParsedChipsEl.appendChild(chip);
  });
  setHidden(aiParsedBoxEl, false);
}

function renderAdvisories(items) {
  clearElement(advisoriesListEl);
  if (!items || items.length === 0) {
    const emptyEl = document.createElement("p");
    emptyEl.className = "empty";
    emptyEl.textContent = "No matching advisories found";
    advisoriesListEl.appendChild(emptyEl);
    return;
  }

  items.forEach(function (adv) {
    const card = document.createElement("article");
    card.className = "data-card";

    const top = document.createElement("div");
    top.className = "card-top";

    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = adv.title;

    const scoreBadge = document.createElement("span");
    scoreBadge.className = "status-badge";
    scoreBadge.textContent = "Score " + Number(adv.score).toFixed(4);

    top.appendChild(title);
    top.appendChild(scoreBadge);
    card.appendChild(top);

    const idLine = document.createElement("p");
    idLine.className = "card-detail";
    idLine.textContent = "Advisory #" + adv.id;
    card.appendChild(idLine);

    advisoriesListEl.appendChild(card);
  });
}

function handleBookButtonClick(event, reloadFn) {
  if (!event.target.classList.contains("book-btn")) {
    return;
  }

  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    setStatusMessage("Please log in first", "error");
    return;
  }

  if (state.busyBookingAction) {
    return;
  }

  const tripId = Number(event.target.getAttribute("data-trip-id"));
  const btn = event.target;
  state.busyBookingAction = true;
  btn.disabled = true;

  createBooking(tripId, 1, token)
    .then(function (res) {
      if (res.status === 201) {
        setStatusMessage("Seat held: booking #" + res.data.id + ", INR " + res.data.amount_inr, "success");
        reloadFn();
      } else if (res.status === 401) {
        handleUnauthorized(extractErrorMessage(res, "Please sign in again."));
      } else if (typeof res.data.detail === "string") {
        setStatusMessage(res.data.detail, "error");
      } else {
        setStatusMessage(extractErrorMessage(res, "Booking failed"), "error");
      }
    })
    .catch(function () {
      setStatusMessage("Could not reach SeatDesk", "error");
    })
    .then(function () {
      state.busyBookingAction = false;
      btn.disabled = false;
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
        const token = res.data.access_token;
        localStorage.setItem(TOKEN_KEY, token);
        setStatusMessage("Logged in as " + email, "success");
        passwordInput.value = "";
        if (authStatusEl) {
          authStatusEl.textContent = email;
        }
        return fetchCurrentUser(token).then(function (meRes) {
          if (meRes.ok && meRes.data) {
            state.user = meRes.data;
            updateAuthChrome();
            if (state.user.role === "operator") {
              switchView("operator-dashboard");
            }
          }
        });
      } else if (typeof res.data.detail === "string") {
        setStatusMessage(res.data.detail, "error");
      } else {
        setStatusMessage(extractErrorMessage(res, "Login failed"), "error");
      }
    })
    .catch(function () {
      setStatusMessage("Could not reach SeatDesk", "error");
    });
});

// Exactly one delegated click listener on #trip-list
tripListEl.addEventListener("click", function (event) {
  handleBookButtonClick(event, function () {
    loadTrips(false);
  });
});

if (aiTripListEl) {
  aiTripListEl.addEventListener("click", function (event) {
    handleBookButtonClick(event, function () {
      if (aiQueryInput && aiQueryInput.value.trim()) {
        searchTripsAI(aiQueryInput.value.trim()).then(function (res) {
          if (res.ok) {
            renderTripsInto(aiTripListEl, res.data.trips || []);
          }
        });
      }
    });
  });
}

if (navLinksEl) {
  navLinksEl.addEventListener("click", function (event) {
    const viewName = event.target && event.target.getAttribute ? event.target.getAttribute("data-view") : null;
    if (viewName) {
      switchView(viewName);
    }
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", function () {
    localStorage.removeItem(TOKEN_KEY);
    state.user = null;
    state.bookingsById = {};
    state.bookingsPage = 1;
    state.opBookingsPage = 1;
    updateAuthChrome();
    switchView("search", true);
    loadTrips(true);
    setStatusMessage("Logged out", "info");
  });
}

if (bookingsStatusFilterEl) {
  bookingsStatusFilterEl.addEventListener("change", function () {
    state.bookingsPage = 1;
    loadMyBookings();
  });
}

if (refreshBookingsBtn) {
  refreshBookingsBtn.addEventListener("click", function () {
    loadMyBookings();
  });
}

if (bookingsPrevBtn) {
  bookingsPrevBtn.addEventListener("click", function () {
    if (state.bookingsPage > 1) {
      state.bookingsPage -= 1;
      loadMyBookings();
    }
  });
}

if (bookingsNextBtn) {
  bookingsNextBtn.addEventListener("click", function () {
    state.bookingsPage += 1;
    loadMyBookings();
  });
}

if (refreshPaymentsBtn) {
  refreshPaymentsBtn.addEventListener("click", function () {
    loadPendingPayments();
  });
}

if (bookingsListEl) {
  bookingsListEl.addEventListener("click", function (event) {
    const target = event.target;
    if (!target || !target.classList) {
      return;
    }
    const bookingId = Number(target.getAttribute("data-booking-id"));
    const booking = state.bookingsById[bookingId];
    if (!booking) {
      return;
    }
    if (target.classList.contains("pay-booking-btn")) {
      openConfirmModal(
        "Confirm Simulated Payment",
        "Pay INR " + booking.amount_inr + " for booking #" + booking.id + " (" + booking.seats + " seat(s))?",
        "Pay INR " + booking.amount_inr,
        function () {
          executePayment(booking.id, target);
        }
      );
    } else if (target.classList.contains("cancel-booking-btn")) {
      const policyNote = booking.status === "held"
        ? "Held bookings were not charged and receive INR 0 refund."
        : "Refund is calculated by the server based on hours until departure (>=24h: 90%, 12-24h: 50%, <12h: 0%).";
      openConfirmModal(
        "Confirm Cancellation",
        "Cancel booking #" + booking.id + " (INR " + booking.amount_inr + ")? " + policyNote,
        "Cancel Booking",
        function () {
          executeCancellation(booking, target);
        }
      );
    }
  });
}

if (paymentsListEl) {
  paymentsListEl.addEventListener("click", function (event) {
    const target = event.target;
    if (!target || !target.classList || !target.classList.contains("pay-booking-btn")) {
      return;
    }
    const bookingId = Number(target.getAttribute("data-booking-id"));
    const booking = state.bookingsById[bookingId];
    if (!booking) {
      return;
    }
    openConfirmModal(
      "Confirm Simulated Payment",
      "Pay INR " + booking.amount_inr + " for booking #" + booking.id + " (" + booking.seats + " seat(s))?",
      "Pay INR " + booking.amount_inr,
      function () {
        executePayment(booking.id, target);
      }
    );
  });
}

if (aiSearchForm) {
  aiSearchForm.addEventListener("submit", function (event) {
    event.preventDefault();
    const queryText = aiQueryInput.value.trim();
    if (!queryText) {
      setStatusMessage("Please enter a natural-language trip search query.", "error");
      return;
    }
    aiSubmitBtn.disabled = true;
    setStatusMessage("Interpreting trip request with offline mock LLM...", "info");

    searchTripsAI(queryText)
      .then(function (res) {
        if (!res.ok) {
          setHidden(aiParsedBoxEl, true);
          clearElement(aiTripListEl);
          setStatusMessage(extractErrorMessage(res, "AI search could not understand that query."), "error");
          return;
        }
        renderParsedFilters(res.data.parsed);
        renderTripsInto(aiTripListEl, res.data.trips || []);
        const total = res.data.total || 0;
        setStatusMessage(
          total === 0
            ? "No upcoming trips match your AI search."
            : total + " matching trip(s) found (showing up to 5).",
          "info"
        );
      })
      .catch(function () {
        setStatusMessage("Could not reach SeatDesk", "error");
      })
      .then(function () {
        aiSubmitBtn.disabled = false;
      });
  });
}

if (advisorySearchForm) {
  advisorySearchForm.addEventListener("submit", function (event) {
    event.preventDefault();
    const queryText = advisoryQueryInput.value.trim();
    const topK = Number(advisoryTopKEl.value);
    advisorySubmitBtn.disabled = true;
    setStatusMessage("Searching travel advisories...", "info");

    searchAdvisories(queryText, topK)
      .then(function (res) {
        if (!res.ok) {
          clearElement(advisoriesListEl);
          setStatusMessage(extractErrorMessage(res, "Advisory search failed."), "error");
          return;
        }
        const items = res.data || [];
        renderAdvisories(items);
        setStatusMessage(items.length + " advisory match(es) returned.", "info");
      })
      .catch(function () {
        setStatusMessage("Could not reach SeatDesk", "error");
      })
      .then(function () {
        advisorySubmitBtn.disabled = false;
      });
  });
}

if (refreshOperatorBtn) {
  refreshOperatorBtn.addEventListener("click", function () {
    loadOperatorSummary();
  });
}

if (opBookingsStatusFilterEl) {
  opBookingsStatusFilterEl.addEventListener("change", function () {
    state.opBookingsPage = 1;
    loadOperatorBookings();
  });
}

if (refreshOpBookingsBtn) {
  refreshOpBookingsBtn.addEventListener("click", function () {
    loadOperatorBookings();
  });
}

if (opBookingsPrevBtn) {
  opBookingsPrevBtn.addEventListener("click", function () {
    if (state.opBookingsPage > 1) {
      state.opBookingsPage -= 1;
      loadOperatorBookings();
    }
  });
}

if (opBookingsNextBtn) {
  opBookingsNextBtn.addEventListener("click", function () {
    state.opBookingsPage += 1;
    loadOperatorBookings();
  });
}

if (releaseHoldsBtn) {
  releaseHoldsBtn.addEventListener("click", function () {
    openConfirmModal(
      "Release Stale Holds",
      "Cancel all unpaid held bookings created more than 15 minutes before the desk clock?",
      "Release Holds",
      executeReleaseStaleHolds
    );
  });
}

if (confirmCancelBtn) {
  confirmCancelBtn.addEventListener("click", function () {
    if (!state.busyBookingAction && !state.busyOperatorHolds) {
      closeConfirmModal();
    }
  });
}

if (confirmAcceptBtn) {
  confirmAcceptBtn.addEventListener("click", function () {
    if (typeof state.pendingConfirmAction === "function") {
      state.pendingConfirmAction();
    }
  });
}

if (typeof document.addEventListener === "function") {
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && confirmModalEl && confirmModalEl.classList && !confirmModalEl.classList.contains("hidden")) {
      if (!state.busyBookingAction && !state.busyOperatorHolds) {
        closeConfirmModal();
      }
    }
  });
}

function initializeApp() {
  updateAuthChrome();
  const savedToken = localStorage.getItem(TOKEN_KEY);
  if (!savedToken) {
    loadTrips(true);
    return;
  }

  fetchCurrentUser(savedToken)
    .then(function (res) {
      if (!res.ok || !res.data) {
        handleUnauthorized("Stored session expired. Please sign in again.");
        loadTrips(false);
        return;
      }
      state.user = res.data;
      updateAuthChrome();
      if (state.user.role === "operator") {
        switchView("operator-dashboard");
      } else {
        switchView("search");
      }
    })
    .catch(function () {
      loadTrips(true);
    });
}

initializeApp();
