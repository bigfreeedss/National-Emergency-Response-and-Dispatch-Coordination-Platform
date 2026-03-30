const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const { migrate } = require('./db');
const { connect: connectRedis } = require('./redis');
const { connect: connectRabbitMQ } = require('./rabbitmq');
const { router, setIO } = require('./routes');
const { authenticateSocket } = require('./middleware');

const app = express();
app.use(cors({ origin: '*', methods: ['GET','POST','PUT','DELETE','OPTIONS'], allowedHeaders: ['Content-Type','Authorization','x-internal-key'] }));
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

// Inject io into routes so GPS updates can emit events
setIO(io);

// ── WebSocket auth + room logic ───────────────────────────────────────
io.use(authenticateSocket);

io.on('connection', (socket) => {
  console.log(`[dispatch-service] WS connected: ${socket.id} (${socket.user?.role})`);

  // Client joins a room to receive updates for a specific incident
  socket.on('subscribe:incident', (incidentId) => {
    socket.join(`incident:${incidentId}`);
    console.log(`[dispatch-service] ${socket.id} subscribed to incident:${incidentId}`);
  });

  socket.on('unsubscribe:incident', (incidentId) => {
    socket.leave(`incident:${incidentId}`);
  });

  socket.on('disconnect', () => {
    console.log(`[dispatch-service] WS disconnected: ${socket.id}`);
  });
});

// ── REST routes ───────────────────────────────────────────────────────
app.get('/health', (_, res) => res.json({ service: 'dispatch-service', status: 'ok' }));
app.use('/vehicles', router);
app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, req, res, next) => res.status(500).json({ error: 'Unexpected server error' }));

const PORT = process.env.PORT || 3003;

const start = async () => {
  let retries = 10;
  while (retries > 0) {
    try {
      await migrate();
      break;
    } catch (err) {
      retries--;
      console.log(`[dispatch-service] DB not ready, retrying... (${retries} left)`);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  await connectRedis();
  await connectRabbitMQ();
  server.listen(PORT, () => console.log(`[dispatch-service] Running on port ${PORT} (HTTP + WebSocket)`));
};

start();
