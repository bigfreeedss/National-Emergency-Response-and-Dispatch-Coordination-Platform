import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { incidentOpen, responderList, analyticsResponseTimes } from '../services/api';
import { useAuth } from '../context/AuthContext';

const TYPE_COLOR = { medical:'#10b981', fire:'#ef4444', crime:'#3b82f6', accident:'#f59e0b', other:'#94a3b8' };

const fmtTime = (s) => {
  if (!s) return 'N/A';
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
};

// Role-specific welcome messages and descriptions
const ROLE_INFO = {
  system_admin:     { title: 'Operations Overview', sub: 'Monitoring all active incidents and responder status' },
  hospital_admin:   { title: 'Hospital Dashboard',  sub: 'Ambulance availability and medical incident status' },
  police_admin:     { title: 'Police Dashboard',    sub: 'Police station availability and crime incident status' },
  fire_admin:       { title: 'Fire Service Dashboard', sub: 'Fire station availability and fire incident status' },
  ambulance_driver: { title: 'Driver Dashboard',    sub: 'Your active assignments and GPS tracker' },
};

// Which responder types each role cares about
const ROLE_RESPONDER_TYPES = {
  system_admin:     ['ambulance', 'police_station', 'fire_station'],
  hospital_admin:   ['ambulance'],
  police_admin:     ['police_station'],
  fire_admin:       ['fire_station'],
  ambulance_driver: ['ambulance'],
};

const RESPONDER_META = {
  ambulance:       { icon: '🚑', label: 'Ambulances' },
  police_station:  { icon: '🚔', label: 'Police Stations' },
  fire_station:    { icon: '🚒', label: 'Fire Stations' },
};

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [incidents,  setIncidents]  = useState([]);
  const [responders, setResponders] = useState([]);
  const [rt,         setRt]         = useState(null);
  const [loading,    setLoading]    = useState(true);

  const isDriver = user?.role === 'ambulance_driver';
  const info = ROLE_INFO[user?.role] || { title: 'Dashboard', sub: '' };
  const myTypes = ROLE_RESPONDER_TYPES[user?.role] || [];

  useEffect(() => {
    const calls = isDriver
      ? [Promise.resolve([]), responderList(), analyticsResponseTimes()]
      : [incidentOpen(), responderList(), analyticsResponseTimes()];

    Promise.all(calls)
      .then(([inc, resp, r]) => { setIncidents(inc); setResponders(resp); setRt(r); })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [isDriver]);

  const myResponders = responders.filter(r => myTypes.includes(r.type));
  const available = myResponders.filter(r => r.is_available).length;
  const dispatched = incidents.filter(i => i.status === 'dispatched').length;
  const byType = incidents.reduce((a, i) => { a[i.incident_type] = (a[i.incident_type]||0)+1; return a; }, {});

  if (loading) return <div className="empty-state">Loading dashboard...</div>;

  // ── Ambulance Driver view ─────────────────────────────────────────────
  if (isDriver) {
    return (
      <div>
        <div className="page-header">
          <div className="page-header-left">
            <h1>{info.title}</h1>
            <p>Welcome, {user?.name}</p>
          </div>
        </div>
        <div className="grid-2">
          <div className="card" style={{ textAlign:'center', padding:40 }}>
            <div style={{ fontSize:48, marginBottom:16 }}>📡</div>
            <h2 style={{ marginBottom:8 }}>GPS Tracker</h2>
            <p style={{ color:'#64748b', marginBottom:24 }}>
              Transmit your live location to dispatch so operators can track your vehicle in real time.
            </p>
            <button className="btn btn-primary" onClick={() => navigate('/tracker')}>
              Open GPS Tracker
            </button>
          </div>
          <div className="card">
            <div className="card-header"><h3>Nearby Ambulances</h3></div>
            <div className="card-body">
              {myResponders.length === 0 ? (
                <p style={{ color:'#94a3b8', fontSize:13 }}>No ambulance data</p>
              ) : myResponders.map(r => (
                <div key={r.responder_id} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 0', borderBottom:'1px solid #f1f5f9' }}>
                  <div>
                    <div style={{ fontWeight:600, fontSize:13 }}>🚑 {r.name}</div>
                    <div style={{ fontSize:11, color:'#94a3b8' }}>{r.region}</div>
                  </div>
                  <span className={`badge ${r.is_available ? 'badge-available' : 'badge-busy'}`}>
                    {r.is_available ? 'Available' : 'Busy'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Admin views ───────────────────────────────────────────────────────
  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <h1>{info.title}</h1>
          <p>{info.sub} — Welcome back, {user?.name}</p>
        </div>
        {user?.role === 'system_admin' && (
          <button className="btn btn-primary" onClick={() => navigate('/incidents')}>
            + Log Incident
          </button>
        )}
      </div>

      {/* Stats row */}
      <div className="stats-grid">
        {[
          { label: 'Open Incidents',   value: incidents.length,                color: '#ef4444' },
          { label: 'Available Units',  value: `${available} / ${myResponders.length}`, color: '#10b981' },
          { label: 'Units Dispatched', value: dispatched,                       color: '#3b82f6' },
          { label: 'Avg Response',     value: fmtTime(rt?.avg_response_seconds), color: '#f59e0b' },
        ].map(({ label, value, color }) => (
          <div key={label} className="stat-card">
            <div className="stat-label">{label}</div>
            <div className="stat-value" style={{ color }}>{value}</div>
          </div>
        ))}
      </div>

      <div className="grid-2">
        {/* Active incidents */}
        <div className="card">
          <div className="card-header">
            <h3>Active Incidents</h3>
            {user?.role === 'system_admin' && (
              <button className="btn btn-ghost btn-sm" onClick={() => navigate('/incidents')}>View all</button>
            )}
          </div>
          {incidents.length === 0 ? (
            <div className="empty-state" style={{ padding:32 }}>No active incidents</div>
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr><th>Type</th><th>Citizen</th><th>Status</th><th>Time</th></tr>
                </thead>
                <tbody>
                  {incidents.slice(0, 8).map(i => (
                    <tr key={i.incident_id}>
                      <td>
                        <span style={{ display:'inline-block', width:8, height:8, borderRadius:'50%', background: TYPE_COLOR[i.incident_type]||'#94a3b8', marginRight:8 }} />
                        {i.incident_type}
                      </td>
                      <td>{i.citizen_name}</td>
                      <td><span className={`badge badge-${i.status}`}>{i.status.replace('_',' ')}</span></td>
                      <td style={{ color:'#94a3b8' }}>{new Date(i.created_at).toLocaleTimeString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right column */}
        <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
          {/* Incidents by type (only when there are incidents) */}
          {Object.keys(byType).length > 0 && (
            <div className="card">
              <div className="card-header"><h3>Incidents by Type</h3></div>
              <div className="card-body">
                <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
                  {Object.entries(byType).map(([type, count]) => {
                    const pct = Math.round((count / incidents.length) * 100);
                    return (
                      <div key={type}>
                        <div style={{ display:'flex', justifyContent:'space-between', fontSize:12, marginBottom:4 }}>
                          <span style={{ textTransform:'capitalize', fontWeight:500 }}>{type}</span>
                          <span style={{ color:'#94a3b8' }}>{count} ({pct}%)</span>
                        </div>
                        <div style={{ height:6, background:'#f1f5f9', borderRadius:3, overflow:'hidden' }}>
                          <div style={{ width:`${pct}%`, height:'100%', background: TYPE_COLOR[type]||'#94a3b8', borderRadius:3 }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Responder status — scoped to role */}
          <div className="card">
            <div className="card-header"><h3>Responder Status</h3></div>
            <div className="card-body">
              <div className={`grid-${myTypes.length}`}>
                {myTypes.map(type => {
                  const units = myResponders.filter(r => r.type === type);
                  const avail = units.filter(r => r.is_available).length;
                  const meta = RESPONDER_META[type];
                  return (
                    <div key={type} style={{ textAlign:'center', padding:'14px 8px', background:'#f8fafc', borderRadius:8, border:'1px solid #e2e8f0' }}>
                      <div style={{ fontSize:22, marginBottom:6 }}>{meta.icon}</div>
                      <div style={{ fontSize:20, fontWeight:700, color: avail > 0 ? '#10b981' : '#ef4444' }}>{avail}/{units.length}</div>
                      <div style={{ fontSize:11, color:'#94a3b8', marginTop:2 }}>{meta.label}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
