const BASE = {
  auth:      'http://localhost:3001',
  incident:  'http://localhost:3002',
  dispatch:  'http://localhost:3003',
  analytics: 'http://localhost:3004',
};

const getToken = () => localStorage.getItem('token');

const req = async (service, path, options = {}) => {
  const url = `${BASE[service]}${path}`;
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (options.headers) Object.assign(headers, options.headers);

  const res = await fetch(url, {
    ...options,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed: ${res.status}`);
  return data;
};

// ── Auth Service ─────────────────────────────────────────────────────
export const authLogin    = (email, password) => req('auth', '/auth/login',   { method: 'POST', body: { email, password } });
export const authRegister = (body)            => req('auth', '/auth/register',{ method: 'POST', body });
export const authProfile  = ()                => req('auth', '/auth/profile');
export const authUsers    = ()                => req('auth', '/auth/users');
export const authLogout   = ()                => req('auth', '/auth/logout',  { method: 'POST' });

// ── Incident Service ─────────────────────────────────────────────────
export const incidentCreate        = (body)      => req('incident', '/incidents',                      { method: 'POST', body });
export const incidentList          = ()          => req('incident', '/incidents');
export const incidentOpen          = ()          => req('incident', '/incidents/open');
export const incidentGet           = (id)        => req('incident', `/incidents/${id}`);
export const incidentUpdateStatus  = (id, status)=> req('incident', `/incidents/${id}/status`,         { method: 'PUT', body: { status } });
export const incidentAssign        = (id, responder_id) => req('incident', `/incidents/${id}/assign`,  { method: 'PUT', body: { responder_id } });

export const responderList               = ()          => req('incident', '/responders');
export const responderCreate             = (body)      => req('incident', '/responders',                           { method: 'POST', body });
export const responderSetAvailability    = (id, is_available) => req('incident', `/responders/${id}/availability`, { method: 'PUT', body: { is_available } });
export const responderSetCapacity        = (id, hospital_bed_capacity) => req('incident', `/responders/${id}/capacity`, { method: 'PUT', body: { hospital_bed_capacity } });

// ── Dispatch Service ─────────────────────────────────────────────────
export const vehicleList     = ()      => req('dispatch', '/vehicles');
export const vehicleRegister = (body)  => req('dispatch', '/vehicles/register', { method: 'POST', body });
export const vehicleLocation = (id)    => req('dispatch', `/vehicles/${id}/location`);
export const vehicleTrail    = (id)    => req('dispatch', `/vehicles/${id}/trail`);
export const vehiclePushGPS  = (id, body) => req('dispatch', `/vehicles/${id}/location`, { method: 'POST', body });
// Driver-push: no vehicle_id needed — auto-creates a vehicle record on first use
export const driverPushGPS   = (body)     => req('dispatch', '/vehicles/driver-push',    { method: 'POST', body });

// ── Analytics Service ────────────────────────────────────────────────
export const analyticsResponseTimes    = () => req('analytics', '/analytics/response-times');
export const analyticsByRegion         = () => req('analytics', '/analytics/incidents-by-region');
export const analyticsUtilization      = () => req('analytics', '/analytics/resource-utilization');
export const analyticsTopResponders    = () => req('analytics', '/analytics/top-responders');
export const analyticsTrend            = () => req('analytics', '/analytics/incidents/trend');
export const analyticsHospitalCapacity = () => req('analytics', '/analytics/hospital-capacity');

export const responderUpdate = (id, body) => req('incident', `/responders/${id}`, { method: 'PUT', body });
