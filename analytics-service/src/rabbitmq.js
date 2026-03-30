const amqp = require('amqplib');
const { pool } = require('./db');

const EXCHANGE = 'emergency.exchange';

const connect = async () => {
  let retries = 12;
  while (retries > 0) {
    try {
      const conn = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost');
      const ch = await conn.createChannel();
      await ch.assertExchange(EXCHANGE, 'topic', { durable: true });

      // ── incident.created ──────────────────────────────────────────
      const iq = await ch.assertQueue('analytics.incident_created', { durable: true });
      await ch.bindQueue(iq.queue, EXCHANGE, 'incident.created');
      ch.consume(iq.queue, async (msg) => {
        if (!msg) return;
        try {
          const { payload, timestamp } = JSON.parse(msg.content.toString());
          await pool.query(
            `INSERT INTO incident_events
               (incident_id, incident_type, latitude, longitude, status, created_by, occurred_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7)
             ON CONFLICT (incident_id) DO NOTHING`,
            [payload.incident_id, payload.incident_type, payload.latitude,
             payload.longitude, payload.status, payload.created_by, timestamp]
          );
          ch.ack(msg);
        } catch (err) {
          console.error('[analytics] incident.created error:', err.message);
          ch.nack(msg, false, false);
        }
      });

      // ── unit.dispatched ───────────────────────────────────────────
      const dq = await ch.assertQueue('analytics.unit_dispatched', { durable: true });
      await ch.bindQueue(dq.queue, EXCHANGE, 'unit.dispatched');
      ch.consume(dq.queue, async (msg) => {
        if (!msg) return;
        try {
          const { payload, timestamp } = JSON.parse(msg.content.toString());
          await pool.query(
            `INSERT INTO dispatch_events
               (incident_id, assigned_unit_id, assigned_unit_type, distance_km, dispatched_at)
             VALUES ($1,$2,$3,$4,$5)`,
            [payload.incident_id, payload.assigned_unit_id, payload.assigned_unit_type,
             payload.distance_km || null, timestamp]
          );
          ch.ack(msg);
        } catch (err) {
          console.error('[analytics] unit.dispatched error:', err.message);
          ch.nack(msg, false, false);
        }
      });

      // ── incident.resolved ─────────────────────────────────────────
      const rq = await ch.assertQueue('analytics.incident_resolved', { durable: true });
      await ch.bindQueue(rq.queue, EXCHANGE, 'incident.resolved');
      ch.consume(rq.queue, async (msg) => {
        if (!msg) return;
        try {
          const { payload } = JSON.parse(msg.content.toString());
          await pool.query(
            `INSERT INTO response_time_events
               (incident_id, assigned_unit_id, response_time_seconds, resolved_at)
             VALUES ($1,$2,$3,$4)
             ON CONFLICT (incident_id) DO UPDATE
               SET response_time_seconds=$3, resolved_at=$4`,
            [payload.incident_id, payload.assigned_unit_id,
             payload.response_time_seconds, payload.resolved_at]
          );
          ch.ack(msg);
        } catch (err) {
          console.error('[analytics] incident.resolved error:', err.message);
          ch.nack(msg, false, false);
        }
      });

      // ── hospital.capacity_updated ─────────────────────────────────
      const hq = await ch.assertQueue('analytics.hospital_capacity', { durable: true });
      await ch.bindQueue(hq.queue, EXCHANGE, 'hospital.capacity_updated');
      ch.consume(hq.queue, async (msg) => {
        if (!msg) return;
        try {
          const { payload } = JSON.parse(msg.content.toString());
          await pool.query(
            `INSERT INTO hospital_capacity_events (responder_id, hospital_bed_capacity)
             VALUES ($1,$2)`,
            [payload.responder_id, payload.hospital_bed_capacity]
          );
          ch.ack(msg);
        } catch (err) {
          console.error('[analytics] hospital.capacity_updated error:', err.message);
          ch.nack(msg, false, false);
        }
      });

      console.log('[analytics-service] RabbitMQ consumers ready');
      return;
    } catch (err) {
      retries--;
      console.log(`[analytics-service] RabbitMQ not ready, retrying... (${retries} left)`);
      await new Promise(r => setTimeout(r, 5000));
    }
  }
  throw new Error('[analytics-service] Could not connect to RabbitMQ');
};

module.exports = { connect };
