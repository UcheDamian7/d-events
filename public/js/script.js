const menuToggle = document.getElementById("menuToggle");

const navbar = document.getElementById("navbar");

menuToggle.addEventListener("click", function () {

    navbar.classList.toggle("active");

    if (navbar.classList.contains("active")) {

        menuToggle.textContent = "✕";

    } else {

        menuToggle.textContent = "☰";

    }

});

// Close mobile menu after selecting a link
const navLinks = document.querySelectorAll(".navbar a");

navLinks.forEach(function (link) {

    link.addEventListener("click", function () {

        navbar.classList.remove("active");

        menuToggle.textContent = "☰";

    });

});

// =====================================
// EVENTS
// =====================================

let events = [];


// =====================================
// REUSABLE EVENT CARD FUNCTION
// =====================================

function displayEvents(eventList, containerId) {

    const container = document.getElementById(containerId);

    if (!container) return;

    container.innerHTML = "";

    if (eventList.length === 0) {

        container.innerHTML = `

            <div class="empty-events">

                <h3>No events found</h3>

                <p>Try changing your search or filters.</p>

            </div>

        `;

        return;

    }

    eventList.forEach(function(event) {

        const eventCard = document.createElement("div");

        eventCard.classList.add("event-card");

        eventCard.innerHTML = `

            <div class="event-image">

                <img src="${event.image}" alt="${event.name}">

                <span class="event-category">

                    ${event.category}

                </span>

            </div>

            <div class="event-info">

                <div class="event-date">

                    <span>
                        <img src="/icons/calendar.png" alt="Date" class="event-info-icon" style="width:18px;height:18px;object-fit:contain;vertical-align:middle;margin-right:6px;">
                        ${event.date}
                    </span>

                    ${event.time ? `<span><img src="/icons/clock.png" alt="Time" style="width:18px;height:18px;object-fit:contain;vertical-align:middle;margin-right:6px;"> ${event.time}</span>` : ""}

                </div>

                <h3>${event.name}</h3>

                <p class="event-description">

                    ${event.description}

                </p>

                <div class="event-location">

                    <span>
                        <img src="/icons/location.png" alt="Location" style="width:18px;height:18px;object-fit:contain;vertical-align:middle;margin-right:6px;">
                    </span>

                    ${event.location}

                </div>

                <div class="event-bottom">

                    <div class="event-price">

                        <small>Starting from</small>

                        <strong>

                            ₦${Number(event.price).toLocaleString("en-NG")}

                        </strong>

                    </div>

                    <a href="event-details.html?id=${event.id}"

                       class="event-btn">

                        View Event

                    </a>

                </div>

            </div>

        `;

        container.appendChild(eventCard);

    });

}


// =====================================
// DISCOVER EVENTS PAGE
// =====================================

const allEventsContainer = document.getElementById("allEvents");

let filterEvents = null;

if (allEventsContainer) {

    const eventSearch = document.getElementById("eventSearch");

    const locationSearch = document.getElementById("locationSearch");

    const categoryFilter = document.getElementById("categoryFilter");

    const priceSort = document.getElementById("priceSort");

    const eventCount = document.getElementById("eventCount");

    function filterEventsList() {

        let filteredEvents = [...events];

        const searchValue = eventSearch.value.toLowerCase().trim();

        filteredEvents = filteredEvents.filter(function(event) {

            return event.name.toLowerCase().includes(searchValue);

        });

        const locationValue = locationSearch.value.toLowerCase().trim();

        filteredEvents = filteredEvents.filter(function(event) {

            return event.location.toLowerCase().includes(locationValue);

        });

        const selectedCategory = categoryFilter.value;

        if (selectedCategory !== "all") {

            filteredEvents = filteredEvents.filter(function(event) {

                return event.category === selectedCategory;

            });

        }

        if (priceSort.value === "low") {

            filteredEvents.sort(function(a, b) {

                return Number(a.price) - Number(b.price);

            });

        } else if (priceSort.value === "high") {

            filteredEvents.sort(function(a, b) {

                return Number(b.price) - Number(a.price);

            });

        }

        eventCount.textContent =

            `${filteredEvents.length} Events Found`;

        displayEvents(filteredEvents, "allEvents");

    }

    eventSearch.addEventListener("input", filterEventsList);

    locationSearch.addEventListener("input", filterEventsList);

    categoryFilter.addEventListener("change", filterEventsList);

    priceSort.addEventListener("change", filterEventsList);

    filterEvents = filterEventsList;

}


// =====================================
// INDIVIDUAL EVENT DETAILS PAGE
// =====================================

async function loadEventDetails() {

    const eventDetails = document.getElementById("eventDetails");

    if (!eventDetails) return;

    const urlParams = new URLSearchParams(window.location.search);

    const eventId = Number(urlParams.get("id"));

    eventDetails.innerHTML = `

        <p>Loading event details...</p>

    `;

    try {

        const response = await fetch("/api/events");

        if (!response.ok) {

            throw new Error("Unable to load events.");

        }

        const data = await response.json();

        const selectedEvent = (data.events || []).find(function(event) {

            return Number(event.id) === eventId;

        });

        if (!selectedEvent) {

            eventDetails.innerHTML = `

                <div class="empty-events">

                    <h2>Event Not Found</h2>

                    <p>

                        Sorry, we couldn't find the event you're looking for.

                    </p>

                    <a href="events.html" class="event-btn">

                        Explore Events

                    </a>

                </div>

            `;

            return;

        }

        eventDetails.innerHTML = `

    <div class="event-details-wrapper">

        <div class="event-details-layout">

            <!-- LEFT SIDE: EVENT INFORMATION -->

            <div class="event-main-content">

                <div class="event-details-banner">
                    <img src="${selectedEvent.image}"
                         alt="${selectedEvent.name}">
                </div>

                <span class="event-category">
                    ${selectedEvent.category}
                </span>

                <h1>${selectedEvent.name}</h1>

                <p class="event-details-description">
                    ${selectedEvent.description}
                </p>

                <!-- EVENT INFORMATION -->

                <div class="event-information">

                    <div class="event-info-item">

                        <span>
                            <img src="/icons/calendar.png"
                                 alt="Date">
                        </span>

                        <div>
                            <small>Event Date</small>
                            <strong>${selectedEvent.date}</strong>
                        </div>

                    </div>

                    <div class="event-info-item">

                        <span>
                            <img src="/icons/location.png"
                                 alt="Location">
                        </span>

                        <div>
                            <small>Event Location</small>
                            <strong>${selectedEvent.location}</strong>
                        </div>

                    </div>

                    <div class="event-info-item organizer-contact-item">

                        <img
                            src="/icons/telephone.png"
                            alt="Organiser"
                            class="event-info-icon"
                            style="width:18px;height:18px;object-fit:contain;display:inline-block;vertical-align:middle;flex-shrink:0;"
                        >

                        <div>

                            <small>Organiser Phone Number</small>

                            <strong>
                                <a href="tel:${encodeURIComponent(selectedEvent.organizer_phone || '')}">
                                    ${selectedEvent.organizer_phone || 'Not provided'}
                                </a>
                            </strong>

                        </div>

                    </div>

                    <div class="event-info-item organizer-contact-item">

                        <img
                            src="/icons/email.png"
                            alt="Email"
                            class="event-info-icon"
                            style="width:18px;height:18px;object-fit:contain;display:inline-block;vertical-align:middle;flex-shrink:0;"
                        >

                        <div>

                            <small>Organiser Email Address</small>

                            <strong>
                                <a href="mailto:${encodeURIComponent(selectedEvent.organizer_email || '')}">
                                    ${selectedEvent.organizer_email || 'Not provided'}
                                </a>
                            </strong>

                        </div>

                    </div>

                    <div class="event-info-item">

                        <span>
                            <img src="/icons/clock.png"
                                 alt="Time">
                        </span>

                        <div>
                            <small>Event Time</small>

                            <strong>
                                ${selectedEvent.time || "To be announced"}
                            </strong>
                        </div>

                    </div>

                </div>

                <!-- ABOUT EVENT -->

                <div class="about-event">

                    <h2>About This Event</h2>

                    <p>
                        ${selectedEvent.description}
                    </p>

                    <p>
                        Join us for an exciting experience.
                        Connect with people, enjoy amazing
                        activities and create unforgettable
                        memories.
                    </p>

                </div>

            </div>


            <!-- RIGHT SIDE: TICKET BOOKING -->

            <aside class="ticket-card">

                <h2>Get Your Ticket</h2>

                <p class="ticket-card-label">
                    Ticket Price
                </p>

                <h3>
                    ₦${Number(selectedEvent.price).toLocaleString("en-NG")}
                </h3>

                <p class="ticket-card-note">
                    General Admission
                </p>

                <!-- TICKET AVAILABILITY -->

                <div class="ticket-availability">

                    <div class="ticket-availability-icon">

                        <img src="/icons/ticket.png"
                             alt="Available tickets">

                    </div>

                    <div class="ticket-availability-text">

                        <strong>
                            ${Number(selectedEvent.quantity).toLocaleString("en-NG")}
                        </strong>

                        <span>Tickets Available</span>

                    </div>

                </div>

                <hr>

                <div class="ticket-card-details">

                    <p>
                        <span>Event</span>
                        <strong>${selectedEvent.name}</strong>
                    </p>

                    <p>
                        <span>Date</span>
                        <strong>${selectedEvent.date}</strong>
                    </p>

                    <p>
                        <span>Location</span>
                        <strong>${selectedEvent.location}</strong>
                    </p>

                </div>

                <!-- TICKET QUANTITY -->

                <div class="ticket-quantity-wrapper">

                    <label for="ticketQuantity">
                        Number of Tickets
                    </label>

                    <input
                        type="number"
                        id="ticketQuantity"
                        min="1"
                        max="${Number(selectedEvent.quantity)}"
                        value="1"
                        ${Number(selectedEvent.quantity) <= 0 ? "disabled" : ""}
                    >

                </div>

                <!-- TOTAL -->

                <div class="booking-total">

                    <span>Total Amount</span>

                    <strong id="bookingTotal">
                        ₦${Number(selectedEvent.price).toLocaleString("en-NG")}
                    </strong>

                </div>

                <!-- BOOKING BUTTON -->

                <button
                    class="event-btn ticket-booking-btn"
                    type="button"
                    id="bookTicketsBtn"
                    ${Number(selectedEvent.quantity) <= 0 ? "disabled" : ""}
                >

                    Continue to Booking

                </button>

                <p id="bookingMessage" class="ticket-card-note"></p>

            </aside>

        </div>

    </div>

`;


        // =====================================
        // TICKET QUANTITY AND BOOKING
        // =====================================

        const ticketQuantity = document.getElementById("ticketQuantity");

        const bookingTotal = document.getElementById("bookingTotal");

        const bookTicketsBtn = document.getElementById("bookTicketsBtn");

        const bookingMessage = document.getElementById("bookingMessage");

        const ticketPrice = Number(selectedEvent.price);

        const availableTickets = Number(selectedEvent.quantity);

        // Keep track of a booking if payment initialization fails.
        // This allows payment to be retried without creating another booking.

        let existingBookingReference = null;


        // =====================================
        // UPDATE TOTAL WHEN QUANTITY CHANGES
        // =====================================

        if (ticketQuantity) {

            ticketQuantity.addEventListener("input", function() {

                let quantity = Number(ticketQuantity.value);

                if (!Number.isInteger(quantity) || quantity < 1) {

                    bookingTotal.textContent = "₦0";

                    return;

                }

                if (quantity > availableTickets) {

                    ticketQuantity.value = availableTickets;

                    quantity = availableTickets;

                }

                const total = quantity * ticketPrice;

                bookingTotal.textContent =

                    "₦" + total.toLocaleString("en-NG");

            });

        }


        // =====================================
        // INITIALIZE PAYSTACK PAYMENT
        // =====================================

        async function initializePayment(bookingReference) {

            const paymentResponse = await fetch("/api/paystack/initialize", {

                method: "POST",

                headers: {

                    "Content-Type": "application/json"

                },

                credentials: "same-origin",

                body: JSON.stringify({

                    bookingReference: bookingReference

                })

            });

            const paymentData = await paymentResponse.json();

            if (!paymentResponse.ok) {

                throw new Error(

                    paymentData.message || "Unable to initialize payment."

                );

            }

            if (!paymentData.authorization_url) {

                throw new Error("Paystack did not return a checkout link.");

            }

            // Redirect to Paystack checkout.

            window.location.href = paymentData.authorization_url;

        }


        // =====================================
        // HANDLE BOOKING BUTTON
        // =====================================

        if (bookTicketsBtn) {

            bookTicketsBtn.addEventListener("click", async function() {

                const quantity = Number(ticketQuantity.value);

                if (!Number.isInteger(quantity) || quantity < 1) {

                    bookingMessage.textContent =

                        "Please select a valid ticket quantity.";

                    return;

                }

                if (quantity > availableTickets) {

                    bookingMessage.textContent =

                        "Not enough tickets are available.";

                    return;

                }

                bookTicketsBtn.disabled = true;

                bookTicketsBtn.textContent = "Processing...";

                bookingMessage.textContent = "";

                try {

                    // =====================================
                    // CREATE BOOKING
                    // =====================================

                    if (!existingBookingReference) {

                        const bookingResponse = await fetch("/api/bookings", {

                            method: "POST",

                            headers: {

                                "Content-Type": "application/json"

                            },

                            credentials: "same-origin",

                            body: JSON.stringify({

                                eventId: selectedEvent.id,

                                quantity: quantity

                            })

                        });

                        const bookingData = await bookingResponse.json();

                        if (!bookingResponse.ok) {

                            throw new Error(

                                bookingData.message || "Unable to create booking."

                            );

                        }

                        existingBookingReference =

                            bookingData.booking.bookingReference;

                    }


                    // =====================================
                    // FREE EVENT HANDLING
                    // =====================================

                    if (ticketPrice === 0) {

                        bookingMessage.textContent =

                            "Your booking has been confirmed successfully!";

                        bookTicketsBtn.textContent = "Booking Confirmed";

                        return;

                    }


                    // =====================================
                    // INITIALIZE PAYSTACK
                    // =====================================

                    bookTicketsBtn.textContent = "Redirecting to Paystack...";

                    await initializePayment(existingBookingReference);
                 } catch (error) {

                    console.error("Booking error:", error);

                    bookingMessage.textContent = error.message;

                    bookTicketsBtn.disabled = false;

                    bookTicketsBtn.textContent = existingBookingReference

                        ? "Retry Payment"

                        : "Continue to Booking";

                }

            });

        }

    } catch (error) {

        console.error("Event details error:", error);

        eventDetails.innerHTML = `

            <div class="empty-events">

                <h2>Unable to Load Event</h2>

                <p>Please refresh the page and try again.</p>

            </div>

        `;

    }

}


// =====================================
// LOAD EVENTS FROM DATABASE
// =====================================

async function loadPublicEvents() {

    try {

        const response = await fetch("/api/events");

        if (!response.ok) {

            throw new Error("Unable to retrieve events.");

        }

        const data = await response.json();

        events = data.events || [];

        // Homepage featured events
        displayEvents(events, "featuredEvents");

        // Discover Events page
        if (filterEvents) {

            filterEvents();

        }

    } catch (error) {

        console.error("Loading events error:", error);

        displayEvents([], "featuredEvents");

        displayEvents([], "allEvents");

    }

}


// =====================================
// START EVENT LOADING
// =====================================

loadPublicEvents();

loadEventDetails();


// =====================================
// CREATE EVENT FUNCTIONALITY
// =====================================

const createEventForm = document.getElementById("createEventForm");

if (createEventForm) {

    createEventForm.addEventListener("submit", async function (e) {

        e.preventDefault();

        const name = document.getElementById("eventName").value.trim();

        const category = document.getElementById("eventCategory").value;

        const description = document.getElementById("eventDescription").value.trim();

        const dateInput = document.getElementById("eventDate").value;

        const time = document.getElementById("eventTime").value;

        const location = document.getElementById("eventLocation").value.trim();
        const organizerPhone = document.getElementById("organizerPhone").value.trim();

        const organizerEmail = document.getElementById("organizerEmail").value.trim();

        const price = Number(document.getElementById("ticketPrice").value);

        const quantity = Number(document.getElementById("ticketQuantity").value);

        const imageFile = document.getElementById("eventImage").files[0];

        if (!imageFile) {

            alert("Please upload an event image.");

            return;

        }

        if (!imageFile.type.startsWith("image/")) {

            alert("Please select a valid image.");

            return;

        }

        if (imageFile.size > 1024 * 1024) {

            alert("Please select an image smaller than 1MB.");

            return;

        }

        const [year, month, day] = dateInput.split("-").map(Number);

        const formattedDate = new Date(year, month - 1, day)

            .toLocaleDateString("en-US", {

                month: "short",

                day: "2-digit",

                year: "numeric"

            })

            .toUpperCase();

        const reader = new FileReader();

        reader.onload = async function () {

            const newEvent = {

                name,
                category,
                description,
                date: formattedDate,
                time,
                location,

                organizerPhone,
                organizerEmail,

                price,
                quantity,
                image: reader.result

            };

            try {

                const response = await fetch("/api/events", {

                    method: "POST",

                    headers: {

                        "Content-Type": "application/json"

                    },

                    credentials: "same-origin",

                    body: JSON.stringify(newEvent)

                });

                const data = await response.json();

                if (!response.ok) {

                    if (response.status === 401) {

                        alert("Please log in before publishing an event.");

                        const authModal = document.getElementById("authModal");

                        if (authModal) {

                            authModal.classList.add("active");

                        }

                        return;

                    }

                    alert(data.message || "Unable to publish your event.");

                    return;

                }

                alert("Event submitted successfully! Your event is now awaiting admin approval. It will become visible to the public once approved.");

                createEventForm.reset();

                window.location.href = "events.html";

            } catch (error) {

                console.error("Event publishing error:", error);

                alert("Unable to connect to the server. Please try again.");

            }

        };

        reader.onerror = function () {

            alert("There was a problem reading your event image.");

        };

        reader.readAsDataURL(imageFile);

    });

}
// ==================================
// ORGANIZER DASHBOARD
// ==================================

const organizerEventsContainer = document.getElementById("organizerEvents");

if (organizerEventsContainer) {

    let organizerDashboardEvents = [];

    // FORMAT DATE FOR EDITING
    function dateForInput(dateString) {

        const date = new Date(dateString);

        if (isNaN(date.getTime())) {
            return "";
        }

        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");

        return `${year}-${month}-${day}`;
    }

    // FORMAT DATE FOR DATABASE
    function formatEditedDate(dateString) {

        const [year, month, day] = dateString.split("-").map(Number);

        return new Date(year, month - 1, day)
            .toLocaleDateString("en-US", {
                month: "short",
                day: "2-digit",
                year: "numeric"
            })
            .toUpperCase();
    }

    // LOAD ORGANIZER EVENTS
    async function loadOrganizerEvents() {

        const totalEventsDisplay = document.getElementById("totalEvents");
        const totalTicketsDisplay = document.getElementById("totalTickets");
        const totalRevenueDisplay = document.getElementById("totalRevenue");

        organizerEventsContainer.innerHTML = `
            <p>Loading your events...</p>
        `;

        try {

            const response = await fetch("/api/my-events", {
                credentials: "same-origin"
            });

            const data = await response.json();

            if (response.status === 401) {

                organizerEventsContainer.innerHTML = `
                    <div class="dashboard-empty">
                        <h3>Please log in to view your events.</h3>
                        <p>Your organizer dashboard is available after logging in.</p>
                    </div>
                `;

                if (totalEventsDisplay) totalEventsDisplay.textContent = "0";
                if (totalTicketsDisplay) totalTicketsDisplay.textContent = "0";
                if (totalRevenueDisplay) totalRevenueDisplay.textContent = "₦0";

                organizerDashboardEvents = [];

                return;
            }

            if (!response.ok) {
                throw new Error(data.message || "Unable to load your events.");
            }

            organizerDashboardEvents = data.events || [];

            // CALCULATE DASHBOARD STATISTICS
            const totalEvents = organizerDashboardEvents.length;

            const totalTickets = organizerDashboardEvents.reduce(function(total, event) {
                return total + Number(event.quantity || 0);
            }, 0);

            const potentialValue = organizerDashboardEvents.reduce(function(total, event) {
                return total + (
                    Number(event.price || 0) *
                    Number(event.quantity || 0)
                );
            }, 0);

            if (totalEventsDisplay) {
                totalEventsDisplay.textContent = totalEvents;
            }

            if (totalTicketsDisplay) {
                totalTicketsDisplay.textContent =
                    totalTickets.toLocaleString("en-NG");
            }

            if (totalRevenueDisplay) {
                totalRevenueDisplay.textContent =
                    "₦" + potentialValue.toLocaleString("en-NG");
            }

            // DISPLAY EVENTS
            if (organizerDashboardEvents.length === 0) {

                organizerEventsContainer.innerHTML = `
                    <div class="dashboard-empty">
                        <h3>You haven't published any events yet.</h3>
                        <p>Create your first event to see it here.</p>
                        <a href="create-event.html" class="event-btn">
                            Create an Event
                        </a>
                    </div>
                `;

            } else {

                organizerEventsContainer.innerHTML =
                    organizerDashboardEvents.map(function(event) {

                        return `
                            <div class="organizer-event-card">

                                <img src="${event.image}" alt="${event.name}">

                                <div class="organizer-event-info">

                                    <span>${event.category}</span>

                                    <h3>${event.name}</h3>

                                    <p>
                                        <img src="/icons/calendar.png" alt="Date" style="width:18px;height:18px;object-fit:contain;vertical-align:middle;">
                                        ${event.date}
                                    </p>

                                    <p>
                                        <img src="/icons/clock.png" alt="Time" style="width:18px;height:18px;object-fit:contain;vertical-align:middle;">
                                        ${event.time || "Time not specified"}
                                    </p>

                                    <p>
                                        <img src="/icons/location.png" alt="Location" style="width:18px;height:18px;object-fit:contain;vertical-align:middle;">
                                        ${event.location}
                                    </p>

                                    <p>
                                        <img src="/icons/ticket.png" alt="Tickets" style="width:18px;height:18px;object-fit:contain;vertical-align:middle;">
                                        ${event.quantity} tickets available
                                    </p>

                                    <p class="organizer-event-price">
                                        ₦${Number(event.price).toLocaleString("en-NG")}
                                    </p>

                                    <a href="event-details.html?id=${event.id}"
                                       class="organizer-event-link">
                                        View Event
                                    </a>

                                    <div class="organizer-event-actions">

                                        <button
                                            type="button"
                                            class="edit-event-btn"
                                            data-edit-event="${event.id}">
                                            Edit Event
                                        </button>

                                        <button
                                            type="button"
                                            class="delete-event-btn"
                                            data-delete-event="${event.id}">
                                            Delete Event
                                        </button>

                                    </div>

                                </div>

                            </div>
                        `;

                    }).join("");

            }

        } catch (error) {

            console.error("Organizer dashboard error:", error);

            organizerEventsContainer.innerHTML = `
                <div class="dashboard-empty">
                    <h3>Unable to load your events.</h3>
                    <p>Please refresh the page and try again.</p>
                </div>
            `;

        }

    }

    // EDIT EVENT MODAL
    const editEventModal = document.getElementById("editEventModal");
    const editEventForm = document.getElementById("editEventForm");
    const closeEditEventModal = document.getElementById("closeEditEventModal");
    const cancelEditEvent = document.getElementById("cancelEditEvent");
    const saveEditEvent = document.getElementById("saveEditEvent");

    function closeEditModal() {

        if (editEventModal) {
            editEventModal.classList.remove("active");
        }

    }

    function openEditModal(event) {

        if (!editEventModal || !editEventForm) {

            alert("The Edit Event modal could not be found. Please check dashboard.html.");

            return;
        }

        document.getElementById("editEventId").value = event.id;
        document.getElementById("editEventName").value = event.name;
        document.getElementById("editEventCategory").value = event.category;
        document.getElementById("editEventDescription").value = event.description;
        document.getElementById("editEventDate").value = dateForInput(event.date);
        document.getElementById("editEventTime").value = event.time || "";
        document.getElementById("editEventLocation").value = event.location;
        document.getElementById("editEventPrice").value = event.price;
        document.getElementById("editEventQuantity").value = event.quantity;
        document.getElementById("editEventImage").value = "";

        editEventModal.classList.add("active");

    }

    // OPEN EDIT MODAL
    organizerEventsContainer.addEventListener("click", function(event) {

        const editButton = event.target.closest("[data-edit-event]");

        if (editButton) {

            const eventId = Number(editButton.dataset.editEvent);

            const selectedEvent = organizerDashboardEvents.find(function(item) {
                return Number(item.id) === eventId;
            });

            if (selectedEvent) {
                openEditModal(selectedEvent);
            }

            return;
        }

        // DELETE EVENT
        const deleteButton = event.target.closest("[data-delete-event]");

        if (deleteButton) {

            const eventId = Number(deleteButton.dataset.deleteEvent);

            const selectedEvent = organizerDashboardEvents.find(function(item) {
                return Number(item.id) === eventId;
            });

            if (!selectedEvent) return;

            const confirmDelete = confirm(
                `Are you sure you want to delete "${selectedEvent.name}"?`
            );

            if (!confirmDelete) return;

            deleteOrganizerEvent(eventId);

        }

    });

    // SAVE EDITED EVENT
    if (editEventForm) {

        editEventForm.addEventListener("submit", async function(event) {

            event.preventDefault();

            const eventId = document.getElementById("editEventId").value;
            const imageFile = document.getElementById("editEventImage").files[0];

            const name = document.getElementById("editEventName").value.trim();
            const category = document.getElementById("editEventCategory").value;
            const description = document.getElementById("editEventDescription").value.trim();
            const dateInput = document.getElementById("editEventDate").value;
            const time = document.getElementById("editEventTime").value;
            const location = document.getElementById("editEventLocation").value.trim();
            const price = Number(document.getElementById("editEventPrice").value);
            const quantity = Number(document.getElementById("editEventQuantity").value);

            if (imageFile) {

                if (!imageFile.type.startsWith("image/")) {
                    alert("Please select a valid image.");
                    return;
                }

                if (imageFile.size > 1024 * 1024) {
                    alert("Please select an image smaller than 1MB.");
                    return;
                }

            }

            const existingEvent = organizerDashboardEvents.find(function(item) {
                return Number(item.id) === Number(eventId);
            });

            if (!existingEvent) {
                alert("Unable to find this event.");
                return;
            }

            // Keep the existing image unless a new one is uploaded
            async function getEventImage() {

                if (!imageFile) {
                    return existingEvent.image;
                }

                return new Promise(function(resolve, reject) {

                    const reader = new FileReader();

                    reader.onload = function() {
                        resolve(reader.result);
                    };

                    reader.onerror = function() {
                        reject(new Error("Unable to read the selected image."));
                    };

                    reader.readAsDataURL(imageFile);

                });

            }

            saveEditEvent.disabled = true;
            saveEditEvent.textContent = "Saving...";

            try {

                const image = await getEventImage();

                const updatedEvent = {
                    name: name,
                    category: category,
                    description: description,
                    date: formatEditedDate(dateInput),
                    time: time,
                    location: location,
                    price: price,
                    quantity: quantity,
                    image: image
                };

                const response = await fetch(`/api/events/${eventId}`, {

                    method: "PUT",

                    headers: {
                        "Content-Type": "application/json"
                    },

                    credentials: "same-origin",

                    body: JSON.stringify(updatedEvent)

                });

                const data = await response.json();

                if (!response.ok) {

                    if (response.status === 401) {
                        alert("Your session has expired. Please log in again.");
                    } else {
                        alert(data.message || "Unable to update your event.");
                    }

                    return;
                }

                closeEditModal();
                editEventForm.reset();

                alert("Your event has been updated successfully!");

                await loadOrganizerEvents();

            } catch (error) {

                console.error("Event update error:", error);

                alert("Unable to update your event. Please try again.");

            } finally {

                saveEditEvent.disabled = false;
                saveEditEvent.textContent = "Save Changes";

            }

        });

    }

    // CLOSE EDIT MODAL
    if (closeEditEventModal) {
        closeEditEventModal.addEventListener("click", closeEditModal);
    }

    if (cancelEditEvent) {
        cancelEditEvent.addEventListener("click", closeEditModal);
    }

    if (editEventModal) {

        editEventModal.addEventListener("click", function(event) {

            if (event.target === editEventModal) {
                closeEditModal();
            }

        });

    }

    // DELETE EVENT FROM DATABASE
    async function deleteOrganizerEvent(eventId) {

        try {

            const response = await fetch(`/api/events/${eventId}`, {
                method: "DELETE",
                credentials: "same-origin"
            });

            const data = await response.json();

            if (!response.ok) {

                if (response.status === 401) {
                    alert("Your session has expired. Please log in again.");
                } else {
                    alert(data.message || "Unable to delete this event.");
                }

                return;
            }

            alert("Your event has been deleted successfully!");

            await loadOrganizerEvents();

        } catch (error) {

            console.error("Event deletion error:", error);

            alert("Unable to delete your event. Please try again.");

        }

    }

    // START DASHBOARD
    loadOrganizerEvents();

}


// =====================================
// PROFILE DROPDOWN
// =====================================

const profileToggle = document.getElementById("profileToggle");
const profileDropdown = document.getElementById("profileDropdown");

if (profileToggle && profileDropdown) {

    profileToggle.addEventListener("click", function(event) {
        
        event.stopPropagation();

        profileDropdown.classList.toggle("active");

        profileToggle.setAttribute(
            "aria-expanded",
            profileDropdown.classList.contains("active")
        );

    });

    document.addEventListener("click", function(event) {

        if (!event.target.closest(".profile-menu")) {

            profileDropdown.classList.remove("active");

            profileToggle.setAttribute("aria-expanded", "false");

        }

    });

}


// ======================================
// ANIMATED LOGIN AND SIGNUP MODAL
// ======================================

const authModal = document.getElementById("authModal");

if (authModal) {

    const authContainer = document.getElementById("authContainer");
    const closeAuthModal = document.getElementById("closeAuthModal");
    const loginForm = document.getElementById("loginForm");
    const signupForm = document.getElementById("signupForm");

    const welcomeTitle = document.getElementById("welcomeTitle");
    const welcomeText = document.getElementById("welcomeText");
    const welcomeSwitch = document.getElementById("welcomeSwitch");

    const showSignupButton = document.getElementById("showSignup");
    const showLoginButton = document.getElementById("showLogin");

    // SHOW LOGIN
    function showLogin() {

        authContainer.classList.remove("signup-mode");

        loginForm.classList.remove("hidden");
        signupForm.classList.add("hidden");

        welcomeTitle.textContent = "Hello, Welcome!";

        welcomeText.textContent =
            "Don't have an account yet? Create one and start discovering amazing events.";

        welcomeSwitch.textContent = "Sign Up";

    }

    // SHOW SIGNUP
    function showSignup() {

        authContainer.classList.add("signup-mode");

        loginForm.classList.add("hidden");
        signupForm.classList.remove("hidden");

        welcomeTitle.textContent = "Welcome Back!";

        welcomeText.textContent =
            "Already have an account? Log in and continue exploring D Events.";

        welcomeSwitch.textContent = "Log In";

    }

    // OPEN MODAL
    document.querySelectorAll("[data-auth-open]").forEach(function(button) {

        button.addEventListener("click", function() {

            authModal.classList.add("active");

            const profileDropdown =
                document.getElementById("profileDropdown");

            if (profileDropdown) {
                profileDropdown.classList.remove("active");
            }

            if (this.dataset.authOpen === "signup") {
                showSignup();
            } else {
                showLogin();
            }

        });

    });

    // SWITCH FORMS
    if (welcomeSwitch) {

        welcomeSwitch.addEventListener("click", function() {

            if (authContainer.classList.contains("signup-mode")) {
                showLogin();
            } else {
                showSignup();
            }

        });

    }

    if (showSignupButton) {
        showSignupButton.addEventListener("click", showSignup);
    }

    if (showLoginButton) {
        showLoginButton.addEventListener("click", showLogin);
    }

    // CLOSE MODAL
    if (closeAuthModal) {

        closeAuthModal.addEventListener("click", function() {
            authModal.classList.remove("active");
        });

    }

    authModal.addEventListener("click", function(event) {

        if (event.target === authModal) {
            authModal.classList.remove("active");
        }

    });

    document.addEventListener("keydown", function(event) {

        if (event.key === "Escape") {
            authModal.classList.remove("active");
        }

    });

    // DISPLAY USER PROFILE
    const loggedOutOptions =
        document.getElementById("loggedOutOptions");

    const loggedInOptions =
        document.getElementById("loggedInOptions");

    const profileUserName =
        document.getElementById("profileUserName");

    const profileUserEmail =
        document.getElementById("profileUserEmail");

    function updateProfile(user) {

        if (!loggedOutOptions || !loggedInOptions) return;

        if (user) {

            loggedOutOptions.hidden = true;
            loggedInOptions.hidden = false;

            profileUserName.textContent = user.name;
            profileUserEmail.textContent = user.email;

        } else {

            loggedOutOptions.hidden = false;
            loggedInOptions.hidden = true;

        }

    }

    // CHECK LOGIN STATUS
async function checkLoginStatus() {

    const isCreateEventPage =
        document.body.classList.contains("create-page");

    try {

        const response = await fetch("/api/me", {
            credentials: "same-origin"
        });

        if (!response.ok) {

            updateProfile(null);

            if (isCreateEventPage) {
                alert("Please log in to create an event.");
                window.location.replace("index.html");
            }

            return;
        }

        const data = await response.json();

        if (!data.user && isCreateEventPage) {

            updateProfile(null);

            alert("Please log in to create an event.");

            window.location.replace("index.html");

            return;
        }

        updateProfile(data.user);

    } catch (error) {

        console.error("Unable to check login status:", error);

        if (isCreateEventPage) {

            alert("Unable to verify your login. Please try again.");

            window.location.replace("index.html");
        }

    }

}

    // SIGN UP
    if (signupForm) {

        signupForm.addEventListener("submit", async function(event) {

            event.preventDefault();

            const name =
                document.getElementById("signupName").value.trim();

            const email =
                document.getElementById("signupEmail").value.trim();

            const password =
                document.getElementById("signupPassword").value;

            const confirmPassword =
                document.getElementById("confirmPassword").value;

            if (password !== confirmPassword) {
                alert("Your passwords do not match.");
                return;
            }

            try {

                const response = await fetch("/api/register", {

                    method: "POST",

                    headers: {
                        "Content-Type": "application/json"
                    },

                    credentials: "same-origin",

                    body: JSON.stringify({
                        name: name,
                        email: email,
                        password: password
                    })

                });

                const data = await response.json();

                if (!response.ok) {
                    alert(data.message || "Registration failed.");
                    return;
                }

                updateProfile(data.user);

                signupForm.reset();

                authModal.classList.remove("active");

                alert("Welcome to D Events! Your account has been created successfully.");

            } catch (error) {

                console.error("Registration error:", error);

                alert("Unable to connect to the server. Please try again.");

            }

        });

    }

    // LOGIN
    if (loginForm) {

        loginForm.addEventListener("submit", async function(event) {

            event.preventDefault();

            const email =
                document.getElementById("loginEmail").value.trim();

            const password =
                document.getElementById("loginPassword").value;

            try {

                const response = await fetch("/api/login", {

                    method: "POST",

                    headers: {
                        "Content-Type": "application/json"
                    },

                    credentials: "same-origin",

                    body: JSON.stringify({
                        email: email,
                        password: password
                    })

                });

                const data = await response.json();

                if (!response.ok) {
                    alert(data.message || "Login failed.");
                    return;
                }

                updateProfile(data.user);

                loginForm.reset();

                authModal.classList.remove("active");

                alert("Welcome back, " + data.user.name + "!");

            } catch (error) {

                console.error("Login error:", error);

                alert("Unable to connect to the server. Please try again.");

            }

        });

    }

    // LOGOUT
    const logoutButton = document.getElementById("logoutButton");

    if (logoutButton) {

        logoutButton.addEventListener("click", async function() {

            try {

                const response = await fetch("/api/logout", {

                    method: "POST",

                    credentials: "same-origin"

                });

                const data = await response.json();

                if (!response.ok) {
                    alert(data.message || "Unable to log out.");
                    return;
                }

                updateProfile(null);

                alert("You have logged out successfully.");

            } catch (error) {

                console.error("Logout error:", error);

                alert("Unable to connect to the server.");

            }

        });

    }

    // Check whether the user is already logged in
    checkLoginStatus();

}   
// ==========================================
// GOOGLE LOGIN BUTTONS
// ==========================================

document.querySelectorAll(".google-login-btn").forEach(button => {
    button.addEventListener("click", () => {
        window.location.href = "/auth/google";
    });
});               

// =====================================
// HOMEPAGE HERO IMAGE SLIDER
// =====================================

const heroSlides = document.querySelectorAll(".hero-slide");
const heroPrev = document.querySelector(".hero-prev");
const heroNext = document.querySelector(".hero-next");
const heroIndicators = document.querySelectorAll(".hero-indicators button");

if (heroSlides.length > 0) {

    let currentSlide = 0;
    let slideInterval;

    // DISPLAY SELECTED SLIDE
    function showHeroSlide(index) {

        heroSlides.forEach(slide => {
            slide.classList.remove("active");
        });

        heroIndicators.forEach(indicator => {
            indicator.classList.remove("active");
        });

        currentSlide = (index + heroSlides.length) % heroSlides.length;

        heroSlides[currentSlide].classList.add("active");
        heroIndicators[currentSlide].classList.add("active");
    }

    // NEXT SLIDE
    function nextHeroSlide() {
        showHeroSlide(currentSlide + 1);
    }

    // PREVIOUS SLIDE
    function prevHeroSlide() {
        showHeroSlide(currentSlide - 1);
    }

    // AUTOMATIC SLIDE TRANSITION
    function startHeroSlider() {
        clearInterval(slideInterval);

        slideInterval = setInterval(() => {
            nextHeroSlide();
        }, 5000);
    }

    // NEXT BUTTON
    if (heroNext) {
        heroNext.addEventListener("click", () => {
            nextHeroSlide();
            startHeroSlider();
        });
    }

    // PREVIOUS BUTTON
    if (heroPrev) {
        heroPrev.addEventListener("click", () => {
            prevHeroSlide();
            startHeroSlider();
        });
    }

    // INDICATOR BUTTONS
    heroIndicators.forEach((indicator, index) => {

        indicator.addEventListener("click", () => {
            showHeroSlide(index);
            startHeroSlider();
        });

    });

    // START SLIDER
    startHeroSlider();

}
// =====================================
// FAQ ACCORDION
// =====================================

const faqItems = document.querySelectorAll(".faq-item");

faqItems.forEach((item) => {

    const question = item.querySelector(".faq-question");

    question.addEventListener("click", () => {

        const isOpen = item.classList.contains("active");

        // Close all FAQ items
        faqItems.forEach((faq) => {
            faq.classList.remove("active");
            faq.querySelector(".faq-question")
                .setAttribute("aria-expanded", "false");
        });

        // Open selected item if it was previously closed
        if (!isOpen) {
            item.classList.add("active");
            question.setAttribute("aria-expanded", "true");
        }

    });

});