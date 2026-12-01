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

        // Load each dashboard area independently so one failed request does not
        // prevent the remaining sections from rendering.
        await Promise.allSettled([
            loadAdminDetails(),
            loadAdminOverview(),
            loadAdminActivity(),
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
// LOAD RECENT ADMIN ACTIVITY
// =====================================

async function loadAdminActivity() {

    const activityBody = document.getElementById("recentActivityBody");

    if (!activityBody) return;

    activityBody.innerHTML = `
        <tr>
            <td colspan="4" class="empty-table">
                Loading recent activity...
            </td>
        </tr>
    `;

    try {

        const response = await fetch("/api/admin/activity", {
            credentials: "same-origin"
        });

        if (!response.ok) {
            throw new Error("Unable to retrieve recent activity.");
        }

        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || "Unable to load recent activity.");
        }

        const activities = data.activities || [];

        if (activities.length === 0) {
            activityBody.innerHTML = `
                <tr>
                    <td colspan="4" class="empty-table">
                        No recent activity to display yet.
                    </td>
                </tr>
            `;
            return;
        }

        activityBody.innerHTML = activities.map(item => {

            const status = String(item.status || "Unknown");
            const statusKey = status.toLowerCase().replace(/[^a-z0-9-]/g, "");

            return `
                <tr>
                    <td>
                        <strong>${escapeHTML(item.activity || "Platform activity")}</strong>
                        ${item.details ? `<br><small>${escapeHTML(item.details)}</small>` : ""}
                    </td>

                    <td>${escapeHTML(item.person || "Unknown")}</td>

                    <td>${escapeHTML(formatAdminDate(item.activity_date))}</td>

                    <td>
                        <span class="booking-status-badge status-${statusKey}">
                            ${escapeHTML(status)}
                        </span>
                    </td>
                </tr>
            `;

        }).join("");

    } catch (error) {

        console.error("Admin recent activity error:", error);

        activityBody.innerHTML = `
            <tr>
                <td colspan="4" class="empty-table">
                    Unable to load recent activity. Please refresh the page.
                </td>
            </tr>
        `;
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

    const date = new Date(value.replace(" ", "T") + "Z");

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
            <td colspan="7" class="empty-table">Loading registered users...</td>
        </tr>
    `;

    try {
        const response = await fetch(
            `/api/admin/users?search=${encodeURIComponent(search)}`,
            { credentials: "same-origin" }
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
                    <td colspan="7" class="empty-table">No registered users found.</td>
                </tr>
            `;
            return;
        }

        usersTableBody.innerHTML = users.map(user => {

            const role = user.role === "admin"
                ? "Administrator"
                : "User";

            const accountStatus = user.account_status === "suspended"
                ? "Suspended"
                : "Active";

            const statusClass = user.account_status === "suspended"
                ? "suspended"
                : "active";

            return `
                <tr>
                    <td>${escapeHTML(user.name)}</td>

                    <td>${escapeHTML(user.email)}</td>

                    <td>
                        <span class="admin-role-badge">
                            ${role}
                        </span>
                    </td>

                    <td>
                        <span class="account-status-badge ${statusClass}">
                            ${accountStatus}
                        </span>
                    </td>

                    <td>${escapeHTML(formatAdminDate(user.created_at))}</td>

                    <td>${Number(user.total_bookings || 0).toLocaleString()}</td>

                    <td>
                        <div class="admin-user-actions">

                            <button
                                type="button"
                                class="admin-view-user-btn"
                                data-user-id="${Number(user.id)}">
                                View
                            </button>

                            ${
                                user.role !== "admin"
                                    ? `
                                        <button
                                            type="button"
                                            class="admin-status-btn ${user.account_status === "suspended" ? "activate" : "suspend"}"
                                            data-user-id="${Number(user.id)}"
                                            data-status="${user.account_status === "suspended" ? "active" : "suspended"}">
                                            ${user.account_status === "suspended" ? "Activate" : "Suspend"}
                                        </button>
                                    `
                                    : ""
                            }

                        </div>
                    </td>
                </tr>
            `;
        }).join("");

    } catch (error) {
        console.error("Admin users error:", error);

        usersTableBody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-table">
                    Unable to load registered users.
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
// VIEW INDIVIDUAL USER DETAILS
// =====================================

const userDetailsModal = document.getElementById("userDetailsModal");
const userDetailsContent = document.getElementById("userDetailsContent");

const closeUserDetails = document.getElementById("closeUserDetails");
const closeUserDetailsButton = document.getElementById("closeUserDetailsButton");


// OPEN USER DETAILS
async function viewAdminUser(userId) {

    if (!userDetailsModal || !userDetailsContent) return;

    userDetailsModal.classList.add("active");

    userDetailsContent.innerHTML = `
        <p class="empty-table">Loading user information...</p>
    `;

    try {

        const response = await fetch(`/api/admin/users/${userId}`, {
            credentials: "same-origin"
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || "Unable to retrieve user details.");
        }

        const user = data.user;
        const bookings = data.bookings || [];

        const bookingRows = bookings.length > 0
            ? bookings.map(booking => {

                const status = String(booking.payment_status || "unknown")
                    .toLowerCase();

                const safeStatus = [
                    "paid",
                    "pending",
                    "failed",
                    "cancelled"
                ].includes(status) ? status : "unknown";

                return `
                    <tr>
                        <td>${escapeHTML(booking.booking_reference)}</td>
                        <td>${escapeHTML(booking.event_name || "Unavailable")}</td>
                        <td>${Number(booking.quantity || 0)}</td>
                        <td>${formatAdminCurrency(booking.total_amount)}</td>
                        <td>
                            <span class="booking-status-badge status-${safeStatus}">
                                ${escapeHTML(safeStatus)}
                            </span>
                        </td>
                    </tr>
                `;

            }).join("")
            : `
                <tr>
                    <td colspan="5" class="empty-table">
                        This user has no bookings yet.
                    </td>
                </tr>
            `;

        userDetailsContent.innerHTML = `

            <div class="user-details-profile">

                <div class="user-details-avatar">
                    ${escapeHTML(user.name.charAt(0).toUpperCase())}
                </div>

                <div>
                    <h3>${escapeHTML(user.name)}</h3>
                    <p>${escapeHTML(user.email)}</p>
                </div>

            </div>

            <div class="user-details-grid">

                <div class="user-detail-card">
                    <span>Account ID</span>
                    <strong>#${Number(user.id)}</strong>
                </div>

                <div class="user-detail-card">
                    <span>Account Role</span>
                    <strong>${escapeHTML(user.role)}</strong>
                </div>

                <div class="user-detail-card">
                    <span>Date Registered</span>
                    <strong>${escapeHTML(formatAdminDate(user.created_at))}</strong>
                </div>

                <div class="user-detail-card">
                    <span>Total Bookings</span>
                    <strong>${Number(data.totalBookings || 0)}</strong>
                </div>

            </div>

            <div class="user-booking-history">

                <h3>Booking History</h3>

                <div class="admin-table-wrapper">

                    <table class="admin-table">

                        <thead>
                            <tr>
                                <th>Reference</th>
                                <th>Event</th>
                                <th>Tickets</th>
                                <th>Amount</th>
                                <th>Status</th>
                            </tr>
                        </thead>

                        <tbody>
                            ${bookingRows}
                        </tbody>

                    </table>

                </div>

            </div>

        `;

    } catch (error) {

        console.error("User details error:", error);

        userDetailsContent.innerHTML = `
            <p class="empty-table">
                ${escapeHTML(error.message)}
            </p>
        `;
    }
}


// HANDLE VIEW BUTTON CLICKS
const usersTable = document.getElementById("usersTableBody");

if (usersTable) {
    usersTable.addEventListener("click", async (event) => {

        // VIEW USER
        const viewButton = event.target.closest(".admin-view-user-btn");

        if (viewButton) {
            const userId = Number(viewButton.dataset.userId);

            if (userId > 0) {
                viewAdminUser(userId);
            }

            return;
        }

        // SUSPEND OR ACTIVATE USER
        const statusButton = event.target.closest(".admin-status-btn");

        if (!statusButton) return;

        const userId = Number(statusButton.dataset.userId);
        const newStatus = statusButton.dataset.status;

        const action = newStatus === "suspended"
            ? "suspend"
            : "activate";

        if (!confirm(`Are you sure you want to ${action} this account?`)) {
            return;
        }

        statusButton.disabled = true;

        try {
            const response = await fetch(
                `/api/admin/users/${userId}/status`,
                {
                    method: "PATCH",
                    credentials: "same-origin",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        account_status: newStatus
                    })
                }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Unable to update account.");
            }

            alert(data.message);

            const searchInput = document.getElementById("userSearch");

            await loadAdminUsers(searchInput ? searchInput.value : "");

        } catch (error) {
            alert(error.message);
            statusButton.disabled = false;
        }

    });
}

// CLOSE USER DETAILS MODAL
function closeUserDetailsModal() {

    if (userDetailsModal) {
        userDetailsModal.classList.remove("active");
    }

}

if (closeUserDetails) {
    closeUserDetails.addEventListener("click", closeUserDetailsModal);
}

if (closeUserDetailsButton) {
    closeUserDetailsButton.addEventListener("click", closeUserDetailsModal);
}

if (userDetailsModal) {

    userDetailsModal.addEventListener("click", event => {

        if (event.target === userDetailsModal) {
            closeUserDetailsModal();
        }

    });

}

document.addEventListener("keydown", event => {

    if (event.key === "Escape") {
        closeUserDetailsModal();
    }

});

// Keep the latest event records available for the View action.
const adminEventsCache = new Map();


// =====================================
// LOAD ALL PUBLISHED EVENTS
// =====================================

async function loadAdminEvents(search = "") {

    const eventsTableBody = document.getElementById("eventsTableBody");

    if (!eventsTableBody) return;

    eventsTableBody.innerHTML = `
        <tr>
            <td colspan="6" class="empty-table">
                Loading published events...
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
            throw new Error("Unable to retrieve published events.");
        }

        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || "Unable to load events.");
        }

        const events = data.events;

        adminEventsCache.clear();
        (events || []).forEach(event => {
            adminEventsCache.set(Number(event.id), event);
        });

        if (!events || events.length === 0) {
            eventsTableBody.innerHTML = `
                <tr>
                    <td colspan="6" class="empty-table">
                        No published events found.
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

            return `
                <tr>
                    <td>
                        <strong>${escapeHTML(event.name)}</strong>
                        <br>
                        <small>${escapeHTML(event.category)}</small>
                    </td>

                    <td>${escapeHTML(event.organizer_name || "Unknown")}</td>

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

                    <td class="event-action-buttons">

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
                <td colspan="6" class="empty-table">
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
// ADMIN EVENT MANAGEMENT ACTIONS
// =====================================

const adminEventsTableBody = document.getElementById("eventsTableBody");

if (adminEventsTableBody) {
    adminEventsTableBody.addEventListener("click", async event => {
        const viewButton = event.target.closest(".admin-view-event-btn");
        const deleteButton = event.target.closest(".admin-delete-event-btn");

        if (viewButton) {
            const selectedEvent = adminEventsCache.get(Number(viewButton.dataset.eventId));

            if (!selectedEvent) {
                alert("Event information could not be found. Please refresh the list.");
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
                `Created: ${formatAdminDate(selectedEvent.created_at)}`
            ];

            alert(details.join("\n\n"));
            return;
        }

        if (deleteButton) {
            const eventId = Number(deleteButton.dataset.eventId);
            const eventName = deleteButton.dataset.eventName || "this event";

            if (!confirm(`Are you sure you want to delete "${eventName}"?\n\nThis action cannot be undone.`)) {
                return;
            }

            deleteButton.disabled = true;
            deleteButton.textContent = "Deleting...";

            try {
                const response = await fetch(`/api/admin/events/${eventId}`, {
                    method: "DELETE",
                    credentials: "same-origin"
                });
                const data = await response.json();

                if (!response.ok || !data.success) {
                    throw new Error(data.message || "Unable to delete this event.");
                }

                alert(data.message || "Event deleted successfully.");
                await loadAdminEvents(eventSearch ? eventSearch.value.trim() : "");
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

        // SUMMARY CARDS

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

        // MONTHLY REVENUE CHART

        renderAnalyticsChart(
            "analyticsMonthlyRevenueChart",
            analytics.monthlyRevenue,
            "revenue",
            "revenue"
        );

        // MONTHLY TICKET SALES CHART

        renderAnalyticsChart(
            "analyticsTicketSalesChart",
            analytics.monthlyRevenue,
            "tickets_sold",
            "tickets"
        );

        // TOP PERFORMING EVENTS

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

        if (target === "#overview") {
            loadAdminOverview();
            loadAdminActivity();
        }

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
    document.addEventListener("DOMContentLoaded", verifyAdminAccess, { once: true });
} else {
    verifyAdminAccess();
}