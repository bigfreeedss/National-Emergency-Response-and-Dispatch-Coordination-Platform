const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'incidents_db',
  user: process.env.DB_USER || 'incident_user',
  password: process.env.DB_PASS || 'incident_pass',
});

const migrate = async () => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS responders (
      responder_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name                  VARCHAR(200) NOT NULL,
      type                  VARCHAR(30) NOT NULL CHECK (type IN ('ambulance','police_station','fire_station')),
      latitude              DECIMAL(10,7) NOT NULL,
      longitude             DECIMAL(10,7) NOT NULL,
      is_available          BOOLEAN DEFAULT true,
      hospital_id           UUID,
      hospital_bed_capacity INTEGER DEFAULT 0,
      region                VARCHAR(100) NOT NULL,
      created_at            TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS incidents (
      incident_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      citizen_name        VARCHAR(150) NOT NULL,
      citizen_phone       VARCHAR(20),
      incident_type       VARCHAR(30) NOT NULL CHECK (incident_type IN ('medical','fire','crime','accident','other')),
      latitude            DECIMAL(10,7) NOT NULL,
      longitude           DECIMAL(10,7) NOT NULL,
      notes               TEXT,
      created_by          UUID NOT NULL,
      assigned_unit_id    UUID REFERENCES responders(responder_id),
      assigned_unit_type  VARCHAR(30),
      status              VARCHAR(20) DEFAULT 'created' CHECK (status IN ('created','dispatched','in_progress','resolved')),
      dispatched_at       TIMESTAMPTZ,
      resolved_at         TIMESTAMPTZ,
      created_at          TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  console.log('[incident-service] Database migrated successfully');
};

module.exports = { pool, migrate };
