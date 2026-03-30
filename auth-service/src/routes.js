const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { pool } = require('./db');
const { authenticate, requireRole, requireInternalKey } = require('./middleware');

const router = express.Router();

// ── helpers ──────────────────────────────────────────────────────────
const signAccess = (payload) =>
  jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '15m' });

const signRefresh = (payload) =>
  jwt.sign(payload, process.env.JWT_REFRESH_SECRET, { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' });

// Which roles each actor is allowed to register
// system_admin can create anyone
// hospital_admin can add ambulance_drivers (their own staff)
// police_admin can add police officers (no separate role yet — they manage station users)
// fire_admin can add fire staff
// Others cannot register users
const CAN_REGISTER = {
  system_admin:    ['system_admin', 'hospital_admin', 'police_admin', 'fire_admin', 'ambulance_driver'],
  hospital_admin:  ['ambulance_driver'],
  police_admin:    [],   // Police officers don't need system login per spec; admin manages station info
  fire_admin:      [],   // Same for fire
};

// GET /auth/check-setup
router.get('/check-setup', async (req, res) => {
  try {
    const result = await pool.query('SELECT COUNT(*) FROM users');
    const count = parseInt(result.rows[0].count);
    res.json({ needsSetup: count === 0 });
  } catch (err) {
    res.json({ needsSetup: false });
  }
});

// POST /auth/register — protected; caller must be authenticated except for very first user
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, role, station_id } = req.body;
    if (!name || !email || !password || !role)
      return res.status(400).json({ error: 'name, email, password and role are required' });

    const validRoles = ['system_admin', 'hospital_admin', 'police_admin', 'fire_admin', 'ambulance_driver'];
    if (!validRoles.includes(role))
      return res.status(400).json({ error: `role must be one of: ${validRoles.join(', ')}` });

    // If users already exist, require authentication + role permission
    const countRes = await pool.query('SELECT COUNT(*) FROM users');
    const userCount = parseInt(countRes.rows[0].count);

    if (userCount > 0) {
      // Must be authenticated
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer '))
        return res.status(401).json({ error: 'Authentication required to register users' });

      const token = authHeader.split(' ')[1];
      let caller;
      try {
        caller = jwt.verify(token, process.env.JWT_SECRET);
      } catch {
        return res.status(401).json({ error: 'Invalid or expired token' });
      }

      const allowed = CAN_REGISTER[caller.role] || [];
      if (!allowed.includes(role)) {
        return res.status(403).json({
          error: `Your role (${caller.role}) cannot register a user with role: ${role}`,
        });
      }
    }

    const exists = await pool.query('SELECT user_id FROM users WHERE email = $1', [email]);
    if (exists.rows.length) return res.status(409).json({ error: 'Email already registered' });

    const password_hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, role, station_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING user_id, name, email, role, station_id, created_at`,
      [name, email, password_hash, role, station_id || null]
    );
    res.status(201).json({ message: 'User registered successfully', user: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ error: 'email and password are required' });

    const result = await pool.query('SELECT * FROM users WHERE email = $1 AND is_active = true', [email]);
    if (!result.rows.length) return res.status(401).json({ error: 'Invalid credentials' });

    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    const payload = { user_id: user.user_id, email: user.email, role: user.role, station_id: user.station_id };
    const accessToken = signAccess(payload);
    const refreshToken = signRefresh({ user_id: user.user_id });

    const refreshHash = await bcrypt.hash(refreshToken, 10);
    await pool.query('UPDATE users SET refresh_token_hash=$1, updated_at=NOW() WHERE user_id=$2', [refreshHash, user.user_id]);

    res.json({ accessToken, refreshToken, user: { user_id: user.user_id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/refresh-token
router.post('/refresh-token', async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return res.status(400).json({ error: 'refreshToken required' });

    let decoded;
    try { decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET); }
    catch { return res.status(401).json({ error: 'Invalid or expired refresh token' }); }

    const result = await pool.query('SELECT * FROM users WHERE user_id=$1 AND is_active=true', [decoded.user_id]);
    if (!result.rows.length) return res.status(401).json({ error: 'User not found' });

    const user = result.rows[0];
    if (!user.refresh_token_hash) return res.status(401).json({ error: 'No active session' });

    const valid = await bcrypt.compare(refreshToken, user.refresh_token_hash);
    if (!valid) return res.status(401).json({ error: 'Refresh token mismatch' });

    const payload = { user_id: user.user_id, email: user.email, role: user.role, station_id: user.station_id };
    const newAccessToken = signAccess(payload);
    const newRefreshToken = signRefresh({ user_id: user.user_id });
    const refreshHash = await bcrypt.hash(newRefreshToken, 10);
    await pool.query('UPDATE users SET refresh_token_hash=$1, updated_at=NOW() WHERE user_id=$2', [refreshHash, user.user_id]);

    res.json({ accessToken: newAccessToken, refreshToken: newRefreshToken });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/logout
router.post('/logout', authenticate, async (req, res) => {
  try {
    await pool.query('UPDATE users SET refresh_token_hash=NULL, updated_at=NOW() WHERE user_id=$1', [req.user.user_id]);
    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /auth/profile
router.get('/profile', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT user_id, name, email, role, station_id, created_at FROM users WHERE user_id=$1', [req.user.user_id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'User not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /auth/profile
router.put('/profile', authenticate, async (req, res) => {
  try {
    const { name } = req.body;
    const result = await pool.query(
      'UPDATE users SET name=$1, updated_at=NOW() WHERE user_id=$2 RETURNING user_id, name, email, role',
      [name, req.user.user_id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /auth/users
// system_admin: all users
// hospital_admin: ambulance_drivers only
// police_admin/fire_admin: no user listing (they manage station info, not system users)
router.get('/users', authenticate, requireRole('system_admin', 'hospital_admin'), async (req, res) => {
  try {
    let query = 'SELECT user_id, name, email, role, station_id, is_active, created_at FROM users WHERE 1=1';
    const params = [];

    if (req.user.role === 'hospital_admin') {
      params.push('ambulance_driver');
      query += ` AND role = $${params.length}`;
      if (req.user.station_id) {
        params.push(req.user.station_id);
        query += ` AND station_id = $${params.length}`;
      }
    }

    query += ' ORDER BY created_at DESC';
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /auth/users/:id
router.delete('/users/:id', authenticate, requireRole('system_admin', 'hospital_admin'), async (req, res) => {
  try {
    // hospital_admin can only deactivate ambulance_drivers at their station
    if (req.user.role === 'hospital_admin') {
      const target = await pool.query('SELECT role, station_id FROM users WHERE user_id=$1', [req.params.id]);
      if (!target.rows.length) return res.status(404).json({ error: 'User not found' });
      if (target.rows[0].role !== 'ambulance_driver') return res.status(403).json({ error: 'Hospital admins can only deactivate ambulance drivers' });
    }
    await pool.query('UPDATE users SET is_active=false, updated_at=NOW() WHERE user_id=$1', [req.params.id]);
    res.json({ message: 'User deactivated' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/validate-token  (inter-service)
router.post('/validate-token', requireInternalKey, (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'token required' });
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    res.json({ valid: true, user: decoded });
  } catch {
    res.status(401).json({ valid: false, error: 'Invalid or expired token' });
  }
});

module.exports = router;
