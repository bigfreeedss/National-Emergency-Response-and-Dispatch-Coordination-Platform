const express = require('express');
const cors = require('cors');
const { migrate } = require('./db');
const { connect: connectRabbitMQ } = require('./rabbitmq');
const routes = require('./routes');

const app = express();
app.use(cors({ origin: '*', methods: ['GET','POST','PUT','DELETE','OPTIONS'], allowedHeaders: ['Content-Type','Authorization','x-internal-key'] }));
app.use(express.json());

app.get('/health', (_, res) => res.json({ service: 'analytics-service', status: 'ok' }));
app.use('/analytics', routes);
app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, req, res, next) => res.status(500).json({ error: 'Unexpected server error' }));

const PORT = process.env.PORT || 3004;

const start = async () => {
  let retries = 10;
  while (retries > 0) {
    try {
      await migrate();
      break;
    } catch (err) {
      retries--;
      console.log(`[analytics-service] DB not ready, retrying... (${retries} left)`);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  await connectRabbitMQ();
  app.listen(PORT, () => console.log(`[analytics-service] Running on port ${PORT}`));
};

start();
