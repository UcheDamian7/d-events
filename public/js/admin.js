// =====================================
// VERIFY ADMINISTRATOR ACCESS
// =====================================

async function verifyAdminAccess() {
    try {
        const response = await fetch("/api/admin/check", {
            credentials: "same-origin"
        });

        if (!response.ok) {
            alert("Access denied. Administrator login required.");
            window.location.replace("index.html");
            return;
        }

        await Promise.allSettled([
            loadAdminDetails(),
            loadAdminOverview(),
            loadAdminUsers(),
            loadAdminEvents(),
            loadAdminBookings(),
            loadAdminPayments(),
            loadAdminAnalytics()
        ]);

    } catch (error) {
        console.error("Admin verification error:", error);
        alert("Unable to verify administrator access.");
        window.location.replace("index.html");
    }
}


// =====================================
// LOAD ADMINISTRATOR DETAILS
// =====================================

async function loadAdminDetails() {
    try {
        const response = await fetch("/api/me", {
            credentials: "same-origin"
        });

        if (!response.ok) {
            window.location.replace("index.html");
            return;
        }

        const data = await response.json();

        if (!data.user) {
            window.location.replace("index.html");
            return;
        }

        const admin = data.user;

        const adminName = document.getElementById("adminName");
        const adminAvatar = document.getElementById("adminAvatar");
        const settingsName = document.getElementById("settingsAdminName");
        const settingsEmail = document.getElementById("settingsAdminEmail");

        if (adminName) adminName.textContent = admin.name;

        if (adminAvatar) {
            adminAvatar.textContent = admin.name.charAt(0).toUpperCase();
        }

        if (settingsName) settingsName.textContent = admin.name;
        if (settingsEmail) settingsEmail.textContent = admin.email;

    } catch (error) {
        console.error("Unable to load administrator details:", error);
    }
}


// =====================================
// LOAD ADMIN DASHBOARD STATISTICS
// =====================================

async function loadAdminOverview() {
    try {
        const response = await fetch("/api/admin/overview", {
            credentials: "same-origin"
        });

        if (!response.ok) {
            throw new Error("Unable to retrieve dashboard statistics.");
        }

        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || "Statistics could not be loaded.");
        }

        const statistics = data.statistics;

        const totalUsers = document.getElementById("totalUsers");
        const totalEvents = document.getElementById("totalEvents");
        const totalBookings = document.getElementById("totalBookings");
        const totalRevenue = document.getElementById("totalRevenue");

        if (totalUsers) {
            totalUsers.textContent =
                Number(statistics.totalUsers).toLocaleString();
        }

        if (totalEvents) {
            totalEvents.textContent =
                Number(statistics.totalEvents).toLocaleString();
        }

        if (totalBookings) {
            totalBookings.textContent =
                Number(statistics.totalBookings).toLocaleString();
        }

        if (totalRevenue) {
            totalRevenue.textContent =
                formatAdminCurrency(statistics.totalRevenue);
        }

    } catch (error) {
        console.error("Admin statistics error:", error);
    }
}


// =====================================
// ESCAPE HTML FOR SAFE DISPLAY
// =====================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        };

        return entities[character];
    });
}


// =====================================
// FORMAT DATE
// =====================================
function formatAdminDate(value) {
    if (!value) return "Not available";

    let date;

    if (value instanceof Date) {
        date = value;
    } else {
        let dateString = String(value).trim();

        // Convert PostgreSQL timestamp to ISO format.
        dateString = dateString.replace(" ", "T");

        // Convert timezone +00 to +00:00.
        dateString = dateString.replace(
            /([+-]\d{2})$/,
            "$1:00"
        );

        // Add UTC timezone if none exists.
        const hasTimezone = /Z$|[+-]\d{2}:\d{2}$/.test(dateString);

        if (!hasTimezone && !/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
            dateString += "Z";
        }

        date = new Date(dateString);
    }

    if (Number.isNaN(date.getTime())) {
        return "Not available";
    }

    return date.toLocaleDateString("en-NG", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

// =====================================
// FORMAT CURRENCY
// =====================================

function formatAdminCurrency(value) {
    return "₦" + Number(value || 0).toLocaleString("en-NG", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}


// =====================================
// LOAD REGISTERED USERS
// =====================================

async function loadAdminUsers(search = "") {

    const usersTableBody = document.getElementById("usersTableBody");

    if (!usersTableBody) return;

    usersTableBody.innerHTML = `
        <tr>
            <td colspan="5" class="empty-table">
                Loading registered users...
            </td>
        </tr>
    `;

    try {

        const response = await fetch(
            `/api/admin/users?search=${encodeURIComponent(search)}`,
            {
                credentials: "same-origin"
            }
        );

        if (!response.ok) {
            throw new Error("Unable to retrieve registered users.");
        }

        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || "Unable to load users.");
        }

        const users = data.users;

        if (!users || users.length === 0) {
            usersTableBody.innerHTML = `
                <tr>
                    <td colspan="5" class="empty-table">
                        No registered users found.
                    </td>
                </tr>
            `;
            return;
        }

        usersTableBody.innerHTML = users.map(user => {

            const role = user.role === "admin"
                ? "Administrator"
                : "User";

            return `
                <tr>
                    <td>${escapeHTML(user.name)}</td>
                    <td>${escapeHTML(user.email)}</td>

                    <td>
                        <span class="admin-role-badge">
                            ${role}
                        </span>
                    </td>

                    <td>${escapeHTML(formatAdminDate(user.created_at))}</td>

                    <td>
                        ${Number(user.total_bookings || 0).toLocaleString()}
                    </td>
                </tr>
            `;

        }).join("");

    } catch (error) {

        console.error("Admin users error:", error);

        usersTableBody.innerHTML = `
            <tr>
                <td colspan="5" class="empty-table">
                    Unable to load users. Please refresh the page.
                </td>
            </tr>
        `;
    }
}


// =====================================
// USER SEARCH
// =====================================

const userSearch = document.getElementById("userSearch");
const userSearchButton = document.getElementById("userSearchButton");

function searchAdminUsers() {
    if (userSearch) {
        loadAdminUsers(userSearch.value.trim());
    }
}

if (userSearchButton) {
    userSearchButton.addEventListener("click", searchAdminUsers);
}

if (userSearch) {

    userSearch.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            searchAdminUsers();
        }
    });

    userSearch.addEventListener("input", () => {
        if (userSearch.value.trim() === "") {
            loadAdminUsers();
        }
    });
}


// =====================================
// EVENT CACHE
// =====================================

const adminEventsCache = new Map();


// =====================================
// LOAD ALL EVENTS
// =====================================

async function loadAdminEvents(search = "") {

    const eventsTableBody = document.getElementById("eventsTableBody");

    if (!eventsTableBody) return;

    eventsTableBody.innerHTML = `
        <tr>
            <td colspan="7" class="empty-table">
                Loading events...
            </td>
        </tr>
    `;

    try {

        const response = await fetch(
            `/api/admin/events?search=${encodeURIComponent(search)}`,
            {
                credentials: "same-origin"
            }
        );

        if (!response.ok) {
            throw new Error("Unable to retrieve events.");
        }

        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || "Unable to load events.");
        }

        const events = data.events || [];

        adminEventsCache.clear();

        events.forEach(event => {
            adminEventsCache.set(Number(event.id), event);
        });

        if (events.length === 0) {
            eventsTableBody.innerHTML = `
                <tr>
                    <td colspan="7" class="empty-table">
                        No events found.
                    </td>
                </tr>
            `;
            return;
        }

        eventsTableBody.innerHTML = events.map(event => {

            const price = Number(event.price || 0);

            const formattedPrice = price === 0
                ? "Free"
                : formatAdminCurrency(price);

            const ticketsSold = Number(event.tickets_sold || 0);
            const remainingTickets = Number(event.quantity || 0);

            const approvalStatus =
                String(event.approval_status || "approved").toLowerCase();

            const safeStatus = [
                "pending",
                "approved",
                "rejected"
            ].includes(approvalStatus)
                ? approvalStatus
                : "pending";

            const statusLabel =
                safeStatus.charAt(0).toUpperCase() +
                safeStatus.slice(1);

            let approvalButtons = "";

            if (safeStatus === "pending") {
                approvalButtons = `
                    <button
                        type="button"
                        class="admin-approve-event-btn"
                        data-event-id="${Number(event.id)}"
                    >
                        Approve
                    </button>

                    <button
                        type="button"
                        class="admin-reject-event-btn"
                        data-event-id="${Number(event.id)}"
                    >
                        Reject
                    </button>
                `;
            }

            return `
                <tr>
                    <td>
                        <strong>${escapeHTML(event.name)}</strong>
                        <br>
                        <small>${escapeHTML(event.category)}</small>
                    </td>

                    <td>
                        ${escapeHTML(event.organizer_name || "Unknown")}
                    </td>

                    <td>
                        ${escapeHTML(event.date)}
                        <br>
                        <small>${escapeHTML(event.time)}</small>
                    </td>

                    <td>${formattedPrice}</td>

                    <td>
                        <strong>${ticketsSold}</strong> sold
                        <br>
                        <small>${remainingTickets} remaining</small>
                    </td>

                    <td>
                        <span class="event-approval-status status-${safeStatus}">
                            ${statusLabel}
                        </span>
                    </td>

                    <td class="event-action-buttons">

                        ${approvalButtons}

                        <button
                            type="button"
                            class="admin-view-event-btn"
                            data-event-id="${Number(event.id)}"
                        >
                            View
                        </button>

                        <button
                            type="button"
                            class="admin-delete-event-btn"
                            data-event-id="${Number(event.id)}"
                            data-event-name="${escapeHTML(event.name)}"
                        >
                            Delete
                        </button>

                    </td>
                </tr>
            `;

        }).join("");

    } catch (error) {

        console.error("Admin events error:", error);

        eventsTableBody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-table">
                    Unable to load events. Please refresh the page.
                </td>
            </tr>
        `;
    }
}


// =====================================
// EVENT SEARCH
// =====================================

const eventSearch = document.getElementById("eventSearch");
const eventSearchButton = document.getElementById("eventSearchButton");

function searchAdminEvents() {
    if (eventSearch) {
        loadAdminEvents(eventSearch.value.trim());
    }
}

if (eventSearchButton) {
    eventSearchButton.addEventListener("click", searchAdminEvents);
}

if (eventSearch) {

    eventSearch.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            searchAdminEvents();
        }
    });

    eventSearch.addEventListener("input", () => {
        if (eventSearch.value.trim() === "") {
            loadAdminEvents();
        }
    });
}


// =====================================
// APPROVE OR REJECT EVENTS
// =====================================

const adminEventsTableBody = document.getElementById("eventsTableBody");

if (adminEventsTableBody) {

    adminEventsTableBody.addEventListener("click", async event => {

        const approveButton = event.target.closest(
            ".admin-approve-event-btn"
        );

        const rejectButton = event.target.closest(
            ".admin-reject-event-btn"
        );

        const viewButton = event.target.closest(
            ".admin-view-event-btn"
        );

        const deleteButton = event.target.closest(
            ".admin-delete-event-btn"
        );


        // APPROVE EVENT

        if (approveButton || rejectButton) {

            const button = approveButton || rejectButton;

            const eventId = Number(button.dataset.eventId);

            const approvalStatus = approveButton
                ? "approved"
                : "rejected";

            const confirmationMessage = approveButton
                ? "Are you sure you want to approve this event?"
                : "Are you sure you want to reject this event?";

            if (!confirm(confirmationMessage)) {
                return;
            }

            const originalText = button.textContent;

            button.disabled = true;
            button.textContent = "Processing...";

            try {

                const response = await fetch(
                    `/api/admin/events/${eventId}/approval`,
                    {
                        method: "PATCH",
                        credentials: "same-origin",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            approval_status: approvalStatus
                        })
                    }
                );

                const data = await response.json();

                if (!response.ok || !data.success) {
                    throw new Error(
                        data.message || "Unable to update event approval."
                    );
                }

                alert(
                    data.message ||
                    `Event ${approvalStatus} successfully.`
                );

                await loadAdminEvents(
                    eventSearch ? eventSearch.value.trim() : ""
                );

                await loadAdminOverview();

                await loadAdminAnalytics();

            } catch (error) {

                console.error("Event approval error:", error);

                alert(
                    error.message ||
                    "Something went wrong while updating this event."
                );

                button.disabled = false;
                button.textContent = originalText;
            }

            return;
        }


        // VIEW EVENT DETAILS

        if (viewButton) {

            const selectedEvent = adminEventsCache.get(
                Number(viewButton.dataset.eventId)
            );

            if (!selectedEvent) {
                alert(
                    "Event information could not be found. Please refresh the list."
                );
                return;
            }

            const price = Number(selectedEvent.price || 0);

            const details = [
                `Event: ${selectedEvent.name || "Not specified"}`,
                `Category: ${selectedEvent.category || "Not specified"}`,
                `Organizer: ${selectedEvent.organizer_name || "Unknown"}`,
                `Date: ${selectedEvent.date || "Not specified"}`,
                `Time: ${selectedEvent.time || "Not specified"}`,
                `Location: ${selectedEvent.location || "Not specified"}`,
                `Ticket Price: ${price === 0 ? "Free" : formatAdminCurrency(price)}`,
                `Tickets Sold: ${Number(selectedEvent.tickets_sold || 0).toLocaleString()}`,
                `Remaining Tickets: ${Number(selectedEvent.quantity || 0).toLocaleString()}`,
                `Approval Status: ${selectedEvent.approval_status || "approved"}`,
                `Created: ${formatAdminDate(selectedEvent.created_at)}`
            ];

            alert(details.join("\n\n"));

            return;
        }


        // DELETE EVENT

        if (deleteButton) {

            const eventId = Number(deleteButton.dataset.eventId);

            const eventName =
                deleteButton.dataset.eventName || "this event";

            if (!confirm(
                `Are you sure you want to delete "${eventName}"?\n\nThis action cannot be undone.`
            )) {
                return;
            }

            deleteButton.disabled = true;
            deleteButton.textContent = "Deleting...";

            try {

                const response = await fetch(
                    `/api/admin/events/${eventId}`,
                    {
                        method: "DELETE",
                        credentials: "same-origin"
                    }
                );

                const data = await response.json();

                if (!response.ok || !data.success) {
                    throw new Error(
                        data.message || "Unable to delete this event."
                    );
                }

                alert(data.message || "Event deleted successfully.");

                await loadAdminEvents(
                    eventSearch ? eventSearch.value.trim() : ""
                );

                await loadAdminOverview();

                await loadAdminAnalytics();

            } catch (error) {

                console.error("Admin event deletion error:", error);

                alert(error.message || "Unable to delete this event.");

                deleteButton.disabled = false;
                deleteButton.textContent = "Delete";
            }
        }

    });
}


// =====================================
// LOAD ALL BOOKINGS
// =====================================

async function loadAdminBookings(search = "") {

    const bookingsTableBody = document.getElementById("bookingsTableBody");

    if (!bookingsTableBody) return;

    bookingsTableBody.innerHTML = `
        <tr>
            <td colspan="7" class="empty-table">
                Loading bookings...
            </td>
        </tr>
    `;

    try {

        const response = await fetch(
            `/api/admin/bookings?search=${encodeURIComponent(search)}`,
            {
                credentials: "same-origin"
            }
        );

        if (!response.ok) {
            throw new Error("Unable to retrieve bookings.");
        }

        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || "Unable to load bookings.");
        }

        const bookings = data.bookings;

        if (!bookings || bookings.length === 0) {
            bookingsTableBody.innerHTML = `
                <tr>
                    <td colspan="7" class="empty-table">
                        No bookings found.
                    </td>
                </tr>
            `;
            return;
        }

        bookingsTableBody.innerHTML = bookings.map(booking => {

            const status = String(booking.payment_status || "unknown")
                .toLowerCase();

            const allowedStatuses = [
                "paid",
                "pending",
                "failed",
                "cancelled"
            ];

            const safeStatus = allowedStatuses.includes(status)
                ? status
                : "unknown";

            const formattedStatus =
                safeStatus.charAt(0).toUpperCase() + safeStatus.slice(1);

            return `
                <tr>
                    <td>
                        <strong>${escapeHTML(booking.booking_reference)}</strong>
                    </td>

                    <td>
                        ${escapeHTML(booking.buyer_name || "Unknown")}
                        <br>
                        <small>${escapeHTML(booking.buyer_email || "")}</small>
                    </td>

                    <td>${escapeHTML(booking.event_name || "Unavailable")}</td>

                    <td>${Number(booking.quantity || 0).toLocaleString()}</td>

                    <td>${formatAdminCurrency(booking.total_amount)}</td>

                    <td>
                        <span class="booking-status-badge status-${safeStatus}">
                            ${formattedStatus}
                        </span>
                    </td>

                    <td>${escapeHTML(formatAdminDate(booking.created_at))}</td>
                </tr>
            `;

        }).join("");

    } catch (error) {

        console.error("Admin bookings error:", error);

        bookingsTableBody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-table">
                    Unable to load bookings. Please refresh the page.
                </td>
            </tr>
        `;
    }
}


// =====================================
// BOOKING SEARCH
// =====================================

const bookingSearch = document.getElementById("bookingSearch");
const bookingSearchButton = document.getElementById("bookingSearchButton");

function searchAdminBookings() {
    if (bookingSearch) {
        loadAdminBookings(bookingSearch.value.trim());
    }
}

if (bookingSearchButton) {
    bookingSearchButton.addEventListener("click", searchAdminBookings);
}

if (bookingSearch) {

    bookingSearch.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            searchAdminBookings();
        }
    });

    bookingSearch.addEventListener("input", () => {
        if (bookingSearch.value.trim() === "") {
            loadAdminBookings();
        }
    });
}


// =====================================
// LOAD ALL PAYMENT RECORDS
// =====================================

async function loadAdminPayments(search = "") {

    const paymentsTableBody = document.getElementById("paymentsTableBody");

    if (!paymentsTableBody) return;

    paymentsTableBody.innerHTML = `
        <tr>
            <td colspan="7" class="empty-table">
                Loading payment records...
            </td>
        </tr>
    `;

    try {

        const response = await fetch(
            `/api/admin/payments?search=${encodeURIComponent(search)}`,
            {
                credentials: "same-origin"
            }
        );

        if (!response.ok) {
            throw new Error("Unable to retrieve payment records.");
        }

        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || "Unable to load payments.");
        }

        const payments = (data.payments || []).filter(
            payment => payment.payment_status === "paid"
        );

        if (payments.length === 0) {
            paymentsTableBody.innerHTML = `
                <tr>
                    <td colspan="7" class="empty-table">
                        No completed payments found.
                    </td>
                </tr>
            `;
            return;
        }

        paymentsTableBody.innerHTML = payments.map(payment => {

            return `
                <tr>
                    <td>
                        <strong>${escapeHTML(payment.booking_reference)}</strong>
                    </td>

                    <td>
                        ${escapeHTML(payment.buyer_name || "Unknown")}
                        <br>
                        <small>${escapeHTML(payment.buyer_email || "")}</small>
                    </td>

                    <td>${escapeHTML(payment.event_name || "Unavailable")}</td>

                    <td>${formatAdminCurrency(payment.total_amount)}</td>

                    <td>
                        ${escapeHTML(payment.payment_reference || "Not available")}
                    </td>

                    <td>${escapeHTML(formatAdminDate(payment.paid_at))}</td>

                    <td>
                        <span class="booking-status-badge status-paid">
                            Paid
                        </span>
                    </td>
                </tr>
            `;

        }).join("");

    } catch (error) {

        console.error("Admin payments error:", error);

        paymentsTableBody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-table">
                    Unable to load payment records. Please refresh the page.
                </td>
            </tr>
        `;
    }
}


// =====================================
// PAYMENT SEARCH
// =====================================

const paymentSearch = document.getElementById("paymentSearch");
const paymentSearchButton = document.getElementById("paymentSearchButton");

function searchAdminPayments() {
    if (paymentSearch) {
        loadAdminPayments(paymentSearch.value.trim());
    }
}

if (paymentSearchButton) {
    paymentSearchButton.addEventListener("click", searchAdminPayments);
}

if (paymentSearch) {

    paymentSearch.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            searchAdminPayments();
        }
    });

    paymentSearch.addEventListener("input", () => {
        if (paymentSearch.value.trim() === "") {
            loadAdminPayments();
        }
    });
}


// =====================================
// ANALYTICS: MONTH FORMATTING
// =====================================

function formatAnalyticsMonth(value) {
    if (!value) return "Unknown";

    const parts = value.split("-");

    if (parts.length !== 2) return value;

    const date = new Date(
        Number(parts[0]),
        Number(parts[1]) - 1,
        1
    );

    return date.toLocaleDateString("en-NG", {
        month: "short",
        year: "2-digit"
    });
}


// =====================================
// ANALYTICS: RENDER BAR CHART
// =====================================

function renderAnalyticsChart(containerId, records, valueKey, type) {

    const container = document.getElementById(containerId);

    if (!container) return;

    if (!records || records.length === 0) {
        container.innerHTML = `
            <p class="empty-table">
                No ${type} data available yet.
            </p>
        `;
        return;
    }

    const maximum = Math.max(
        ...records.map(record => Number(record[valueKey] || 0)),
        1
    );

    container.innerHTML = `
        <div class="analytics-bars">

            ${records.map(record => {

                const value = Number(record[valueKey] || 0);

                const percentage = Math.max(
                    value > 0 ? 3 : 0,
                    (value / maximum) * 100
                );

                const displayValue = type === "revenue"
                    ? formatAdminCurrency(value)
                    : value.toLocaleString();

                return `
                    <div class="analytics-bar-item">

                        <div class="analytics-bar-value">
                            ${escapeHTML(displayValue)}
                        </div>

                        <div class="analytics-bar-track">
                            <div
                                class="analytics-bar-fill"
                                style="width: ${percentage}%"
                                title="${escapeHTML(displayValue)}"
                            ></div>
                        </div>

                        <div class="analytics-bar-label">
                            ${escapeHTML(formatAnalyticsMonth(record.month))}
                        </div>

                    </div>
                `;

            }).join("")}

        </div>
    `;
}


// =====================================
// LOAD ANALYTICS DATA
// =====================================

async function loadAdminAnalytics() {

    const revenueElement = document.getElementById(
        "analyticsTotalRevenue"
    );

    const ticketsElement = document.getElementById(
        "analyticsTicketsSold"
    );

    const bookingsElement = document.getElementById(
        "analyticsCompletedBookings"
    );

    const topEventsBody = document.getElementById(
        "analyticsTopEventsBody"
    );

    try {

        const response = await fetch("/api/admin/analytics", {
            credentials: "same-origin"
        });

        if (!response.ok) {
            throw new Error("Unable to retrieve analytics.");
        }

        const data = await response.json();

        if (!data.success || !data.analytics) {
            throw new Error(
                data.message || "Analytics could not be loaded."
            );
        }

        const analytics = data.analytics;

        if (revenueElement) {
            revenueElement.textContent =
                formatAdminCurrency(analytics.totalRevenue);
        }

        if (ticketsElement) {
            ticketsElement.textContent =
                Number(analytics.ticketsSold || 0).toLocaleString();
        }

        if (bookingsElement) {
            bookingsElement.textContent =
                Number(analytics.completedBookings || 0).toLocaleString();
        }

        renderAnalyticsChart(
            "analyticsMonthlyRevenueChart",
            analytics.monthlyRevenue,
            "revenue",
            "revenue"
        );

        renderAnalyticsChart(
            "analyticsTicketSalesChart",
            analytics.monthlyRevenue,
            "tickets_sold",
            "tickets"
        );

        if (topEventsBody) {

            const topEvents = analytics.topEvents || [];

            if (topEvents.length === 0) {

                topEventsBody.innerHTML = `
                    <tr>
                        <td colspan="4" class="empty-table">
                            No event performance data available yet.
                        </td>
                    </tr>
                `;

            } else {

                topEventsBody.innerHTML = topEvents.map(event => {

                    return `
                        <tr>
                            <td>
                                <strong>${escapeHTML(event.name)}</strong>
                            </td>

                            <td>${escapeHTML(event.category || "Uncategorized")}</td>

                            <td>
                                ${Number(event.tickets_sold || 0).toLocaleString()}
                            </td>

                            <td>
                                ${formatAdminCurrency(event.revenue)}
                            </td>
                        </tr>
                    `;

                }).join("");

            }
        }

    } catch (error) {

        console.error("Admin analytics error:", error);

        if (revenueElement) {
            revenueElement.textContent = "Unavailable";
        }

        if (ticketsElement) {
            ticketsElement.textContent = "Unavailable";
        }

        if (bookingsElement) {
            bookingsElement.textContent = "Unavailable";
        }

        if (topEventsBody) {
            topEventsBody.innerHTML = `
                <tr>
                    <td colspan="4" class="empty-table">
                        Unable to load analytics. Please refresh the page.
                    </td>
                </tr>
            `;
        }
    }
}


// =====================================
// SIDEBAR TOGGLE AND CLOSE BEHAVIOUR
// =====================================

const adminMenuToggle = document.getElementById("adminMenuToggle");
const adminSidebar = document.getElementById("adminSidebar");

function closeAdminSidebar() {
    if (adminSidebar) {
        adminSidebar.classList.remove("active");
    }

    if (adminMenuToggle) {
        adminMenuToggle.setAttribute("aria-expanded", "false");
    }
}

function toggleAdminSidebar() {
    if (!adminSidebar) return;

    adminSidebar.classList.toggle("active");

    if (adminMenuToggle) {
        adminMenuToggle.setAttribute(
            "aria-expanded",
            adminSidebar.classList.contains("active") ? "true" : "false"
        );
    }
}

if (adminMenuToggle && adminSidebar) {

    adminMenuToggle.setAttribute("aria-expanded", "false");

    adminMenuToggle.addEventListener("click", event => {
        event.stopPropagation();
        toggleAdminSidebar();
    });

    document.addEventListener("click", event => {

        if (
            adminSidebar.classList.contains("active") &&
            !adminSidebar.contains(event.target) &&
            !adminMenuToggle.contains(event.target)
        ) {
            closeAdminSidebar();
        }

    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            closeAdminSidebar();
        }
    });
}


// =====================================
// ADMIN NAVIGATION
// =====================================

const adminNavLinks = document.querySelectorAll(".admin-nav-link");

adminNavLinks.forEach(link => {

    link.addEventListener("click", () => {

        adminNavLinks.forEach(navLink => {
            navLink.classList.remove("active");
        });

        link.classList.add("active");

        closeAdminSidebar();

        const target = link.getAttribute("href");

        if (target === "#users") {
            loadAdminUsers(
                userSearch ? userSearch.value.trim() : ""
            );
        }

        if (target === "#events") {
            loadAdminEvents(
                eventSearch ? eventSearch.value.trim() : ""
            );
        }

        if (target === "#bookings") {
            loadAdminBookings(
                bookingSearch ? bookingSearch.value.trim() : ""
            );
        }

        if (target === "#payments") {
            loadAdminPayments(
                paymentSearch ? paymentSearch.value.trim() : ""
            );
        }

        if (target === "#analytics") {
            loadAdminAnalytics();
        }
    });
});


// =====================================
// ADMIN LOGOUT
// =====================================

const adminLogoutButton = document.getElementById("adminLogoutButton");

if (adminLogoutButton) {

    adminLogoutButton.addEventListener("click", async () => {

        const confirmLogout = confirm(
            "Are you sure you want to log out of the admin dashboard?"
        );

        if (!confirmLogout) return;

        try {

            const response = await fetch("/api/logout", {
                method: "POST",
                credentials: "same-origin"
            });

            if (response.ok) {
                window.location.replace("index.html");
            } else {
                alert("Unable to log out. Please try again.");
            }

        } catch (error) {

            console.error("Admin logout error:", error);
            alert("Something went wrong while logging out.");

        }
    });
}


// =====================================
// START ADMIN DASHBOARD
// =====================================

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        verifyAdminAccess,
        { once: true }
    );
} else {
    verifyAdminAccess();
}