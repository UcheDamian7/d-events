const express = require('express');
const path = require('path');
const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const connectPgSimple = require('connect-pg-simple');
const { Pool, types } = require('pg');
const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === 'production';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is missing. Add your Supabase PostgreSQL connection string.');
if (!process.env.SESSION_SECRET) throw new Error('SESSION_SECRET is missing. Add it to your environment variables.');

types.setTypeParser(20, value => Number(value));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false },
  max: isProduction ? 5 : 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  allowExitOnIdle: !isProduction
});

pool.on('error', err => console.error('Unexpected PostgreSQL pool error:', err));

// Add approval status to existing Supabase events.
// Existing events receive 'approved'; new events will be 'pending'.

// =====================================
// EVENT DATABASE COLUMN SETUP
// =====================================

const eventApprovalSetup = (async () => {

    await pool.query(`
        ALTER TABLE events
        ADD COLUMN IF NOT EXISTS approval_status
        TEXT NOT NULL DEFAULT 'approved'
    `);

    await pool.query(`
        ALTER TABLE events
        ADD COLUMN IF NOT EXISTS organizer_phone TEXT
    `);

    await pool.query(`
        ALTER TABLE events
        ADD COLUMN IF NOT EXISTS organizer_email TEXT
    `);

})();

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || `http://localhost:${PORT}/auth/google/callback`;

const googleOAuthClient = new OAuth2Client(
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI
);

const PgSession = connectPgSimple(session);

app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

app.use(session({
  store: new PgSession({
    pool,
    tableName: 'user_sessions',
    createTableIfMissing: true,
    pruneSessionInterval: 15 * 60
  }),
  name: 'dEventsSession',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000
  }
}));

app.use(express.static(path.join(__dirname, 'public')));

// Ensure the approval column exists before API routes access it.
app.use((req, res, next) => {
  eventApprovalSetup.then(() => next()).catch(next);
});

const asyncRoute = handler => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

const requireLogin = (req, res, next) => {
  if (!req.session.user) {
    return res.status(401).json({
      success: false,
      message: 'Please log in to continue.'
    });
  }
  next();
};

const requireAdmin = asyncRoute(async (req, res, next) => {
  if (!req.session.user) {
    return res.status(401).json({
      success: false,
      message: 'Please log in to continue.'
    });
  }

  const result = await pool.query(
    'SELECT role, account_status FROM users WHERE id = $1',
    [req.session.user.id]
  );

  if (
    !result.rows[0] ||
    result.rows[0].role !== 'admin' ||
    result.rows[0].account_status === 'suspended'
  ) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Administrator privileges required.'
    });
  }

  next();
});

function createUserSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate(err => {
      if (err) return reject(err);

      req.session.user = {
        id: Number(user.id),
        name: user.name,
        email: user.email
      };

      req.session.save(saveErr =>
        saveErr ? reject(saveErr) : resolve()
      );
    });
  });
}

function getPaystackSecretKey() {
  const key = process.env.PAYSTACK_SECRET_KEY;

  if (!key || !/^sk_(test|live)_/.test(key)) {
    throw new Error('A valid Paystack secret key is missing from environment variables.');
  }

  return key;
}

function bookingRef() {
  return `DE-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

async function withTransaction(work) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const value = await work(client);
    await client.query('COMMIT');
    return value;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Keep the configured administrator role synchronized with ADMIN_EMAIL.
(async () => {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();

  if (adminEmail) {
    await pool.query(
      "UPDATE users SET role = 'admin' WHERE LOWER(email) = $1",
      [adminEmail]
    );
  }
})().catch(err => console.error('Admin account setup error:', err.message));

app.get('/api/status', (req, res) =>
  res.json({
    success: true,
    message: 'D Events server is running successfully!'
  })
);

app.get('/api/admin/check', requireAdmin, (req, res) =>
  res.json({
    success: true,
    message: 'Administrator access verified!'
  })
);

// Google OAuth
app.get('/auth/google', (req, res) => {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    return res.status(500).send('Google login is not configured.');
  }

  const state = crypto.randomBytes(32).toString('hex');
  req.session.googleOAuthState = state;

  req.session.save(err => {
    if (err) return res.status(500).send('Unable to start Google login.');

    res.redirect(
      googleOAuthClient.generateAuthUrl({
        access_type: 'online',
        scope: ['openid', 'email', 'profile'],
        state,
        prompt: 'select_account'
      })
    );
  });
});

app.get('/auth/google/callback', asyncRoute(async (req, res) => {
  const { code, state, error } = req.query;

  if (error) return res.redirect('/index.html?google_login=cancelled');

  if (
    !code ||
    !state ||
    !req.session.googleOAuthState ||
    state !== req.session.googleOAuthState
  ) {
    return res.status(400).send('Invalid Google login request.');
  }

  delete req.session.googleOAuthState;

  const { tokens } = await googleOAuthClient.getToken(code);

  if (!tokens.id_token) {
    return res.status(400).send('Google did not return a valid ID token.');
  }

  const ticket = await googleOAuthClient.verifyIdToken({
    idToken: tokens.id_token,
    audience: GOOGLE_CLIENT_ID
  });

  const g = ticket.getPayload();

  if (!g || !g.sub || !g.email || g.email_verified !== true) {
    return res.status(400).send('Google account verification failed.');
  }

  const googleId = g.sub;
  const email = g.email.toLowerCase();
  const name = g.name || g.email.split('@')[0];

  let result = await pool.query(
    'SELECT * FROM users WHERE google_id = $1',
    [googleId]
  );

  let user = result.rows[0];

  if (!user) {
    result = await pool.query(
      'SELECT * FROM users WHERE email = $1',
      [email]
    );

    const existing = result.rows[0];

    if (existing) {
      if (existing.google_id && existing.google_id !== googleId) {
        return res.status(409).send('This account is already linked to another Google account.');
      }

      await pool.query(
        'UPDATE users SET google_id = $1 WHERE id = $2',
        [googleId, existing.id]
      );

      user = { ...existing, google_id: googleId };
    } else {
      const randomPassword = await bcrypt.hash(
        crypto.randomBytes(48).toString('hex'),
        12
      );

      const inserted = await pool.query(
        'INSERT INTO users (name,email,password,google_id) VALUES ($1,$2,$3,$4) RETURNING *',
        [name, email, randomPassword, googleId]
      );

      user = inserted.rows[0];
    }
  }

  if (user.account_status === 'suspended') {
    return res.redirect('/index.html?google_login=suspended');
  }

  await createUserSession(req, user);
  res.redirect('/index.html');
}));

// Authentication
app.post('/api/register', asyncRoute(async (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({
      success: false,
      message: 'Please fill in all required fields.'
    });
  }

  const cleanName = String(name).trim();
  const cleanEmail = String(email).trim().toLowerCase();

  if (cleanName.length < 2 || cleanName.length > 80) {
    return res.status(400).json({
      success: false,
      message: 'Your name must be between 2 and 80 characters.'
    });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({
      success: false,
      message: 'Please enter a valid email address.'
    });
  }

  if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
    return res.status(400).json({
      success: false,
      message: 'Your password must be between 8 and 72 characters.'
    });
  }

  const exists = await pool.query(
    'SELECT id FROM users WHERE email = $1',
    [cleanEmail]
  );

  if (exists.rowCount) {
    return res.status(409).json({
      success: false,
      message: 'An account with this email already exists.'
    });
  }

  const hash = await bcrypt.hash(password, 12);

  const inserted = await pool.query(
    'INSERT INTO users (name,email,password) VALUES ($1,$2,$3) RETURNING id,name,email',
    [cleanName, cleanEmail, hash]
  );

  const user = inserted.rows[0];

  await createUserSession(req, user);

  res.status(201).json({
    success: true,
    message: 'Your account has been created successfully!',
    user
  });
}));

app.post('/api/login', asyncRoute(async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({
      success: false,
      message: 'Please enter your email and password.'
    });
  }

  const result = await pool.query(
    'SELECT * FROM users WHERE email = $1',
    [String(email).trim().toLowerCase()]
  );

  const user = result.rows[0];

  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({
      success: false,
      message: 'Invalid email or password.'
    });
  }

  if (user.account_status === 'suspended') {
    return res.status(403).json({
      success: false,
      message: 'Your account has been suspended. Please contact the administrator.'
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
    message: 'Login successful!',
    user: loggedInUser
  });
}));

app.get('/api/me', (req, res) =>
  req.session.user
    ? res.json({ success: true, user: req.session.user })
    : res.status(401).json({ success: false, message: 'You are not logged in.' })
);

app.post('/api/logout', (req, res) => {
  req.session.destroy(err => {
    if (err) {
      return res.status(500).json({
        success: false,
        message: 'Unable to log out.'
      });
    }

    res.clearCookie('dEventsSession', {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax'
    });

    res.json({
      success: true,
      message: 'You have logged out successfully.'
    });
  });
});

// Admin overview and activity
app.get('/api/admin/overview', requireAdmin, asyncRoute(async (req, res) => {
  const [u, e, b, r] = await Promise.all([
    pool.query('SELECT COUNT(*)::int AS total FROM users'),
    pool.query('SELECT COUNT(*)::int AS total FROM events'),
    pool.query('SELECT COUNT(*)::int AS total FROM bookings'),
    pool.query("SELECT COALESCE(SUM(total_amount),0) AS total FROM bookings WHERE payment_status='paid'")
  ]);

  res.json({
    success: true,
    statistics: {
      totalUsers: u.rows[0].total,
      totalEvents: e.rows[0].total,
      totalBookings: b.rows[0].total,
      totalRevenue: Number(r.rows[0].total)
    }
  });
}));

app.get('/api/admin/activity', requireAdmin, asyncRoute(async (req, res) => {
  const q = `SELECT * FROM (
    SELECT 'registration' AS activity_type,'New user registration' AS activity,name AS person,email AS details,created_at AS activity_date,'Completed' AS status FROM users
    UNION ALL SELECT 'event','New event published',u.name,e.name,e.created_at,'Published' FROM events e LEFT JOIN users u ON u.id=e.organizer_id
    UNION ALL SELECT 'booking','Ticket booking',u.name,e.name,b.created_at,UPPER(b.payment_status) FROM bookings b LEFT JOIN users u ON u.id=b.user_id LEFT JOIN events e ON e.id=b.event_id
    UNION ALL SELECT 'payment','Payment received',u.name,e.name,b.paid_at,'Successful' FROM bookings b LEFT JOIN users u ON u.id=b.user_id LEFT JOIN events e ON e.id=b.event_id WHERE b.payment_status='paid' AND b.paid_at IS NOT NULL
  ) a ORDER BY activity_date DESC NULLS LAST LIMIT 15`;

  const result = await pool.query(q);
  res.json({ success: true, activities: result.rows });
}));

app.get('/api/admin/users', requireAdmin, asyncRoute(async (req, res) => {
  const s = `%${String(req.query.search || '').trim()}%`;

  const r = await pool.query(
    `SELECT u.id,u.name,u.email,u.role,u.account_status,u.created_at,
    COUNT(b.id)::int AS total_bookings
    FROM users u
    LEFT JOIN bookings b ON b.user_id=u.id
    WHERE u.name ILIKE $1 OR u.email ILIKE $1
    GROUP BY u.id ORDER BY u.created_at DESC`,
    [s]
  );

  res.json({ success: true, users: r.rows });
}));

app.get('/api/admin/users/:id', requireAdmin, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid user ID.' });
  }

  const u = await pool.query(
    'SELECT id,name,email,role,account_status,created_at FROM users WHERE id=$1',
    [id]
  );

  if (!u.rowCount) {
    return res.status(404).json({ success: false, message: 'User not found.' });
  }

  const b = await pool.query(
    `SELECT b.id,b.booking_reference,b.quantity,b.unit_price,b.total_amount,
    b.payment_status,b.created_at,b.paid_at,e.name AS event_name
    FROM bookings b
    LEFT JOIN events e ON e.id=b.event_id
    WHERE b.user_id=$1 ORDER BY b.created_at DESC`,
    [id]
  );

  res.json({
    success: true,
    user: u.rows[0],
    bookings: b.rows,
    totalBookings: b.rowCount
  });
}));

app.patch('/api/admin/users/:id/status', requireAdmin, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const status = req.body.account_status;

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid user ID.' });
  }

  if (!['active', 'suspended'].includes(status)) {
    return res.status(400).json({ success: false, message: 'Invalid account status.' });
  }

  const u = await pool.query('SELECT id,role FROM users WHERE id=$1', [id]);

  if (!u.rowCount) {
    return res.status(404).json({ success: false, message: 'User not found.' });
  }

  if (u.rows[0].role === 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Administrator accounts cannot be suspended.'
    });
  }

  await pool.query(
    'UPDATE users SET account_status=$1 WHERE id=$2',
    [status, id]
  );

  res.json({ success: true, message: `Account ${status} successfully.` });
}));

app.get('/api/admin/events', requireAdmin, asyncRoute(async (req, res) => {
  const s = `%${String(req.query.search || '').trim()}%`;

  const r = await pool.query(
    `SELECT e.id,e.name,e.category,e.date,e.time,e.location,e.price,e.quantity,
    e.approval_status,e.created_at,u.name AS organizer_name,
    COALESCE(SUM(CASE WHEN b.payment_status='paid' THEN b.quantity ELSE 0 END),0)::int AS tickets_sold
    FROM events e
    LEFT JOIN users u ON u.id=e.organizer_id
    LEFT JOIN bookings b ON b.event_id=e.id
    WHERE e.name ILIKE $1 OR u.name ILIKE $1
    GROUP BY e.id,u.name ORDER BY e.created_at DESC`,
    [s]
  );

  res.json({ success: true, events: r.rows });
}));

// Admin event approval and rejection.
// Events with existing bookings cannot be rejected.
app.patch('/api/admin/events/:id/approval', requireAdmin, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const status = req.body.approval_status;

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid event ID.' });
  }

  if (!['approved', 'rejected'].includes(status)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid event approval status.'
    });
  }

  const result = await withTransaction(async c => {
    const event = await c.query(
      'SELECT id,name,approval_status FROM events WHERE id=$1 FOR UPDATE',
      [id]
    );

    if (!event.rowCount) return { missing: true };

    if (status === 'rejected') {
      const bookings = await c.query(
        'SELECT COUNT(*)::int AS total FROM bookings WHERE event_id=$1',
        [id]
      );

      if (bookings.rows[0].total > 0) return { hasBookings: true };
    }

    await c.query(
      'UPDATE events SET approval_status=$1 WHERE id=$2',
      [status, id]
    );

    return { name: event.rows[0].name };
  });

  if (result.missing) {
    return res.status(404).json({ success: false, message: 'Event not found.' });
  }

  if (result.hasBookings) {
    return res.status(409).json({
      success: false,
      message: 'This event has existing bookings and cannot be rejected. Existing booking and payment records have been protected.'
    });
  }

  res.json({
    success: true,
    message: `"${result.name}" has been ${status} successfully.`
  });
}));

async function adminDeleteEvent(id) {
  return withTransaction(async c => {
    const e = await c.query(
      'SELECT id,name FROM events WHERE id=$1 FOR UPDATE',
      [id]
    );

    if (!e.rowCount) return { missing: true };

    const paid = await c.query(
      "SELECT COUNT(*)::int AS total FROM bookings WHERE event_id=$1 AND payment_status='paid'",
      [id]
    );

    if (paid.rows[0].total > 0) return { paid: true };

    await c.query('DELETE FROM bookings WHERE event_id=$1', [id]);
    await c.query('DELETE FROM events WHERE id=$1', [id]);

    return { name: e.rows[0].name };
  });
}

app.delete('/api/admin/events/:id', requireAdmin, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid event ID.' });
  }

  const out = await adminDeleteEvent(id);

  if (out.missing) {
    return res.status(404).json({ success: false, message: 'Event not found.' });
  }

  if (out.paid) {
    return res.status(409).json({
      success: false,
      message: 'This event has paid bookings and cannot be permanently deleted. Consider suspending it instead.'
    });
  }

  res.json({
    success: true,
    message: `"${out.name}" has been deleted successfully.`
  });
}));

app.get('/api/admin/bookings', requireAdmin, asyncRoute(async (req, res) => {
  const s = `%${String(req.query.search || '').trim()}%`;

  const r = await pool.query(
    `SELECT b.id,b.booking_reference,b.quantity,b.unit_price,b.total_amount,
    b.payment_status,b.payment_reference,b.created_at,b.paid_at,
    u.name AS buyer_name,u.email AS buyer_email,e.name AS event_name
    FROM bookings b
    LEFT JOIN users u ON u.id=b.user_id
    LEFT JOIN events e ON e.id=b.event_id
    WHERE b.booking_reference ILIKE $1 OR u.name ILIKE $1 OR u.email ILIKE $1 OR e.name ILIKE $1
    ORDER BY b.created_at DESC`,
    [s]
  );

  res.json({ success: true, bookings: r.rows });
}));

app.get('/api/admin/payments', requireAdmin, asyncRoute(async (req, res) => {
  const s = `%${String(req.query.search || '').trim()}%`;

  const r = await pool.query(
    `SELECT b.id,b.booking_reference,b.payment_reference,b.total_amount,
    b.payment_status,b.created_at,b.paid_at,u.name AS buyer_name,
    u.email AS buyer_email,e.name AS event_name
    FROM bookings b
    LEFT JOIN users u ON u.id=b.user_id
    LEFT JOIN events e ON e.id=b.event_id
    WHERE b.booking_reference ILIKE $1 OR COALESCE(b.payment_reference,'') ILIKE $1
    OR u.name ILIKE $1 OR u.email ILIKE $1 OR e.name ILIKE $1
    ORDER BY b.created_at DESC`,
    [s]
  );

  res.json({ success: true, payments: r.rows });
}));

app.get('/api/admin/analytics', requireAdmin, asyncRoute(async (req, res) => {
  const overall = await pool.query(
    "SELECT COALESCE(SUM(total_amount),0) AS total_revenue,COALESCE(SUM(quantity),0)::int AS tickets_sold,COUNT(id)::int AS completed_bookings FROM bookings WHERE payment_status='paid'"
  );

  const monthly = await pool.query(
    `SELECT TO_CHAR(paid_at::timestamp,'YYYY-MM') AS month,
    COALESCE(SUM(total_amount),0) AS revenue,
    COALESCE(SUM(quantity),0)::int AS tickets_sold
    FROM bookings
    WHERE payment_status='paid' AND paid_at IS NOT NULL
    AND paid_at::timestamp >= date_trunc('month',CURRENT_DATE)-INTERVAL '5 months'
    GROUP BY TO_CHAR(paid_at::timestamp,'YYYY-MM')
    ORDER BY month ASC`
  );

  const top = await pool.query(
    `SELECT e.id,e.name,e.category,
    COALESCE(SUM(b.quantity),0)::int AS tickets_sold,
    COALESCE(SUM(b.total_amount),0) AS revenue
    FROM events e
    LEFT JOIN bookings b ON b.event_id=e.id AND b.payment_status='paid'
    GROUP BY e.id ORDER BY revenue DESC,tickets_sold DESC LIMIT 10`
  );

  const o = overall.rows[0];

  res.json({
    success: true,
    analytics: {
      totalRevenue: Number(o.total_revenue),
      ticketsSold: o.tickets_sold,
      completedBookings: o.completed_bookings,
      monthlyRevenue: monthly.rows,
      topEvents: top.rows
    }
  });
}));
// Events
// =====================================
// CREATE NEW EVENT
// =====================================

app.post('/api/events', requireLogin, asyncRoute(async (req, res) => {

    const {
        name,
        category,
        description,
        date,
        time,
        location,
        organizerPhone,
        organizerEmail,
        price,
        quantity,
        image
    } = req.body;

    if (
        !name ||
        !category ||
        !description ||
        !date ||
        !location ||
        !organizerPhone ||
        !organizerEmail ||
        price === undefined ||
        quantity === undefined ||
        !image
    ) {
        return res.status(400).json({
            success: false,
            message: 'Please complete all event and organiser information.'
        });
    }

    const p = Number(price);
    const q = Number(quantity);

    if (
        !Number.isFinite(p) ||
        p < 0 ||
        !Number.isInteger(q) ||
        q < 1
    ) {
        return res.status(400).json({
            success: false,
            message: 'Please enter a valid ticket price and quantity.'
        });
    }

    if (typeof image !== 'string' || !image.startsWith('data:image/')) {
        return res.status(400).json({
            success: false,
            message: 'Please provide a valid event image.'
        });
    }

    const phone = String(organizerPhone).trim();
    const email = String(organizerEmail).trim().toLowerCase();

    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return res.status(400).json({
            success: false,
            message: 'Please provide a valid organiser email address.'
        });
    }

    const result = await pool.query(`
        INSERT INTO events (
            organizer_id,
            name,
            category,
            description,
            date,
            time,
            location,
            organizer_phone,
            organizer_email,
            price,
            quantity,
            image,
            approval_status
        )
        VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'pending'
        )
        RETURNING id
    `, [
        req.session.user.id,
        name.trim(),
        category,
        description.trim(),
        date,
        time || '',
        location.trim(),
        phone,
        email,
        p,
        q,
        image
    ]);

    res.status(201).json({
        success: true,
        message: 'Your event has been submitted for administrator approval.',
        eventId: result.rows[0].id
    });

}));

// Public visitors can only see approved events.
app.get('/api/events', asyncRoute(async (req, res) => {
  const r = await pool.query(
    "SELECT * FROM events WHERE approval_status='approved' ORDER BY created_at DESC"
  );

  res.json({ success: true, events: r.rows });
}));

// Organizers can still see all their own events, including pending ones.
app.get('/api/my-events', requireLogin, asyncRoute(async (req, res) => {
  const r = await pool.query(
    'SELECT * FROM events WHERE organizer_id=$1 ORDER BY created_at DESC',
    [req.session.user.id]
  );

  res.json({ success: true, events: r.rows });
}));
// =====================================
// UPDATE EXISTING EVENT
// =====================================

app.put('/api/events/:id', requireLogin, asyncRoute(async (req, res) => {

    const id = Number(req.params.id);

    const {
        name,
        category,
        description,
        date,
        time,
        location,
        price,
        quantity,
        image,
        organizerPhone,
        organizerEmail
    } = req.body;

    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
            success: false,
            message: 'Invalid event ID.'
        });
    }

    if (
        !name || !category || !description || !date ||
        !location || price === undefined || quantity === undefined
    ) {
        return res.status(400).json({
            success: false,
            message: 'Please complete all required event information.'
        });
    }

    const found = await pool.query(
        'SELECT * FROM events WHERE id=$1 AND organizer_id=$2',
        [id, req.session.user.id]
    );

    if (!found.rowCount) {
        return res.status(404).json({
            success: false,
            message: 'Event not found or you do not have permission to edit it.'
        });
    }

    const p = Number(price);
    const q = Number(quantity);
    const img = image || found.rows[0].image;

    if (!Number.isFinite(p) || p < 0 || !Number.isInteger(q) || q < 0) {
        return res.status(400).json({
            success: false,
            message: 'Please enter a valid ticket price and quantity.'
        });
    }

    if (typeof img !== 'string' || !img.startsWith('data:image/')) {
        return res.status(400).json({
            success: false,
            message: 'Please provide a valid event image.'
        });
    }

    // Preserve existing contact details if an older edit form
    // does not submit the new organiser fields.
    const finalOrganizerPhone =
        organizerPhone !== undefined
            ? String(organizerPhone).trim()
            : (found.rows[0].organizer_phone || '');

    const finalOrganizerEmail =
        organizerEmail !== undefined
            ? String(organizerEmail).trim().toLowerCase()
            : (found.rows[0].organizer_email || '');

    if (
        finalOrganizerEmail &&
        !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(finalOrganizerEmail)
    ) {
        return res.status(400).json({
            success: false,
            message: 'Please provide a valid organiser email address.'
        });
    }

    await pool.query(
        `UPDATE events
        SET
            name=$1,
            category=$2,
            description=$3,
            date=$4,
            time=$5,
            location=$6,
            price=$7,
            quantity=$8,
            image=$9,
            organizer_phone=$10,
            organizer_email=$11
        WHERE id=$12 AND organizer_id=$13`,
        [
            name.trim(),
            category,
            description.trim(),
            date,
            time || '',
            location.trim(),
            p,
            q,
            img,
            finalOrganizerPhone,
            finalOrganizerEmail,
            id,
            req.session.user.id
        ]
    );

    res.json({
        success: true,
        message: 'Your event has been updated successfully!'
    });

}));
app.delete('/api/events/:id', requireLogin, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid event ID.' });
  }

  const result = await withTransaction(async c => {
    const e = await c.query(
      'SELECT * FROM events WHERE id=$1 AND organizer_id=$2 FOR UPDATE',
      [id, req.session.user.id]
    );

    if (!e.rowCount) return { missing: true };

    const paid = await c.query(
      "SELECT COUNT(*)::int AS total FROM bookings WHERE event_id=$1 AND payment_status='paid'",
      [id]
    );

    if (paid.rows[0].total) return { paid: true };

    await c.query('DELETE FROM bookings WHERE event_id=$1', [id]);
    await c.query(
      'DELETE FROM events WHERE id=$1 AND organizer_id=$2',
      [id, req.session.user.id]
    );

    return { ok: true };
  });

  if (result.missing) {
    return res.status(404).json({
      success: false,
      message: 'Event not found or you do not have permission to delete it.'
    });
  }

  if (result.paid) {
    return res.status(409).json({
      success: false,
      message: 'This event has paid bookings and cannot be deleted.'
    });
  }

  res.json({
    success: true,
    message: 'Your event has been deleted successfully!'
  });
}));

// Ticket bookings
app.post('/api/bookings', requireLogin, asyncRoute(async (req, res) => {
  const eventId = Number(req.body.eventId);
  const quantity = Number(req.body.quantity);

  if (
    !Number.isInteger(eventId) || eventId <= 0 ||
    !Number.isInteger(quantity) || quantity <= 0
  ) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a valid event and ticket quantity.'
    });
  }

  const ref = bookingRef();

  const booking = await withTransaction(async c => {
    const e = await c.query(
      'SELECT * FROM events WHERE id=$1 FOR UPDATE',
      [eventId]
    );

    if (!e.rowCount) return { notFound: true };

    const event = e.rows[0];

    if (event.approval_status !== 'approved') return { notApproved: true };
    if (quantity > event.quantity) return { unavailable: true };

    const price = Number(event.price);
    const total = price * quantity;

    if (!Number.isFinite(price) || price < 0 || !Number.isFinite(total)) {
      return { invalid: true };
    }

    const status = total === 0 ? 'paid' : 'pending';

    const b = await c.query(
      `INSERT INTO bookings(
        booking_reference,event_id,user_id,quantity,
        unit_price,total_amount,payment_status,paid_at
      )
      VALUES($1,$2,$3,$4,$5,$6,$7,
      CASE WHEN $7='paid' THEN CURRENT_TIMESTAMP::text ELSE NULL END)
      RETURNING id`,
      [
        ref,
        eventId,
        req.session.user.id,
        quantity,
        price,
        total,
        status
      ]
    );

    if (status === 'paid') {
      await c.query(
        'UPDATE events SET quantity=quantity-$1 WHERE id=$2',
        [quantity, eventId]
      );
    }

    return {
      id: b.rows[0].id,
      price,
      total,
      status
    };
  });

  if (booking.notFound) {
    return res.status(404).json({ success: false, message: 'Event not found.' });
  }

  if (booking.notApproved) {
    return res.status(403).json({
      success: false,
      message: 'This event is not currently available for booking.'
    });
  }

  if (booking.unavailable) {
    return res.status(409).json({
      success: false,
      message: 'Not enough tickets are available.'
    });
  }

  if (booking.invalid) {
    return res.status(400).json({
      success: false,
      message: 'This event has an invalid ticket price.'
    });
  }

  res.status(201).json({
    success: true,
    message: booking.status === 'paid'
      ? 'Your free ticket booking has been confirmed!'
      : 'Booking created successfully. Payment is pending.',
    booking: {
      id: booking.id,
      bookingReference: ref,
      eventId,
      quantity,
      unitPrice: booking.price,
      totalAmount: booking.total,
      paymentStatus: booking.status
    }
  });
}));

app.get('/api/my-bookings', requireLogin, asyncRoute(async (req, res) => {
  const r = await pool.query(
    `SELECT b.*,e.name AS event_name,e.category AS event_category,
    e.description AS event_description,e.date AS event_date,
    e.time AS event_time,e.location AS event_location,e.image AS event_image,
    u.name AS customer_name,u.email AS customer_email
    FROM bookings b
    JOIN events e ON b.event_id=e.id
    JOIN users u ON b.user_id=u.id
    WHERE b.user_id=$1
    ORDER BY b.created_at DESC`,
    [req.session.user.id]
  );

  res.json({ success: true, bookings: r.rows });
}));

// Paystack
app.post('/api/paystack/initialize', requireLogin, asyncRoute(async (req, res) => {
  const key = getPaystackSecretKey();
  const ref = req.body.bookingReference;

  if (!ref) {
    return res.status(400).json({
      success: false,
      message: 'Booking reference is required.'
    });
  }

  const result = await pool.query(
    'SELECT * FROM bookings WHERE booking_reference=$1 AND user_id=$2',
    [ref, req.session.user.id]
  );

  const b = result.rows[0];

  if (!b) {
    return res.status(404).json({ success: false, message: 'Booking not found.' });
  }

  if (b.payment_status !== 'pending') {
    return res.status(400).json({
      success: false,
      message: 'This booking is not awaiting payment.'
    });
  }

  const amount = Math.round(Number(b.total_amount) * 100);

  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return res.status(400).json({
      success: false,
      message: 'Invalid booking amount.'
    });
  }

  const callback = process.env.PAYSTACK_CALLBACK_URL ||
    `${process.env.APP_URL || `http://localhost:${PORT}`}/payment-callback.html`;

  const response = await fetch('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      email: req.session.user.email,
      amount,
      currency: 'NGN',
      reference: b.booking_reference,
      callback_url: callback,
      metadata: {
        booking_reference: b.booking_reference,
        user_id: req.session.user.id,
        event_id: b.event_id
      }
    })
  });

  const data = await response.json();

  if (!response.ok || !data.status) {
    console.error('Paystack initialization error:', data);

    return res.status(400).json({
      success: false,
      message: data.message || 'Unable to initialize payment.'
    });
  }

  await pool.query(
    'UPDATE bookings SET payment_reference=$1 WHERE id=$2',
    [data.data.reference, b.id]
  );

  res.json({
    success: true,
    message: 'Payment initialized successfully.',
    authorization_url: data.data.authorization_url,
    reference: data.data.reference
  });
}));

app.get('/api/paystack/verify/:reference', requireLogin, asyncRoute(async (req, res) => {
  const key = getPaystackSecretKey();
  const reference = req.params.reference;

  const found = await pool.query(
    'SELECT * FROM bookings WHERE payment_reference=$1 AND user_id=$2',
    [reference, req.session.user.id]
  );

  const booking = found.rows[0];

  if (!booking) {
    return res.status(404).json({
      success: false,
      message: 'Payment booking could not be found.'
    });
  }

  if (booking.payment_status === 'paid') {
    return res.json({
      success: true,
      message: 'This payment has already been confirmed.',
      bookingReference: booking.booking_reference
    });
  }

  if (booking.payment_status !== 'pending') {
    return res.status(400).json({
      success: false,
      message: 'This booking is no longer awaiting payment.'
    });
  }

  const response = await fetch(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
    {
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json'
      }
    }
  );

  const data = await response.json();

  if (!response.ok || !data.status) {
    console.error('Paystack verification error:', data);

    return res.status(400).json({
      success: false,
      message: 'Unable to verify this payment.'
    });
  }

  const tx = data.data;
  const expected = Math.round(Number(booking.total_amount) * 100);

  if (
    tx.status !== 'success' ||
    tx.reference !== reference ||
    Number(tx.amount) !== expected ||
    tx.currency !== 'NGN'
  ) {
    if (['failed', 'abandoned'].includes(tx.status)) {
      await pool.query(
        "UPDATE bookings SET payment_status='failed' WHERE id=$1 AND payment_status='pending'",
        [booking.id]
      );
    }

    return res.status(400).json({
      success: false,
      message: 'Payment was not successful or could not be verified.'
    });
  }

  const finalized = await withTransaction(async c => {
    const b = await c.query(
      'SELECT * FROM bookings WHERE id=$1 FOR UPDATE',
      [booking.id]
    );

    if (!b.rowCount) return false;
    if (b.rows[0].payment_status === 'paid') return true;
    if (b.rows[0].payment_status !== 'pending') return false;

    const e = await c.query(
      'SELECT quantity FROM events WHERE id=$1 FOR UPDATE',
      [booking.event_id]
    );

    if (!e.rowCount || e.rows[0].quantity < booking.quantity) return false;

    await c.query(
      "UPDATE bookings SET payment_status='paid',paid_at=CURRENT_TIMESTAMP::text WHERE id=$1 AND payment_status='pending'",
      [booking.id]
    );

    await c.query(
      'UPDATE events SET quantity=quantity-$1 WHERE id=$2',
      [booking.quantity, booking.event_id]
    );

    return true;
  });

  if (!finalized) {
    return res.status(409).json({
      success: false,
      message: 'Payment was received, but ticket availability needs manual review. Please contact support.'
    });
  }

  res.json({
    success: true,
    message: 'Payment verified successfully!',
    bookingReference: booking.booking_reference,
    amountPaid: tx.amount,
    currency: tx.currency
  });
}));

// Not-found and error handling
app.use('/api', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'API endpoint not found.'
  });
});

app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err);

  if (res.headersSent) return next(err);

  res.status(500).json({
    success: false,
    message: 'An unexpected server error occurred.'
  });
});

// Vercel imports the Express app; local development starts its own HTTP listener.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`D Events server is running at http://localhost:${PORT}`);
  });
}

module.exports = app;