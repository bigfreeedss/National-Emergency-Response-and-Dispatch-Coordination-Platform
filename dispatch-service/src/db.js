const { Pool } = require('pg');

const pool = new Pool({
  host:     process.env.DB_HOST || 'localhost',
  port:     process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'dispatch_db',
  user:     process.env.DB_USER || 'dispatch_user',
  password: process.env.DB_PASS || 'dispatch_pass',
});

const migrate = async () => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS vehicles (
      vehicle_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      plate_number      VARCHAR(20) UNIQUE NOT NULL,
      vehicle_type      VARCHAR(20) NOT NULL CHECK (vehicle_type IN ('ambulance','police_car','fire_truck')),
      station_id        UUID,
      incident_id       UUID,
      driver_user_id    UUID,
      status            VARCHAR(20) DEFAULT 'idle' CHECK (status IN ('idle','en_route','on_scene','returning')),
      last_latitude     DECIMAL(10,7),
      last_longitude    DECIMAL(10,7),
      last_location_at  TIMESTAMPTZ,
      created_at        TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS vehicle_location_trail (
      trail_id      BIGSERIAL PRIMARY KEY,
      vehicle_id    UUID NOT NULL REFERENCES vehicles(vehicle_id) ON DELETE CASCADE,
      incident_id   UUID,
      latitude      DECIMAL(10,7) NOT NULL,
      longitude     DECIMAL(10,7) NOT NULL,
      speed_kmh     DECIMAL(6,2),
      recorded_at   TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_trail_vehicle_id ON vehicle_location_trail(vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_trail_recorded_at ON vehicle_location_trail(recorded_at DESC);
  `);

  // Make station_id nullable if upgrading an existing DB that had NOT NULL
  await pool.query(`
    ALTER TABLE vehicles ALTER COLUMN station_id DROP NOT NULL;
  `).catch(() => {}); // ignore if already nullable

  console.log('[dispatch-service] Database migrated successfully');
};

module.exports = { pool, migrate };
