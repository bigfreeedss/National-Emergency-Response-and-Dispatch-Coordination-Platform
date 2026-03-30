const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'analytics_db',
  user: process.env.DB_USER || 'analytics_user',
  password: process.env.DB_PASS || 'analytics_pass',
});

const migrate = async () => {
  await pool.query(`
    -- Stores every resolved incident's response time
    CREATE TABLE IF NOT EXISTS response_time_events (
      event_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      incident_id           UUID UNIQUE NOT NULL,
      assigned_unit_id      UUID,
      response_time_seconds INTEGER,
      resolved_at           TIMESTAMPTZ NOT NULL,
      created_at            TIMESTAMPTZ DEFAULT NOW()
    );

    -- Raw incident creation events for counts/trends
    CREATE TABLE IF NOT EXISTS incident_events (
      event_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      incident_id   UUID UNIQUE NOT NULL,
      incident_type VARCHAR(30) NOT NULL,
      latitude      DECIMAL(10,7),
      longitude     DECIMAL(10,7),
      status        VARCHAR(20),
      created_by    UUID,
      occurred_at   TIMESTAMPTZ NOT NULL,
      created_at    TIMESTAMPTZ DEFAULT NOW()
    );

    -- Dispatch events for resource utilisation tracking
    CREATE TABLE IF NOT EXISTS dispatch_events (
      event_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      incident_id       UUID NOT NULL,
      assigned_unit_id  UUID NOT NULL,
      assigned_unit_type VARCHAR(30),
      distance_km       DECIMAL(8,2),
      dispatched_at     TIMESTAMPTZ NOT NULL,
      created_at        TIMESTAMPTZ DEFAULT NOW()
    );

    -- Hospital capacity snapshots
    CREATE TABLE IF NOT EXISTS hospital_capacity_events (
      event_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      responder_id          UUID NOT NULL,
      hospital_bed_capacity INTEGER NOT NULL,
      recorded_at           TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_incident_events_type    ON incident_events(incident_type);
    CREATE INDEX IF NOT EXISTS idx_incident_events_time    ON incident_events(occurred_at DESC);
    CREATE INDEX IF NOT EXISTS idx_dispatch_unit           ON dispatch_events(assigned_unit_id);
    CREATE INDEX IF NOT EXISTS idx_response_resolved       ON response_time_events(resolved_at DESC);
  `);
  console.log('[analytics-service] Database migrated successfully');
};

module.exports = { pool, migrate };
