const express = require('express');
const { pool } = require('./db');
const { authenticate } = require('./middleware');

const router = express.Router();

// Helper: build a region/type filter clause
const buildFilters = (params, query, req) => {
  const { region, incident_type, from, to } = req.query;
  if (region)        { params.push(region);        query += ` AND region = $${params.length}`; }
  if (incident_type) { params.push(incident_type); query += ` AND incident_type = $${params.length}`; }
  if (from)          { params.push(from);          query += ` AND occurred_at >= $${params.length}`; }
  if (to)            { params.push(to);            query += ` AND occurred_at <= $${params.length}`; }
  return query;
};

// GET /analytics/response-times
// Average dispatch-to-resolution time; optional filters: region, incident_type, from, to
router.get('/response-times', authenticate, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        COUNT(*)                                              AS total_resolved,
        ROUND(AVG(response_time_seconds))                    AS avg_response_seconds,
        ROUND(MIN(response_time_seconds))                    AS min_response_seconds,
        ROUND(MAX(response_time_seconds))                    AS max_response_seconds,
        ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP
              (ORDER BY response_time_seconds))              AS median_response_seconds
      FROM response_time_events
      WHERE response_time_seconds IS NOT NULL
    `);
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /analytics/incidents-by-region
// Counts grouped by region and incident_type, with optional date filters
router.get('/incidents-by-region', authenticate, async (req, res) => {
  try {
    const { from, to } = req.query;
    const params = [];
    let where = 'WHERE 1=1';
    if (from) { params.push(from); where += ` AND occurred_at >= $${params.length}`; }
    if (to)   { params.push(to);   where += ` AND occurred_at <= $${params.length}`; }

    // Derive region from coordinates using a rough bounding box for Ghana regions
    // In production this would use a geo lookup; here we label by lat/lon bands
    const result = await pool.query(`
      SELECT
        incident_type,
        CASE
          WHEN latitude BETWEEN 5.4  AND 5.8  AND longitude BETWEEN -0.4 AND 0.1  THEN 'Greater Accra'
          WHEN latitude BETWEEN 6.5  AND 7.5  AND longitude BETWEEN -1.8 AND -0.5 THEN 'Ashanti'
          WHEN latitude BETWEEN 7.9  AND 9.0  AND longitude BETWEEN -2.8 AND -0.5 THEN 'Brong-Ahafo'
          WHEN latitude BETWEEN 9.0  AND 10.7 AND longitude BETWEEN -2.5 AND 0.5  THEN 'Northern'
          WHEN latitude BETWEEN 5.7  AND 6.5  AND longitude BETWEEN -2.0 AND -0.5 THEN 'Eastern'
          WHEN latitude BETWEEN 5.0  AND 5.7  AND longitude BETWEEN -2.0 AND -0.5 THEN 'Central'
          WHEN latitude BETWEEN 4.7  AND 5.4  AND longitude BETWEEN -3.5 AND -1.0 THEN 'Western'
          WHEN latitude BETWEEN 5.9  AND 7.2  AND longitude BETWEEN 0.0  AND 1.2  THEN 'Volta'
          ELSE 'Other'
        END AS region,
        COUNT(*) AS incident_count
      FROM incident_events
      ${where}
      GROUP BY incident_type, region
      ORDER BY region, incident_count DESC
    `, params);

    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /analytics/resource-utilization
// Number of dispatches per unit, sorted by most deployed
router.get('/resource-utilization', authenticate, async (req, res) => {
  try {
    const { from, to, unit_type } = req.query;
    const params = [];
    let where = 'WHERE 1=1';
    if (from)      { params.push(from);      where += ` AND dispatched_at >= $${params.length}`; }
    if (to)        { params.push(to);        where += ` AND dispatched_at <= $${params.length}`; }
    if (unit_type) { params.push(unit_type); where += ` AND assigned_unit_type = $${params.length}`; }

    const result = await pool.query(`
      SELECT
        assigned_unit_id,
        assigned_unit_type,
        COUNT(*)                        AS total_dispatches,
        ROUND(AVG(distance_km), 2)      AS avg_distance_km,
        MIN(dispatched_at)              AS first_dispatch,
        MAX(dispatched_at)              AS last_dispatch
      FROM dispatch_events
      ${where}
      GROUP BY assigned_unit_id, assigned_unit_type
      ORDER BY total_dispatches DESC
    `, params);

    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /analytics/hospital-capacity
// Latest bed capacity per hospital responder
router.get('/hospital-capacity', authenticate, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT DISTINCT ON (responder_id)
        responder_id,
        hospital_bed_capacity,
        recorded_at
      FROM hospital_capacity_events
      ORDER BY responder_id, recorded_at DESC
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /analytics/top-responders
// Most deployed units per emergency service type
router.get('/top-responders', authenticate, async (req, res) => {
  try {
    const { limit = 10 } = req.query;
    const result = await pool.query(`
      SELECT
        assigned_unit_id,
        assigned_unit_type,
        COUNT(*) AS total_dispatches
      FROM dispatch_events
      GROUP BY assigned_unit_id, assigned_unit_type
      ORDER BY total_dispatches DESC
      LIMIT $1
    `, [parseInt(limit)]);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /analytics/incidents/trend
// Daily incident counts over time
router.get('/incidents/trend', authenticate, async (req, res) => {
  try {
    const { period = 'daily', from, to } = req.query;
    const params = [];
    let where = 'WHERE 1=1';
    if (from) { params.push(from); where += ` AND occurred_at >= $${params.length}`; }
    if (to)   { params.push(to);   where += ` AND occurred_at <= $${params.length}`; }

    const truncate = period === 'weekly' ? 'week' : 'day';
    const result = await pool.query(`
      SELECT
        DATE_TRUNC('${truncate}', occurred_at) AS period,
        incident_type,
        COUNT(*) AS count
      FROM incident_events
      ${where}
      GROUP BY period, incident_type
      ORDER BY period DESC
    `, params);

    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
