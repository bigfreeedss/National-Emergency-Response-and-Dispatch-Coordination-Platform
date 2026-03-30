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

module.exports = { authenticate };
