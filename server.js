const express = require("express");
const path = require("path");
const dotenv = require("dotenv");
const bcrypt = require("bcryptjs");
const session = require("express-session");
const Database = require("better-sqlite3");
const crypto = require("crypto");
const { OAuth2Client } = require("google-auth-library");

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
// GOOGLE OAUTH CONFIGURATION

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;

const GOOGLE_REDIRECT_URI =
    process.env.GOOGLE_REDIRECT_URI ||
    `http://localhost:${PORT}/auth/google/callback`;

const googleOAuthClient = new OAuth2Client(
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI
);

// =====================================
// DATABASE SETUP
// =====================================

const db = new Database(path.join(__dirname, "d-events.db"));

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// USERS TABLE
db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
`);
// GOOGLE ACCOUNT SUPPORT

const userColumns = db.prepare(
    "PRAGMA table_info(users)"
).all();

if (!userColumns.some(column => column.name === "google_id")) {
    db.exec(`
        ALTER TABLE users
        ADD COLUMN google_id TEXT
    `);
}

db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id
    ON users(google_id)
    WHERE google_id IS NOT NULL
`);

// EVENTS TABLE
db.exec(`
    CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        organizer_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        date TEXT NOT NULL,
        time TEXT,
        location TEXT NOT NULL,
        price REAL NOT NULL,
        quantity INTEGER NOT NULL,
        image TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,

        FOREIGN KEY (organizer_id)
        REFERENCES users(id)
        ON DELETE CASCADE
    )
`);
// =====================================
// ADMIN ROLE SETUP
// =====================================

// Add role column to existing users if it does not exist
const adminUserColumns = db.prepare("PRAGMA table_info(users)").all();

if (!adminUserColumns.some(column => column.name === "role")) {
    db.exec(`
        ALTER TABLE users
        ADD COLUMN role TEXT NOT NULL DEFAULT 'user'
    `);
}
// ADD ACCOUNT STATUS COLUMN

const accountStatusColumn = db.prepare("PRAGMA table_info(users)").all();

if (!accountStatusColumn.some(column => column.name === "account_status")) {
    db.exec(`
        ALTER TABLE users
        ADD COLUMN account_status TEXT NOT NULL DEFAULT 'active'
    `);
}
// Promote the configured administrator account
const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();

if (adminEmail) {
    db.prepare(`
        UPDATE users
        SET role = 'admin'
        WHERE LOWER(email) = ?
    `).run(adminEmail);
}

// BOOKINGS TABLE
db.exec(`
    CREATE TABLE IF NOT EXISTS bookings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_reference TEXT UNIQUE NOT NULL,
        event_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL CHECK(quantity > 0),
        unit_price REAL NOT NULL,
        total_amount REAL NOT NULL,

        payment_status TEXT NOT NULL DEFAULT 'pending'
            CHECK(payment_status IN (
                'pending',
                'paid',
                'failed',
                'cancelled'
            )),

        payment_reference TEXT UNIQUE,

        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        paid_at DATETIME,

        FOREIGN KEY (event_id)
        REFERENCES events(id)
        ON DELETE RESTRICT,

        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT
    )
`);

db.exec(`
    CREATE INDEX IF NOT EXISTS idx_bookings_event
    ON bookings(event_id);

    CREATE INDEX IF NOT EXISTS idx_bookings_user
    ON bookings(user_id);
`);


// =====================================
// MIDDLEWARE
// =====================================

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

if (!process.env.SESSION_SECRET) {
    throw new Error(
        "SESSION_SECRET is missing. Add it to your .env file."
    );
}

app.use(session({
    name: "dEventsSession",
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,

    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 24 * 60 * 60 * 1000
    }
}));

// Serve frontend files
app.use(express.static(path.join(__dirname, "public")));

// ==========================================
// GOOGLE LOGIN
// ==========================================

app.get("/auth/google", (req, res) => {
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
        return res.status(500).send("Google login is not configured.");
    }

    const state = crypto.randomBytes(32).toString("hex");

    req.session.googleOAuthState = state;

    req.session.save((err) => {
        if (err) {
            console.error("Google login session error:", err);
            return res.status(500).send("Unable to start Google login.");
        }

        const authUrl = googleOAuthClient.generateAuthUrl({
            access_type: "online",
            scope: ["openid", "email", "profile"],
            state,
            prompt: "select_account"
        });

        res.redirect(authUrl);
    });
});

app.get("/auth/google/callback", async (req, res) => {
    try {
        const { code, state, error } = req.query;

        if (error) {
            return res.redirect("/index.html?google_login=cancelled");
        }

        if (
            !code ||
            !state ||
            !req.session.googleOAuthState ||
            state !== req.session.googleOAuthState
        ) {
            return res.status(400).send("Invalid Google login request.");
        }

        delete req.session.googleOAuthState;

        const { tokens } = await googleOAuthClient.getToken(code);

        if (!tokens.id_token) {
            return res.status(400).send("Google did not return a valid ID token.");
        }

        const ticket = await googleOAuthClient.verifyIdToken({
            idToken: tokens.id_token,
            audience: GOOGLE_CLIENT_ID
        });

        const googleUser = ticket.getPayload();

        if (
            !googleUser ||
            !googleUser.sub ||
            !googleUser.email ||
            googleUser.email_verified !== true
        ) {
            return res.status(400).send("Google account verification failed.");
        }

        const googleId = googleUser.sub;
        const email = googleUser.email.toLowerCase();
        const name = googleUser.name || email.split("@")[0];

        let user = db.prepare(
            "SELECT * FROM users WHERE google_id = ?"
        ).get(googleId);

        if (!user) {
            const existingUser = db.prepare(
                "SELECT * FROM users WHERE email = ?"
            ).get(email);

            if (existingUser) {
                if (
                    existingUser.google_id &&
                    existingUser.google_id !== googleId
                ) {
                    return res.status(409).send(
                        "This account is already linked to another Google account."
                    );
                }

                db.prepare(
                    "UPDATE users SET google_id = ? WHERE id = ?"
                ).run(googleId, existingUser.id);

                user = db.prepare(
                    "SELECT * FROM users WHERE id = ?"
                ).get(existingUser.id);
            } else {
                const randomPassword = crypto.randomBytes(48).toString("hex");
                const hashedPassword = await bcrypt.hash(randomPassword, 12);

                const result = db.prepare(`
                    INSERT INTO users (name, email, password, google_id)
                    VALUES (?, ?, ?, ?)
                `).run(name, email, hashedPassword, googleId);

                user = db.prepare(
                    "SELECT * FROM users WHERE id = ?"
                ).get(result.lastInsertRowid);
            }
        }

        await createUserSession(req, user);

        res.redirect("/index.html");

    } catch (error) {
        console.error("Google login error:", error.message);
        res.redirect("/index.html?google_login=failed");
    }
});

// =====================================
// AUTHENTICATION HELPERS
// =====================================

function requireLogin(req, res, next) {
    if (!req.session.user) {
        return res.status(401).json({
            success: false,
            message: "Please log in to continue."
        });
    }

    next();
}


// =====================================
// ADMIN AUTHORIZATION
// =====================================

function requireAdmin(req, res, next) {

    if (!req.session.user) {
        return res.status(401).json({
            success: false,
            message: "Please log in to continue."
        });
    }

    const user = db.prepare(`
        SELECT role
        FROM users
        WHERE id = ?
    `).get(req.session.user.id);

    if (!user || user.role !== "admin") {
        return res.status(403).json({
            success: false,
            message: "Access denied. Administrator privileges required."
        });
    }

    next();
}


// =====================================
// CREATE USER SESSION
// =====================================

function createUserSession(req, user) {
    return new Promise((resolve, reject) => {
        req.session.regenerate((error) => {
            if (error) return reject(error);

            req.session.user = {
                id: user.id,
                name: user.name,
                email: user.email
            };

            req.session.save((saveError) => {
                if (saveError) return reject(saveError);

                resolve();
            });
        });
    });
}


// =====================================
// TEST ROUTE
// =====================================

app.get("/api/status", (req, res) => {
    res.json({
        success: true,
        message: "D Events server is running successfully!"
    });
});
// =====================================
// VERIFY ADMINISTRATOR ACCESS
// =====================================

app.get("/api/admin/check", requireAdmin, (req, res) => {
    res.json({
        success: true,
        message: "Administrator access verified!"
    });
});

// =====================================
// ADMIN DASHBOARD OVERVIEW
// =====================================

app.get("/api/admin/overview", requireAdmin, (req, res) => {
    try {

        // Total registered users
        const totalUsers = db.prepare(`
            SELECT COUNT(*) AS total
            FROM users
        `).get().total;


        // Total published events
        const totalEvents = db.prepare(`
            SELECT COUNT(*) AS total
            FROM events
        `).get().total;


        // Total bookings
        const totalBookings = db.prepare(`
            SELECT COUNT(*) AS total
            FROM bookings
        `).get().total;


        // Total revenue from successful payments
        const totalRevenue = db.prepare(`
            SELECT COALESCE(SUM(total_amount), 0) AS total
            FROM bookings
            WHERE payment_status = 'paid'
        `).get().total;


        res.json({
            success: true,
            statistics: {
                totalUsers,
                totalEvents,
                totalBookings,
                totalRevenue
            }
        });

    } catch (error) {

        console.error("Admin overview error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to load dashboard statistics."
        });

    }
});
// =====================================
// ADMIN - RECENT ACTIVITY
// =====================================

app.get("/api/admin/activity", requireAdmin, (req, res) => {

    try {

        const activities = db.prepare(`

            SELECT *
            FROM (

                -- NEW USER REGISTRATIONS

                SELECT
                    'registration' AS activity_type,
                    'New user registration' AS activity,
                    name AS person,
                    email AS details,
                    created_at AS activity_date,
                    'Completed' AS status

                FROM users


                UNION ALL


                -- NEW EVENTS

                SELECT
                    'event' AS activity_type,
                    'New event published' AS activity,
                    users.name AS person,
                    events.name AS details,
                    events.created_at AS activity_date,
                    'Published' AS status

                FROM events

                LEFT JOIN users
                    ON users.id = events.organizer_id


                UNION ALL


                -- TICKET BOOKINGS

                SELECT
                    'booking' AS activity_type,
                    'Ticket booking' AS activity,
                    users.name AS person,
                    events.name AS details,
                    bookings.created_at AS activity_date,
                    UPPER(bookings.payment_status) AS status

                FROM bookings

                LEFT JOIN users
                    ON users.id = bookings.user_id

                LEFT JOIN events
                    ON events.id = bookings.event_id


                UNION ALL


                -- SUCCESSFUL PAYMENTS

                SELECT
                    'payment' AS activity_type,
                    'Payment received' AS activity,
                    users.name AS person,
                    events.name AS details,
                    bookings.paid_at AS activity_date,
                    'Successful' AS status

                FROM bookings

                LEFT JOIN users
                    ON users.id = bookings.user_id

                LEFT JOIN events
                    ON events.id = bookings.event_id

                WHERE bookings.payment_status = 'paid'
                AND bookings.paid_at IS NOT NULL

            )

            ORDER BY datetime(activity_date) DESC

            LIMIT 15

        `).all();


        res.json({
            success: true,
            activities
        });


    } catch (error) {

        console.error("Admin recent activity error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve recent activities."
        });

    }

});

// =====================================
// ADMIN - GET ALL REGISTERED USERS
// =====================================
app.get("/api/admin/users", requireAdmin, (req, res) => {
    try {

        const search = (req.query.search || "").trim();

        const users = db.prepare(`
            SELECT
                users.id,
                users.name,
                users.email,
                users.role,
                users.account_status,
                users.created_at,
                COUNT(bookings.id) AS total_bookings
            FROM users
            LEFT JOIN bookings
                ON bookings.user_id = users.id
            WHERE
                users.name LIKE ?
                OR users.email LIKE ?
            GROUP BY users.id
            ORDER BY users.created_at DESC
        `).all(`%${search}%`, `%${search}%`);

        res.json({
            success: true,
            users
        });

    } catch (error) {

        console.error("Admin users error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve registered users."
        });

    }
});
// =====================================
// GET INDIVIDUAL USER DETAILS
// =====================================

app.get("/api/admin/users/:id", requireAdmin, (req, res) => {

    try {

        const userId = Number(req.params.id);

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID."
            });
        }

        // Retrieve user information
        const user = db.prepare(`
            SELECT
                id,
                name,
                email,
                role,
                account_status,
                created_at
            FROM users
            WHERE id = ?
        `).get(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found."
            });
        }

        // Retrieve the user's booking history
        const bookings = db.prepare(`
            SELECT
                bookings.id,
                bookings.booking_reference,
                bookings.quantity,
                bookings.unit_price,
                bookings.total_amount,
                bookings.payment_status,
                bookings.created_at,
                bookings.paid_at,
                events.name AS event_name
            FROM bookings
            LEFT JOIN events
                ON bookings.event_id = events.id
            WHERE bookings.user_id = ?
            ORDER BY bookings.created_at DESC
        `).all(userId);

        res.json({
            success: true,
            user,
            bookings,
            totalBookings: bookings.length
        });

    } catch (error) {

        console.error("Admin user details error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve user details."
        });

    }

});
// UPDATE USER ACCOUNT STATUS

app.patch("/api/admin/users/:id/status", requireAdmin, (req, res) => {
    try {
        const userId = Number(req.params.id);
        const { account_status } = req.body;

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID."
            });
        }

        if (!["active", "suspended"].includes(account_status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid account status."
            });
        }

        const user = db.prepare(
            "SELECT id, role FROM users WHERE id = ?"
        ).get(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found."
            });
        }

        if (user.role === "admin") {
            return res.status(403).json({
                success: false,
                message: "Administrator accounts cannot be suspended."
            });
        }

        db.prepare(`
            UPDATE users
            SET account_status = ?
            WHERE id = ?
        `).run(account_status, userId);

        res.json({
            success: true,
            message: `Account ${account_status} successfully.`
        });

    } catch (error) {
        console.error("Account status update error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to update account status."
        });
    }
});
// =====================================
// ADMIN - GET ALL PUBLISHED EVENTS
// =====================================

app.get("/api/admin/events", requireAdmin, (req, res) => {
    try {
        const search = (req.query.search || "").trim();

        const events = db.prepare(`
            SELECT
                e.id,
                e.name,
                e.category,
                e.date,
                e.time,
                e.location,
                e.price,
                e.quantity,
                e.created_at,

                u.name AS organizer_name,

                COALESCE(
                    SUM(
                        CASE
                            WHEN b.payment_status = 'paid'
                            THEN b.quantity
                            ELSE 0
                        END
                    ), 0
                ) AS tickets_sold

            FROM events e

            LEFT JOIN users u
                ON u.id = e.organizer_id

            LEFT JOIN bookings b
                ON b.event_id = e.id

            WHERE
                e.name LIKE ?
                OR u.name LIKE ?

            GROUP BY e.id

            ORDER BY e.created_at DESC

        `).all(`%${search}%`, `%${search}%`);

        res.json({
            success: true,
            events
        });

    } catch (error) {
        console.error("Admin events error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve published events."
        });
    }
});

// ADMIN DELETE EVENT
app.delete("/api/admin/events/:id", requireAdmin, (req, res) => {

    try {

        const eventId = Number(req.params.id);

        if (!Number.isInteger(eventId) || eventId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid event ID."
            });
        }

        const event = db.prepare(`
            SELECT id, name
            FROM events
            WHERE id = ?
        `).get(eventId);

        if (!event) {
            return res.status(404).json({
                success: false,
                message: "Event not found."
            });
        }

        // Protect paid booking records.
        const paidBookings = db.prepare(`
            SELECT COUNT(*) AS total
            FROM bookings
            WHERE event_id = ?
            AND payment_status = 'paid'
        `).get(eventId).total;

        if (paidBookings > 0) {
            return res.status(409).json({
                success: false,
                message: "This event has paid bookings and cannot be permanently deleted. Consider suspending it instead."
            });
        }

        const deleteEvent = db.transaction(() => {

            db.prepare(`
                DELETE FROM bookings
                WHERE event_id = ?
            `).run(eventId);

            db.prepare(`
                DELETE FROM events
                WHERE id = ?
            `).run(eventId);

        });

        deleteEvent();

        res.json({
            success: true,
            message: `"${event.name}" has been deleted successfully.`
        });

    } catch (error) {

        console.error("Admin delete event error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to delete this event."
        });

    }

});
// =====================================
// ADMIN - GET ALL BOOKINGS
// =====================================

app.get("/api/admin/bookings", requireAdmin, (req, res) => {
    try {
        const search = (req.query.search || "").trim();

        const bookings = db.prepare(`
            SELECT
                b.id,
                b.booking_reference,
                b.quantity,
                b.unit_price,
                b.total_amount,
                b.payment_status,
                b.payment_reference,
                b.created_at,
                b.paid_at,

                u.name AS buyer_name,
                u.email AS buyer_email,

                e.name AS event_name

            FROM bookings b

            LEFT JOIN users u
                ON u.id = b.user_id

            LEFT JOIN events e
                ON e.id = b.event_id

            WHERE
                b.booking_reference LIKE ?
                OR u.name LIKE ?
                OR u.email LIKE ?
                OR e.name LIKE ?

            ORDER BY b.created_at DESC

        `).all(
            `%${search}%`,
            `%${search}%`,
            `%${search}%`,
            `%${search}%`
        );

        res.json({
            success: true,
            bookings
        });

    } catch (error) {
        console.error("Admin bookings error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve bookings."
        });
    }
});
// =====================================
// ADMIN PAYMENTS API
// =====================================

app.get("/api/admin/payments", requireAdmin, (req, res) => {
    try {
        const search = (req.query.search || "").trim();

        const payments = db.prepare(`
            SELECT
                b.id,
                b.booking_reference,
                b.payment_reference,
                b.total_amount,
                b.payment_status,
                b.created_at,
                b.paid_at,
                u.name AS buyer_name,
                u.email AS buyer_email,
                e.name AS event_name
            FROM bookings b
            LEFT JOIN users u
                ON u.id = b.user_id
            LEFT JOIN events e
                ON e.id = b.event_id
            WHERE
                b.booking_reference LIKE ?
                OR b.payment_reference LIKE ?
                OR u.name LIKE ?
                OR u.email LIKE ?
                OR e.name LIKE ?
            ORDER BY b.created_at DESC
        `).all(
            `%${search}%`,
            `%${search}%`,
            `%${search}%`,
            `%${search}%`,
            `%${search}%`
        );

        res.json({
            success: true,
            payments
        });

    } catch (error) {
        console.error("Admin payments error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve payment records."
        });
    }
});
// =====================================
// ADMIN ANALYTICS API
// =====================================

app.get("/api/admin/analytics", requireAdmin, (req, res) => {
    try {

        // OVERALL PERFORMANCE

        const overall = db.prepare(`
            SELECT
                COALESCE(SUM(b.total_amount), 0) AS total_revenue,
                COALESCE(SUM(b.quantity), 0) AS tickets_sold,
                COUNT(b.id) AS completed_bookings
            FROM bookings b
            WHERE b.payment_status = 'paid'
        `).get();


        // MONTHLY REVENUE - LAST 6 MONTHS

        const monthlyRevenue = db.prepare(`
            SELECT
                strftime('%Y-%m', paid_at) AS month,
                COALESCE(SUM(total_amount), 0) AS revenue,
                COALESCE(SUM(quantity), 0) AS tickets_sold
            FROM bookings
            WHERE
                payment_status = 'paid'
                AND paid_at IS NOT NULL
                AND date(paid_at) >= date('now', '-5 months', 'start of month')
            GROUP BY strftime('%Y-%m', paid_at)
            ORDER BY month ASC
        `).all();


        // TOP PERFORMING EVENTS

        const topEvents = db.prepare(`
            SELECT
                e.id,
                e.name,
                e.category,
                COALESCE(SUM(b.quantity), 0) AS tickets_sold,
                COALESCE(SUM(b.total_amount), 0) AS revenue
            FROM events e
            LEFT JOIN bookings b
                ON b.event_id = e.id
                AND b.payment_status = 'paid'
            GROUP BY e.id
            ORDER BY revenue DESC, tickets_sold DESC
            LIMIT 10
        `).all();


        // RETURN ANALYTICS

        res.json({
            success: true,

            analytics: {
                totalRevenue: overall.total_revenue,
                ticketsSold: overall.tickets_sold,
                completedBookings: overall.completed_bookings,
                monthlyRevenue,
                topEvents
            }
        });

    } catch (error) {

        console.error("Admin analytics error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve analytics."
        });

    }
});
// =====================================
// REGISTER
// =====================================

app.post("/api/register", async (req, res) => {
    try {
        const { name, email, password } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({
                success: false,
                message: "Please fill in all required fields."
            });
        }

        const cleanName = name.trim();
        const cleanEmail = email.trim().toLowerCase();

        if (cleanName.length < 2 || cleanName.length > 80) {
            return res.status(400).json({
                success: false,
                message: "Your name must be between 2 and 80 characters."
            });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid email address."
            });
        }

        if (password.length < 8 || password.length > 72) {
            return res.status(400).json({
                success: false,
                message: "Your password must be between 8 and 72 characters."
            });
        }

        const existingUser = db.prepare(
            "SELECT id FROM users WHERE email = ?"
        ).get(cleanEmail);

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const result = db.prepare(`
            INSERT INTO users (name, email, password)
            VALUES (?, ?, ?)
        `).run(cleanName, cleanEmail, hashedPassword);

        const newUser = {
            id: Number(result.lastInsertRowid),
            name: cleanName,
            email: cleanEmail
        };

        await createUserSession(req, newUser);

        res.status(201).json({
            success: true,
            message: "Your account has been created successfully!",
            user: newUser
        });

    } catch (error) {
        console.error("Registration error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to create your account right now."
        });
    }
});



// =====================================
// LOGIN
// =====================================

app.post("/api/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Please enter your email and password."
            });
        }

        const cleanEmail = email.trim().toLowerCase();

        const user = db.prepare(
            "SELECT * FROM users WHERE email = ?"
        ).get(cleanEmail);

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        const passwordMatches = await bcrypt.compare(
            password,
            user.password
        );

        if (!passwordMatches) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }
        // CHECK ACCOUNT STATUS

        if (user.account_status === "suspended") {
            return res.status(403).json({
                success: false,
                message: "Your account has been suspended. Please contact the administrator."
            });
        }

        const loggedInUser = {
            id: user.id,
            name: user.name,
            email: user.email
        };

        await createUserSession(req, loggedInUser);

        res.json({
            success: true,
            message: "Login successful!",
            user: loggedInUser
        });

    } catch (error) {
        console.error("Login error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to log in right now."
        });
    }
});


// =====================================
// CHECK LOGIN STATUS
// =====================================

app.get("/api/me", (req, res) => {
    if (!req.session.user) {
        return res.status(401).json({
            success: false,
            message: "You are not logged in."
        });
    }

    res.json({
        success: true,
        user: req.session.user
    });
});


// =====================================
// LOGOUT
// =====================================

app.post("/api/logout", (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            return res.status(500).json({
                success: false,
                message: "Unable to log out."
            });
        }

        res.clearCookie("dEventsSession");

        res.json({
            success: true,
            message: "You have logged out successfully."
        });
    });
});

// =====================================
// CREATE EVENT
// =====================================

app.post("/api/events", requireLogin, (req, res) => {
    try {
        const {
            name,
            category,
            description,
            date,
            time,
            location,
            price,
            quantity,
            image
        } = req.body;

        if (
            !name || !category || !description || !date ||
            !location || price === undefined ||
            quantity === undefined || !image
        ) {
            return res.status(400).json({
                success: false,
                message: "Please complete all event information."
            });
        }

        const eventPrice = Number(price);
        const eventQuantity = Number(quantity);

        if (
            !Number.isFinite(eventPrice) ||
            eventPrice < 0 ||
            !Number.isInteger(eventQuantity) ||
            eventQuantity < 1
        ) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid ticket price and quantity."
            });
        }

        if (
            typeof image !== "string" ||
            !image.startsWith("data:image/")
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid event image."
            });
        }

        const result = db.prepare(`
            INSERT INTO events (
                organizer_id,
                name,
                category,
                description,
                date,
                time,
                location,
                price,
                quantity,
                image
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            req.session.user.id,
            name.trim(),
            category,
            description.trim(),
            date,
            time || "",
            location.trim(),
            eventPrice,
            eventQuantity,
            image
        );

        res.status(201).json({
            success: true,
            message: "Your event has been published successfully!",
            eventId: Number(result.lastInsertRowid)
        });

    } catch (error) {
        console.error("Create event error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to publish your event."
        });
    }
});


// =====================================
// GET ALL PUBLISHED EVENTS
// =====================================

app.get("/api/events", (req, res) => {
    try {
        const events = db.prepare(`
            SELECT * FROM events
            ORDER BY created_at DESC
        `).all();

        res.json({
            success: true,
            events
        });

    } catch (error) {
        console.error("Fetch events error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve events."
        });
    }
});


// =====================================
// GET ORGANIZER'S EVENTS
// =====================================

app.get("/api/my-events", requireLogin, (req, res) => {
    try {
        const events = db.prepare(`
            SELECT * FROM events
            WHERE organizer_id = ?
            ORDER BY created_at DESC
        `).all(req.session.user.id);

        res.json({
            success: true,
            events
        });

    } catch (error) {
        console.error("Organizer events error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve your events."
        });
    }
});


// =====================================
// EDIT EVENT
// =====================================

app.put("/api/events/:id", requireLogin, (req, res) => {
    try {
        const eventId = Number(req.params.id);

        const {
            name,
            category,
            description,
            date,
            time,
            location,
            price,
            quantity,
            image
        } = req.body;

        if (!Number.isInteger(eventId) || eventId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid event ID."
            });
        }

        if (
            !name || !category || !description ||
            !date || !location ||
            price === undefined || quantity === undefined
        ) {
            return res.status(400).json({
                success: false,
                message: "Please complete all required event information."
            });
        }

        const existingEvent = db.prepare(`
            SELECT * FROM events
            WHERE id = ? AND organizer_id = ?
        `).get(eventId, req.session.user.id);

        if (!existingEvent) {
            return res.status(404).json({
                success: false,
                message: "Event not found or you do not have permission to edit it."
            });
        }

        const updatedPrice = Number(price);
        const updatedQuantity = Number(quantity);

        if (
            !Number.isFinite(updatedPrice) ||
            updatedPrice < 0 ||
            !Number.isInteger(updatedQuantity) ||
            updatedQuantity < 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid ticket price and quantity."
            });
        }

        const updatedImage = image || existingEvent.image;

        if (
            typeof updatedImage !== "string" ||
            !updatedImage.startsWith("data:image/")
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid event image."
            });
        }

        db.prepare(`
            UPDATE events
            SET
                name = ?,
                category = ?,
                description = ?,
                date = ?,
                time = ?,
                location = ?,
                price = ?,
                quantity = ?,
                image = ?
            WHERE id = ? AND organizer_id = ?
        `).run(
            name.trim(),
            category,
            description.trim(),
            date,
            time || "",
            location.trim(),
            updatedPrice,
            updatedQuantity,
            updatedImage,
            eventId,
            req.session.user.id
        );

        res.json({
            success: true,
            message: "Your event has been updated successfully!"
        });

    } catch (error) {
        console.error("Edit event error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to update your event."
        });
    }
});


// =====================================
// DELETE EVENT
// =====================================

app.delete("/api/events/:id", requireLogin, (req, res) => {
    try {
        const eventId = Number(req.params.id);

        if (!Number.isInteger(eventId) || eventId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid event ID."
            });
        }

        const event = db.prepare(`
            SELECT * FROM events
            WHERE id = ? AND organizer_id = ?
        `).get(eventId, req.session.user.id);

        if (!event) {
            return res.status(404).json({
                success: false,
                message: "Event not found or you do not have permission to delete it."
            });
        }

        const paidBookings = db.prepare(`
            SELECT COUNT(*) AS total
            FROM bookings
            WHERE event_id = ? AND payment_status = 'paid'
        `).get(eventId).total;

        if (paidBookings > 0) {
            return res.status(409).json({
                success: false,
                message: "This event has paid bookings and cannot be deleted."
            });
        }

        const deleteEvent = db.transaction(() => {
            db.prepare(`
                DELETE FROM bookings
                WHERE event_id = ?
            `).run(eventId);

            db.prepare(`
                DELETE FROM events
                WHERE id = ? AND organizer_id = ?
            `).run(eventId, req.session.user.id);
        });

        deleteEvent();

        res.json({
            success: true,
            message: "Your event has been deleted successfully!"
        });

    } catch (error) {
        console.error("Delete event error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to delete your event."
        });
    }
});


// =====================================
// CREATE BOOKING
// =====================================

app.post("/api/bookings", requireLogin, (req, res) => {
    try {
        const { eventId, quantity } = req.body;

        const parsedEventId = Number(eventId);
        const parsedQuantity = Number(quantity);

        if (
            !Number.isInteger(parsedEventId) ||
            parsedEventId <= 0 ||
            !Number.isInteger(parsedQuantity) ||
            parsedQuantity <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid event and ticket quantity."
            });
        }

        const event = db.prepare(
            "SELECT * FROM events WHERE id = ?"
        ).get(parsedEventId);

        if (!event) {
            return res.status(404).json({
                success: false,
                message: "Event not found."
            });
        }

        if (parsedQuantity > event.quantity) {
            return res.status(400).json({
                success: false,
                message: "Not enough tickets are available."
            });
        }

        const unitPrice = Number(event.price);
        const totalAmount = unitPrice * parsedQuantity;

        if (
            !Number.isFinite(unitPrice) ||
            unitPrice < 0 ||
            !Number.isFinite(totalAmount)
        ) {
            return res.status(400).json({
                success: false,
                message: "This event has an invalid ticket price."
            });
        }

        const bookingReference =
            "DE-" + Date.now() + "-" +
            Math.random().toString(36).substring(2, 8).toUpperCase();

        let bookingId;
        let paymentStatus = "pending";

        // Free bookings are confirmed immediately.
        if (totalAmount === 0) {
            const createFreeBooking = db.transaction(() => {
                const currentEvent = db.prepare(`
                    SELECT quantity FROM events WHERE id = ?
                `).get(parsedEventId);

                if (!currentEvent || currentEvent.quantity < parsedQuantity) {
                    throw new Error("NOT_ENOUGH_TICKETS");
                }

                const result = db.prepare(`
                    INSERT INTO bookings (
                        booking_reference,
                        event_id,
                        user_id,
                        quantity,
                        unit_price,
                        total_amount,
                        payment_status,
                        paid_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, 'paid', CURRENT_TIMESTAMP)
                `).run(
                    bookingReference,
                    parsedEventId,
                    req.session.user.id,
                    parsedQuantity,
                    unitPrice,
                    totalAmount
                );

                db.prepare(`
                    UPDATE events
                    SET quantity = quantity - ?
                    WHERE id = ?
                `).run(parsedQuantity, parsedEventId);

                return Number(result.lastInsertRowid);
            });

            bookingId = createFreeBooking();
            paymentStatus = "paid";

        } else {
            const result = db.prepare(`
                INSERT INTO bookings (
                    booking_reference,
                    event_id,
                    user_id,
                    quantity,
                    unit_price,
                    total_amount
                )
                VALUES (?, ?, ?, ?, ?, ?)
            `).run(
                bookingReference,
                parsedEventId,
                req.session.user.id,
                parsedQuantity,
                unitPrice,
                totalAmount
            );

            bookingId = Number(result.lastInsertRowid);
        }

        res.status(201).json({
            success: true,
            message: paymentStatus === "paid"
                ? "Your free ticket booking has been confirmed!"
                : "Booking created successfully. Payment is pending.",

            booking: {
                id: bookingId,
                bookingReference,
                eventId: parsedEventId,
                quantity: parsedQuantity,
                unitPrice,
                totalAmount,
                paymentStatus
            }
        });

    } catch (error) {
        if (error.message === "NOT_ENOUGH_TICKETS") {
            return res.status(409).json({
                success: false,
                message: "Not enough tickets are available."
            });
        }

        console.error("Booking creation error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to create booking right now."
        });
    }
});



    // =====================================
// GET LOGGED-IN USER'S BOOKINGS
// =====================================

app.get("/api/my-bookings", requireLogin, (req, res) => {
    try {
        const bookings = db.prepare(`
            SELECT
                bookings.*,

                events.name AS event_name,
                events.category AS event_category,
                events.description AS event_description,
                events.date AS event_date,
                events.time AS event_time,
                events.location AS event_location,
                events.image AS event_image,

                users.name AS customer_name,
                users.email AS customer_email

            FROM bookings

            JOIN events
            ON bookings.event_id = events.id

            JOIN users
            ON bookings.user_id = users.id

            WHERE bookings.user_id = ?

            ORDER BY bookings.created_at DESC
        `).all(req.session.user.id);

        res.json({
            success: true,
            bookings
        });

    } catch (error) {
        console.error("Fetch bookings error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve your bookings."
        });
    }
});

// =====================================
// PAYSTACK CONFIGURATION
// =====================================

function getPaystackSecretKey() {
    const secretKey = process.env.PAYSTACK_SECRET_KEY;

    if (!secretKey || !secretKey.startsWith("sk_test_")) {
        throw new Error(
            "A valid Paystack TEST secret key is missing from your .env file."
        );
    }

    return secretKey;
}


// =====================================
// INITIALIZE PAYSTACK PAYMENT
// =====================================

app.post("/api/paystack/initialize", requireLogin, async (req, res) => {
    try {
        const secretKey = getPaystackSecretKey();

        const { bookingReference } = req.body;

        if (!bookingReference) {
            return res.status(400).json({
                success: false,
                message: "Booking reference is required."
            });
        }

        // Find booking belonging to logged-in user
        const booking = db.prepare(`
            SELECT *
            FROM bookings
            WHERE booking_reference = ?
            AND user_id = ?
        `).get(bookingReference, req.session.user.id);

        if (!booking) {
            return res.status(404).json({
                success: false,
                message: "Booking not found."
            });
        }

        if (booking.payment_status !== "pending") {
            return res.status(400).json({
                success: false,
                message: "This booking is not awaiting payment."
            });
        }

        if (Number(booking.total_amount) <= 0) {
            return res.status(400).json({
                success: false,
                message: "This booking does not require payment."
            });
        }

        // Convert naira to kobo
        const amountInKobo = Math.round(
            Number(booking.total_amount) * 100
        );

        if (!Number.isSafeInteger(amountInKobo) || amountInKobo <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid booking amount."
            });
        }

        const callbackUrl =
            process.env.PAYSTACK_CALLBACK_URL ||
            `http://localhost:${PORT}/payment-callback.html`;

        const paystackResponse = await fetch(
            "https://api.paystack.co/transaction/initialize",
            {
                method: "POST",

                headers: {
                    Authorization: `Bearer ${secretKey}`,
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    email: req.session.user.email,
                    amount: amountInKobo,
                    currency: "NGN",
                    reference: booking.booking_reference,
                    callback_url: callbackUrl,
                    metadata: {
                        booking_reference: booking.booking_reference,
                        user_id: req.session.user.id,
                        event_id: booking.event_id
                    }
                })
            }
        );

        const paystackData = await paystackResponse.json();

        if (!paystackResponse.ok || !paystackData.status) {
            console.error("Paystack initialization error:", paystackData);

            return res.status(400).json({
                success: false,
                message: paystackData.message ||
                    "Unable to initialize payment."
            });
        }

        // Save Paystack reference
        db.prepare(`
            UPDATE bookings
            SET payment_reference = ?
            WHERE id = ?
        `).run(
            paystackData.data.reference,
            booking.id
        );

        res.json({
            success: true,
            message: "Payment initialized successfully.",
            authorization_url: paystackData.data.authorization_url,
            reference: paystackData.data.reference
        });

    } catch (error) {
        console.error("Paystack initialization error:", error);

        res.status(500).json({
            success: false,
            message: error.message ||
                "Unable to initialize payment right now."
        });
    }
});


// =====================================
// VERIFY PAYSTACK PAYMENT
// =====================================

app.get(
    "/api/paystack/verify/:reference",
    requireLogin,
    async (req, res) => {
        try {
            const secretKey = getPaystackSecretKey();

            const reference = req.params.reference;

            // Find booking belonging to logged-in user
            const booking = db.prepare(`
                SELECT *
                FROM bookings
                WHERE payment_reference = ?
                AND user_id = ?
            `).get(reference, req.session.user.id);

            if (!booking) {
                return res.status(404).json({
                    success: false,
                    message: "Payment booking could not be found."
                });
            }

            // Avoid processing an already-paid booking again
            if (booking.payment_status === "paid") {
                return res.json({
                    success: true,
                    message: "This payment has already been confirmed.",
                    bookingReference: booking.booking_reference
                });
            }

            if (booking.payment_status !== "pending") {
                return res.status(400).json({
                    success: false,
                    message: "This booking is no longer awaiting payment."
                });
            }

            // Ask Paystack to verify the transaction
            const paystackResponse = await fetch(
                `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
                {
                    method: "GET",

                    headers: {
                        Authorization: `Bearer ${secretKey}`,
                        "Content-Type": "application/json"
                    }
                }
            );

            const paystackData = await paystackResponse.json();

            if (!paystackResponse.ok || !paystackData.status) {
                console.error("Paystack verification error:", paystackData);

                return res.status(400).json({
                    success: false,
                    message: "Unable to verify this payment."
                });
            }

            const transaction = paystackData.data;

            const expectedAmount = Math.round(
                Number(booking.total_amount) * 100
            );

            // Confirm payment status, reference, amount and currency
            if (
                transaction.status !== "success" ||
                transaction.reference !== reference ||
                Number(transaction.amount) !== expectedAmount ||
                transaction.currency !== "NGN"
            ) {
                if (
                    transaction.status === "failed" ||
                    transaction.status === "abandoned"
                ) {
                    db.prepare(`
                        UPDATE bookings
                        SET payment_status = 'failed'
                        WHERE id = ?
                        AND payment_status = 'pending'
                    `).run(booking.id);
                }

                return res.status(400).json({
                    success: false,
                    message: "Payment was not successful or could not be verified."
                });
            }

            // Finalize payment and reduce available tickets
            const finalizePayment = db.transaction(() => {
                const currentBooking = db.prepare(`
                    SELECT *
                    FROM bookings
                    WHERE id = ?
                `).get(booking.id);

                if (currentBooking.payment_status === "paid") {
                    return true;
                }

                if (currentBooking.payment_status !== "pending") {
                    return false;
                }

                const event = db.prepare(`
                    SELECT *
                    FROM events
                    WHERE id = ?
                `).get(booking.event_id);

                if (!event || event.quantity < booking.quantity) {
                    return false;
                }

                db.prepare(`
                    UPDATE bookings
                    SET
                        payment_status = 'paid',
                        paid_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                    AND payment_status = 'pending'
                `).run(booking.id);

                db.prepare(`
                    UPDATE events
                    SET quantity = quantity - ?
                    WHERE id = ?
                `).run(booking.quantity, booking.event_id);

                return true;
            });

            const paymentConfirmed = finalizePayment();

            if (!paymentConfirmed) {
                return res.status(409).json({
                    success: false,
                    message: "Payment was received, but ticket availability needs manual review. Please contact support."
                });
            }

            res.json({
                success: true,
                message: "Payment verified successfully!",
                bookingReference: booking.booking_reference,
                amountPaid: transaction.amount,
                currency: transaction.currency
            });

        } catch (error) {
            console.error("Paystack verification error:", error);

            res.status(500).json({
                success: false,
                message: error.message ||
                    "Unable to verify payment right now."
            });
        }
    }
);


// =====================================
// START SERVER
// =====================================

app.listen(PORT, () => {
    console.log(
        `D Events server is running at http://localhost:${PORT}`
    );
});