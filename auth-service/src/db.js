const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'users_db',
  user: process.env.DB_USER || 'auth_user',
  password: process.env.DB_PASS || 'auth_pass',
});

const migrate = async () => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      user_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name            VARCHAR(150) NOT NULL,
      email           VARCHAR(255) UNIQUE NOT NULL,
      password_hash   VARCHAR(255) NOT NULL,
      role            VARCHAR(50) NOT NULL CHECK (role IN (
                        'system_admin','hospital_admin',
                        'police_admin','fire_admin','ambulance_driver')),
      station_id      UUID,
      is_active       BOOLEAN DEFAULT true,
      refresh_token_hash VARCHAR(255),
      created_at      TIMESTAMPTZ DEFAULT NOW(),
      updated_at      TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  console.log('[auth-service] Database migrated successfully');
};

module.exports = { pool, migrate };
