const express = require('express');
const { pool } = require('./db');
const { authenticate, requireRole } = require('./middleware');
const { selectNearestResponder } = require('./dispatch');
const { publish } = require('./rabbitmq');

const router = express.Router();

// ── ROLE DEFINITIONS ─────────────────────────────────────────────────
// Only System Admins log incidents (they receive citizen calls).
// Hospital / Police / Fire Admins and Ambulance Drivers do NOT create incidents.

// ── INCIDENTS ─────────────────────────────────────────────────────────

// POST /incidents — system_admin only (they receive citizen calls)
router.post('/incidents', authenticate, requireRole('system_admin'), async (req, res) => {
  try {
    const { citizen_name, citizen_phone, incident_type, latitude, longitude, notes } = req.body;
    if (!citizen_name || !incident_type || !latitude || !longitude)
      return res.status(400).json({ error: 'citizen_name, incident_type, latitude, longitude are required' });

    // Insert incident
    const incResult = await pool.query(
      `INSERT INTO incidents (citizen_name, citizen_phone, incident_type, latitude, longitude, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [citizen_name, citizen_phone || null, incident_type, latitude, longitude, notes || null, req.user.user_id]
    );
    const incident = incResult.rows[0];

    // Auto-select nearest responder
    const responder = await selectNearestResponder(pool, parseFloat(latitude), parseFloat(longitude), incident_type);

    if (responder) {
      await pool.query('UPDATE responders SET is_available=false WHERE responder_id=$1', [responder.responder_id]);
      const updResult = await pool.query(
        `UPDATE incidents
         SET assigned_unit_id=$1, assigned_unit_type=$2, status='dispatched', dispatched_at=NOW()
         WHERE incident_id=$3 RETURNING *`,
        [responder.responder_id, responder.type, incident.incident_id]
      );
      const updated = updResult.rows[0];
      publish('incident.created', { incident_id: updated.incident_id, incident_type: updated.incident_type, latitude: updated.latitude, longitude: updated.longitude, status: updated.status, created_by: updated.created_by });
      publish('unit.dispatched', { incident_id: updated.incident_id, assigned_unit_id: responder.responder_id, assigned_unit_type: responder.type, distance_km: responder.distance_km });
      return res.status(201).json({ incident: updated, responder });
    }

    publish('incident.created', { incident_id: incident.incident_id, incident_type: incident.incident_type, latitude: incident.latitude, longitude: incident.longitude, status: incident.status, created_by: incident.created_by });
    res.status(201).json({ incident, responder: null, warning: 'No available responder found' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /incidents — role-scoped:
//   system_admin: all incidents
//   hospital_admin: medical only (to monitor ambulance deployment)
//   police_admin: crime only
//   fire_admin: fire only
//   ambulance_driver: only incident assigned to them (via assigned_unit_id linked to their vehicle)
router.get('/incidents', authenticate, async (req, res) => {
  try {
    const { status } = req.query;
    let query = `SELECT i.*, r.name AS responder_name, r.type AS responder_type
                 FROM incidents i LEFT JOIN responders r ON i.assigned_unit_id = r.responder_id
                 WHERE 1=1`;
    const params = [];

    if (req.user.role === 'hospital_admin') {
      params.push('medical'); query += ` AND i.incident_type = $${params.length}`;
    } else if (req.user.role === 'police_admin') {
      params.push('crime'); query += ` AND i.incident_type = $${params.length}`;
    } else if (req.user.role === 'fire_admin') {
      params.push('fire'); query += ` AND i.incident_type = $${params.length}`;
    } else if (req.user.role === 'ambulance_driver') {
      // Drivers see only active incidents they are assigned to
      params.push(req.user.user_id);
      query += ` AND i.created_by = $${params.length} AND i.status != 'resolved'`;
    }

    if (status) { params.push(status); query += ` AND i.status = $${params.length}`; }
    query += ' ORDER BY i.created_at DESC';
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /incidents/open — all authenticated users can see open incidents (for dispatch map)
router.get('/incidents/open', authenticate, async (req, res) => {
  try {
    let query = `SELECT i.*, r.name AS responder_name FROM incidents i
                 LEFT JOIN responders r ON i.assigned_unit_id = r.responder_id
                 WHERE i.status != 'resolved'`;
    const params = [];

    // Scope open incidents by role too
    if (req.user.role === 'hospital_admin') {
      params.push('medical'); query += ` AND i.incident_type = $${params.length}`;
    } else if (req.user.role === 'police_admin') {
      params.push('crime'); query += ` AND i.incident_type = $${params.length}`;
    } else if (req.user.role === 'fire_admin') {
      params.push('fire'); query += ` AND i.incident_type = $${params.length}`;
    }

    query += ' ORDER BY i.created_at DESC';
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /incidents/:id
router.get('/incidents/:id', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT i.*, r.name AS responder_name, r.type AS responder_type, r.latitude AS r_lat, r.longitude AS r_lon
       FROM incidents i LEFT JOIN responders r ON i.assigned_unit_id = r.responder_id
       WHERE i.incident_id = $1`, [req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Incident not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /incidents/:id/status
// system_admin: any transition
// hospital_admin/police_admin/fire_admin: can mark in_progress or resolved for their type
// ambulance_driver: can mark in_progress or resolved for incidents they are on
router.put('/incidents/:id/status', authenticate, async (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['created', 'dispatched', 'in_progress', 'resolved'];
    if (!validStatuses.includes(status))
      return res.status(400).json({ error: `status must be one of: ${validStatuses.join(', ')}` });

    // Non-system_admins can only set in_progress or resolved
    if (req.user.role !== 'system_admin' && !['in_progress', 'resolved'].includes(status)) {
      return res.status(403).json({ error: 'You may only set status to in_progress or resolved' });
    }

    const extra = status === 'resolved' ? ', resolved_at = NOW()' : '';
    const result = await pool.query(
      `UPDATE incidents SET status=$1 ${extra} WHERE incident_id=$2 RETURNING *`,
      [status, req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Incident not found' });

    const incident = result.rows[0];

    if (status === 'resolved') {
      if (incident.assigned_unit_id) {
        await pool.query('UPDATE responders SET is_available=true WHERE responder_id=$1', [incident.assigned_unit_id]);
      }
      const responseTime = incident.dispatched_at
        ? Math.round((new Date(incident.resolved_at) - new Date(incident.dispatched_at)) / 1000)
        : null;
      publish('incident.resolved', {
        incident_id: incident.incident_id,
        resolved_at: incident.resolved_at,
        response_time_seconds: responseTime,
        assigned_unit_id: incident.assigned_unit_id,
      });
    }

    res.json(incident);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /incidents/:id/assign — manual reassignment (system_admin only)
router.put('/incidents/:id/assign', authenticate, requireRole('system_admin'), async (req, res) => {
  try {
    const { responder_id } = req.body;
    if (!responder_id) return res.status(400).json({ error: 'responder_id required' });

    const respResult = await pool.query('SELECT * FROM responders WHERE responder_id=$1', [responder_id]);
    if (!respResult.rows.length) return res.status(404).json({ error: 'Responder not found' });
    const responder = respResult.rows[0];

    const prev = await pool.query('SELECT assigned_unit_id FROM incidents WHERE incident_id=$1', [req.params.id]);
    if (prev.rows[0]?.assigned_unit_id) {
      await pool.query('UPDATE responders SET is_available=true WHERE responder_id=$1', [prev.rows[0].assigned_unit_id]);
    }

    await pool.query('UPDATE responders SET is_available=false WHERE responder_id=$1', [responder_id]);
    const result = await pool.query(
      `UPDATE incidents SET assigned_unit_id=$1, assigned_unit_type=$2, status='dispatched', dispatched_at=NOW()
       WHERE incident_id=$3 RETURNING *`,
      [responder_id, responder.type, req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Incident not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── RESPONDERS ────────────────────────────────────────────────────────

// GET /responders — all authenticated users
router.get('/responders', authenticate, async (req, res) => {
  try {
    const { type, available } = req.query;
    let query = 'SELECT * FROM responders WHERE 1=1';
    const params = [];

    // Scope by role: each admin only sees their own type
    if (req.user.role === 'hospital_admin') {
      query += ` AND type='ambulance'`;
    } else if (req.user.role === 'police_admin') {
      query += ` AND type='police_station'`;
    } else if (req.user.role === 'fire_admin') {
      query += ` AND type='fire_station'`;
    } else if (req.user.role === 'ambulance_driver') {
      query += ` AND type='ambulance'`;
    }

    if (type && req.user.role === 'system_admin') {
      params.push(type); query += ` AND type=$${params.length}`;
    }
    if (available !== undefined) { params.push(available === 'true'); query += ` AND is_available=$${params.length}`; }
    query += ' ORDER BY name';
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /responders — admins can add responders of their own type only
router.post('/responders', authenticate, requireRole('system_admin', 'hospital_admin', 'police_admin', 'fire_admin'), async (req, res) => {
  try {
    const { name, type, latitude, longitude, hospital_id, hospital_bed_capacity, region } = req.body;
    if (!name || !type || !latitude || !longitude || !region)
      return res.status(400).json({ error: 'name, type, latitude, longitude, region are required' });

    // Enforce type restriction
    const allowedType = { hospital_admin: 'ambulance', police_admin: 'police_station', fire_admin: 'fire_station' };
    if (req.user.role !== 'system_admin' && type !== allowedType[req.user.role]) {
      return res.status(403).json({ error: `Your role can only add ${allowedType[req.user.role]} responders` });
    }

    const result = await pool.query(
      `INSERT INTO responders (name, type, latitude, longitude, hospital_id, hospital_bed_capacity, region)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [name, type, latitude, longitude, hospital_id || null, hospital_bed_capacity || 0, region]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /responders/:id/availability — hospital/police/fire admins can toggle their own type
router.put('/responders/:id/availability', authenticate, requireRole('system_admin', 'hospital_admin', 'police_admin', 'fire_admin'), async (req, res) => {
  try {
    const { is_available } = req.body;

    // Verify ownership by type
    const respResult = await pool.query('SELECT * FROM responders WHERE responder_id=$1', [req.params.id]);
    if (!respResult.rows.length) return res.status(404).json({ error: 'Responder not found' });
    const responder = respResult.rows[0];

    const allowedType = { hospital_admin: 'ambulance', police_admin: 'police_station', fire_admin: 'fire_station' };
    if (req.user.role !== 'system_admin' && responder.type !== allowedType[req.user.role]) {
      return res.status(403).json({ error: 'You can only manage responders of your own type' });
    }

    const result = await pool.query(
      'UPDATE responders SET is_available=$1 WHERE responder_id=$2 RETURNING *',
      [is_available, req.params.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /responders/:id — full update
router.put('/responders/:id', authenticate, requireRole('system_admin', 'hospital_admin', 'police_admin', 'fire_admin'), async (req, res) => {
  try {
    const { name, type, latitude, longitude, region, hospital_bed_capacity } = req.body;

    const respResult = await pool.query('SELECT * FROM responders WHERE responder_id=$1', [req.params.id]);
    if (!respResult.rows.length) return res.status(404).json({ error: 'Responder not found' });
    const existing = respResult.rows[0];

    const allowedType = { hospital_admin: 'ambulance', police_admin: 'police_station', fire_admin: 'fire_station' };
    if (req.user.role !== 'system_admin' && existing.type !== allowedType[req.user.role]) {
      return res.status(403).json({ error: 'You can only edit responders of your own type' });
    }

    const result = await pool.query(
      `UPDATE responders SET name=$1, type=$2, latitude=$3, longitude=$4, region=$5, hospital_bed_capacity=$6
       WHERE responder_id=$7 RETURNING *`,
      [name, type, latitude, longitude, region, hospital_bed_capacity || 0, req.params.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /responders/:id/capacity — hospital_admin updates bed capacity
router.put('/responders/:id/capacity', authenticate, requireRole('system_admin', 'hospital_admin'), async (req, res) => {
  try {
    const { hospital_bed_capacity } = req.body;

    if (req.user.role === 'hospital_admin') {
      const check = await pool.query("SELECT type FROM responders WHERE responder_id=$1", [req.params.id]);
      if (!check.rows.length) return res.status(404).json({ error: 'Responder not found' });
      if (check.rows[0].type !== 'ambulance') return res.status(403).json({ error: 'Hospital admins can only update capacity for ambulance responders' });
    }

    const result = await pool.query(
      'UPDATE responders SET hospital_bed_capacity=$1 WHERE responder_id=$2 RETURNING *',
      [hospital_bed_capacity, req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Responder not found' });
    publish('hospital.capacity_updated', { responder_id: req.params.id, hospital_bed_capacity });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
