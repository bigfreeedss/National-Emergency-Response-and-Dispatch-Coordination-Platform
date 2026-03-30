const { createClient } = require('redis');

let client = null;

const connect = async () => {
  client = createClient({
    socket: {
      host: process.env.REDIS_HOST || 'localhost',
      port: process.env.REDIS_PORT || 6379,
    },
  });
  client.on('error', (err) => console.error('[dispatch-service] Redis error:', err));
  await client.connect();
  console.log('[dispatch-service] Connected to Redis');
};

const setLocation = async (vehicleId, lat, lon) => {
  await client.set(
    `vehicle:${vehicleId}:location`,
    JSON.stringify({ latitude: lat, longitude: lon, updatedAt: new Date().toISOString() }),
    { EX: 300 } // expire after 5 minutes of inactivity
  );
};

const getLocation = async (vehicleId) => {
  const val = await client.get(`vehicle:${vehicleId}:location`);
  return val ? JSON.parse(val) : null;
};

module.exports = { connect, setLocation, getLocation };
