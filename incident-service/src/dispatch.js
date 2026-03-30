/**
 * Haversine formula — returns distance in kilometres between two coordinates.
 */
const haversine = (lat1, lon1, lat2, lon2) => {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

/**
 * Maps incident_type → responder type.
 */
const responderTypeFor = (incidentType) => {
  const map = {
    medical:  'ambulance',
    fire:     'fire_station',
    crime:    'police_station',
    accident: null,          // any type
    other:    null,
  };
  return map[incidentType] ?? null;
};

/**
 * Selects the nearest available responder for the incident.
 * For medical incidents also filters by bed capacity > 0.
 * Returns the responder row + computed distance_km, or null.
 */
const selectNearestResponder = async (pool, incidentLat, incidentLon, incidentType) => {
  const responderType = responderTypeFor(incidentType);

  let query = 'SELECT * FROM responders WHERE is_available = true';
  const params = [];

  if (responderType) {
    params.push(responderType);
    query += ` AND type = $${params.length}`;
  }

  if (incidentType === 'medical') {
    query += ' AND hospital_bed_capacity > 0';
  }

  const result = await pool.query(query, params);
  if (!result.rows.length) return null;

  let best = null;
  let bestDist = Infinity;

  for (const r of result.rows) {
    const dist = haversine(incidentLat, incidentLon, parseFloat(r.latitude), parseFloat(r.longitude));
    if (dist < bestDist) {
      bestDist = dist;
      best = { ...r, distance_km: Math.round(dist * 100) / 100 };
    }
  }

  return best;
};

module.exports = { selectNearestResponder, haversine };
