const amqp = require('amqplib');

let channel = null;
const EXCHANGE = 'emergency.exchange';

const connect = async () => {
  let retries = 10;
  while (retries > 0) {
    try {
      const conn = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost');
      channel = await conn.createChannel();
      await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
      console.log('[incident-service] Connected to RabbitMQ');
      return;
    } catch (err) {
      retries--;
      console.log(`[incident-service] RabbitMQ not ready, retrying... (${retries} left)`);
      await new Promise(r => setTimeout(r, 4000));
    }
  }
  throw new Error('Could not connect to RabbitMQ');
};

const publish = (routingKey, payload) => {
  if (!channel) { console.warn('RabbitMQ channel not ready'); return; }
  const msg = JSON.stringify({ eventType: routingKey, timestamp: new Date().toISOString(), payload });
  channel.publish(EXCHANGE, routingKey, Buffer.from(msg), { persistent: true });
};

module.exports = { connect, publish };
