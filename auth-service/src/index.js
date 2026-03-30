const express = require('express');
const cors = require('cors');
const { migrate } = require('./db');
const routes = require('./routes');

const app = express();
app.use(cors({ origin: '*', methods: ['GET','POST','PUT','DELETE','OPTIONS'], allowedHeaders: ['Content-Type','Authorization','x-internal-key'] }));
app.use(express.json());

// Health check
app.get('/health', (_, res) => res.json({ service: 'auth-service', status: 'ok' }));

// Mount all auth routes
app.use('/auth', routes);

// 404 handler
app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

// Global error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Unexpected server error' });
});

const PORT = process.env.PORT || 3001;

const start = async () => {
  // Retry DB connection on startup (container may not be ready immediately)
  let retries = 10;
  while (retries > 0) {
    try {
      await migrate();
      break;
    } catch (err) {
      retries--;
      console.log(`[auth-service] DB not ready, retrying... (${retries} left)`);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  app.listen(PORT, () => console.log(`[auth-service] Running on port ${PORT}`));
};

start();
