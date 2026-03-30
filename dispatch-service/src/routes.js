const express = require('express');
const { pool } = require('./db');
const { setLocation, getLocation } = require('./redis');
const { authenticate, requireRole } = require('./middleware');

const router = express.Router();

let io = null;
const setIO = (socketIO) => { io = socketIO; };

// ── Helper: emit location to incident room ────────────────────────────
const emitLocation = (vehicleId, incidentId, latitude, longitude, speed_kmh) => {
  if (io && incidentId) {
    io.to(`incident:${incidentId}`).emit('location:update', {
      vehicle_id:  vehicleId,
      incident_id: incidentId,
      latitude,
      longitude,
      speed_kmh:   speed_kmh || null,
      timestamp:   new Date().toISOString(),
    });
  }
};

// ── POST /vehicles/register ───────────────────────────────────────────
router.post('/vehicles/register', authenticate,
  requireRole('system_admin', 'hospital_admin', 'police_admin', 'fire_admin'),
  async (req, res) => {
    try {
      const { plate_number, vehicle_type, station_id, driver_user_id } = req.body;
      if (!plate_number || !vehicle_type)
        return res.status(400).json({ error: 'plate_number and vehicle_type are required' });

      const result = await pool.query(
        `INSERT INTO vehicles (plate_number, vehicle_type, station_id, driver_user_id)
         VALUES ($1,$2,$3,$4) RETURNING *`,
        [plate_number, vehicle_type, station_id || null, driver_user_id || null]
      );
      res.status(201).json(result.rows[0]);
    } catch (err) {
      if (err.code === '23505') return res.status(409).json({ error: 'Plate number already registered' });
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// ── POST /vehicles/driver-push ─────────────────────────────────────────
// Called directly by ambulance drivers. Auto-creates a vehicle record
// on first use keyed to their user_id so no pre-registration is needed.
router.post('/vehicles/driver-push', authenticate,
  requireRole('ambulance_driver', 'system_admin'),
  async (req, res) => {
    try {
      const { latitude, longitude, speed_kmh } = req.body;
      if (latitude == null || longitude == null)
        return res.status(400).json({ error: 'latitude and longitude are required' });

      const driverUserId = req.user.user_id;

      // Find or create a vehicle for this driver
      let vehicleRes = await pool.query(
        'SELECT * FROM vehicles WHERE driver_user_id = $1 LIMIT 1', [driverUserId]
      );

      let vehicle;
      if (vehicleRes.rows.length === 0) {
        // Auto-create a placeholder vehicle for this driver
        const plate = `DRV-${driverUserId.slice(0, 8).toUpperCase()}`;
        const inserted = await pool.query(
          `INSERT INTO vehicles (plate_number, vehicle_type, driver_user_id, status)
           VALUES ($1, 'ambulance', $2, 'en_route')
           ON CONFLICT (plate_number) DO UPDATE SET driver_user_id = EXCLUDED.driver_user_id
           RETURNING *`,
          [plate, driverUserId]
        );
        vehicle = inserted.rows[0];
      } else {
        vehicle = vehicleRes.rows[0];
      }

      const vehicleId = vehicle.vehicle_id;

      // Update last known position
      await pool.query(
        `UPDATE vehicles SET last_latitude=$1, last_longitude=$2, last_location_at=NOW(), status='en_route'
         WHERE vehicle_id=$3`,
        [latitude, longitude, vehicleId]
      );

      // Persist trail
      await pool.query(
        `INSERT INTO vehicle_location_trail (vehicle_id, incident_id, latitude, longitude, speed_kmh)
         VALUES ($1,$2,$3,$4,$5)`,
        [vehicleId, vehicle.incident_id || null, latitude, longitude, speed_kmh || null]
      );

      // Cache in Redis
      await setLocation(vehicleId, latitude, longitude);

      // Broadcast to any subscribed dispatch clients
      emitLocation(vehicleId, vehicle.incident_id, latitude, longitude, speed_kmh);

      // Also broadcast to a driver-specific room so dispatch can watch by driver
      if (io) {
        io.to(`driver:${driverUserId}`).emit('location:update', {
          vehicle_id:  vehicleId,
          driver_id:   driverUserId,
          latitude,
          longitude,
          speed_kmh:   speed_kmh || null,
          timestamp:   new Date().toISOString(),
        });
      }

      res.json({ message: 'Location updated', vehicle_id: vehicleId, latitude, longitude });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// ── GET /vehicles ─────────────────────────────────────────────────────
router.get('/vehicles', authenticate, async (req, res) => {
  try {
    const { status, vehicle_type, station_id } = req.query;
    let query = 'SELECT * FROM vehicles WHERE 1=1';
    const params = [];
    if (status)       { params.push(status);       query += ` AND status=$${params.length}`; }
    if (vehicle_type) { params.push(vehicle_type); query += ` AND vehicle_type=$${params.length}`; }
    if (station_id)   { params.push(station_id);   query += ` AND station_id=$${params.length}`; }
    query += ' ORDER BY created_at DESC';
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /vehicles/:id ─────────────────────────────────────────────────
router.get('/vehicles/:id', authenticate, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM vehicles WHERE vehicle_id=$1', [req.params.id]);
    if (!result.rows.length) return res.status(404).json({ error: 'Vehicle not found' });
    const vehicle = result.rows[0];
    const cached = await getLocation(req.params.id);
    res.json({ ...vehicle, live_location: cached });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /vehicles/:id/location ────────────────────────────────────────
router.get('/vehicles/:id/location', authenticate, async (req, res) => {
  try {
    const cached = await getLocation(req.params.id);
    if (!cached) {
      const result = await pool.query(
        'SELECT last_latitude, last_longitude, last_location_at FROM vehicles WHERE vehicle_id=$1',
        [req.params.id]
      );
      if (!result.rows.length) return res.status(404).json({ error: 'Vehicle not found' });
      return res.json(result.rows[0]);
    }
    res.json(cached);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /vehicles/:id/location  (vehicle-id based push, for pre-registered vehicles) ──
router.post('/vehicles/:id/location', authenticate,
  requireRole('ambulance_driver', 'system_admin'),
  async (req, res) => {
    try {
      const { latitude, longitude, speed_kmh } = req.body;
      if (!latitude || !longitude)
        return res.status(400).json({ error: 'latitude and longitude are required' });

      const vehicleId = req.params.id;
      const vResult = await pool.query('SELECT * FROM vehicles WHERE vehicle_id=$1', [vehicleId]);
      if (!vResult.rows.length) return res.status(404).json({ error: 'Vehicle not found' });
      const vehicle = vResult.rows[0];

      await pool.query(
        `UPDATE vehicles SET last_latitude=$1, last_longitude=$2, last_location_at=NOW()
         WHERE vehicle_id=$3`,
        [latitude, longitude, vehicleId]
      );

      await pool.query(
        `INSERT INTO vehicle_location_trail (vehicle_id, incident_id, latitude, longitude, speed_kmh)
         VALUES ($1,$2,$3,$4,$5)`,
        [vehicleId, vehicle.incident_id || null, latitude, longitude, speed_kmh || null]
      );

      await setLocation(vehicleId, latitude, longitude);
      emitLocation(vehicleId, vehicle.incident_id, latitude, longitude, speed_kmh);

      res.json({ message: 'Location updated', vehicle_id: vehicleId, latitude, longitude });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// ── GET /vehicles/:id/trail ───────────────────────────────────────────
router.get('/vehicles/:id/trail', authenticate, async (req, res) => {
  try {
    const { limit = 100 } = req.query;
    const result = await pool.query(
      `SELECT * FROM vehicle_location_trail WHERE vehicle_id=$1
       ORDER BY recorded_at DESC LIMIT $2`,
      [req.params.id, parseInt(limit)]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── PUT /vehicles/:id/status ──────────────────────────────────────────
router.put('/vehicles/:id/status', authenticate, async (req, res) => {
  try {
    const { status } = req.body;
    const valid = ['idle', 'en_route', 'on_scene', 'returning'];
    if (!valid.includes(status))
      return res.status(400).json({ error: `status must be one of: ${valid.join(', ')}` });

    const result = await pool.query(
      'UPDATE vehicles SET status=$1 WHERE vehicle_id=$2 RETURNING *',
      [status, req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Vehicle not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = { router, setIO };
