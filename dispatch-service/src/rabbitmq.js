const amqp = require('amqplib');
const { pool } = require('./db');

const EXCHANGE = 'emergency.exchange';

const connect = async () => {
  let retries = 10;
  while (retries > 0) {
    try {
      const conn = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost');
      const ch = await conn.createChannel();
      await ch.assertExchange(EXCHANGE, 'topic', { durable: true });

      // Queue: unit dispatched → update vehicle status & link incident
      const dq = await ch.assertQueue('dispatch.unit_dispatched', { durable: true });
      await ch.bindQueue(dq.queue, EXCHANGE, 'unit.dispatched');
      ch.consume(dq.queue, async (msg) => {
        if (!msg) return;
        try {
          const { payload } = JSON.parse(msg.content.toString());
          // Link the first idle vehicle of the station to this incident
          await pool.query(
            `UPDATE vehicles SET incident_id=$1, status='en_route'
             WHERE station_id=$2 AND status='idle'
             AND vehicle_id=(
               SELECT vehicle_id FROM vehicles WHERE station_id=$2 AND status='idle' LIMIT 1
             )`,
            [payload.incident_id, payload.assigned_unit_id]
          );
          ch.ack(msg);
        } catch (err) {
          console.error('[dispatch-service] unit.dispatched handler error:', err.message);
          ch.nack(msg, false, false); // dead-letter
        }
      });

      // Queue: incident resolved → reset vehicle to idle
      const rq = await ch.assertQueue('dispatch.incident_resolved', { durable: true });
      await ch.bindQueue(rq.queue, EXCHANGE, 'incident.resolved');
      ch.consume(rq.queue, async (msg) => {
        if (!msg) return;
        try {
          const { payload } = JSON.parse(msg.content.toString());
          await pool.query(
            `UPDATE vehicles SET status='idle', incident_id=NULL
             WHERE incident_id=$1`,
            [payload.incident_id]
          );
          ch.ack(msg);
        } catch (err) {
          console.error('[dispatch-service] incident.resolved handler error:', err.message);
          ch.nack(msg, false, false);
        }
      });

      console.log('[dispatch-service] RabbitMQ consumers ready');
      return;
    } catch (err) {
      retries--;
      console.log(`[dispatch-service] RabbitMQ not ready, retrying... (${retries} left)`);
      await new Promise(r => setTimeout(r, 4000));
    }
  }
  throw new Error('[dispatch-service] Could not connect to RabbitMQ');
};

module.exports = { connect };
