const axios = require('axios');

const authenticate = async (req, res, next) => {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer '))
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });

  const token = auth.split(' ')[1];
  try {
    const response = await axios.post(
      `${process.env.AUTH_SERVICE_URL}/auth/validate-token`,
      { token },
      { headers: { 'x-internal-key': process.env.INTERNAL_API_KEY } }
    );
    req.user = response.data.user;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};

const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role))
    return res.status(403).json({ error: 'Forbidden: insufficient role' });
  next();
};

// WebSocket token auth (token passed as query param)
const authenticateSocket = async (socket, next) => {
  const token = socket.handshake.auth?.token || socket.handshake.query?.token;
  if (!token) return next(new Error('Authentication required'));
  try {
    const response = await axios.post(
      `${process.env.AUTH_SERVICE_URL}/auth/validate-token`,
      { token },
      { headers: { 'x-internal-key': process.env.INTERNAL_API_KEY } }
    );
    socket.user = response.data.user;
    next();
  } catch {
    next(new Error('Invalid token'));
  }
};

module.exports = { authenticate, requireRole, authenticateSocket };
