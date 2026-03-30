import { useEffect, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  LineChart, Line, CartesianGrid,
} from 'recharts';
import {
  analyticsResponseTimes, analyticsByRegion, analyticsUtilization,
  analyticsTopResponders, analyticsTrend, analyticsHospitalCapacity,
} from '../services/api';

const COLORS = ['#3b82f6','#10b981','#f59e0b','#ef4444','#8b5cf6','#06b6d4'];

const fmtTime = (s) => {
  if (!s) return 'N/A';
  const m = Math.floor(s/60);
  return m > 0 ? `${m}m ${s%60}s` : `${s}s`;
};

const Tip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background:'#fff', border:'1px solid #e2e8f0', borderRadius:8, padding:'10px 14px', fontSize:12, boxShadow:'0 4px 12px rgba(0,0,0,0.08)' }}>
      {label && <p style={{ color:'#64748b', marginBottom:4 }}>{label}</p>}
      {payload.map((p,i) => <p key={i} style={{ color:p.color, fontWeight:500 }}>{p.name}: {p.value}</p>)}
    </div>
  );
};

export default function Analytics() {
  const [rt,      setRt]      = useState(null);
  const [region,  setRegion]  = useState([]);
  const [util,    setUtil]    = useState([]);
  const [top,     setTop]     = useState([]);
  const [trend,   setTrend]   = useState([]);
  const [hosp,    setHosp]    = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      analyticsResponseTimes(), analyticsByRegion(), analyticsUtilization(),
      analyticsTopResponders(), analyticsTrend(), analyticsHospitalCapacity(),
    ]).then(([r, reg, u, t, tr, h]) => {
      setRt(r); setRegion(reg); setUtil(u); setTop(t); setTrend(tr); setHosp(h);
    }).catch(console.error).finally(()=>setLoading(false));
  }, []);

  if (loading) return <div className="empty-state">Loading analytics...</div>;

  // Build region chart data
  const incidentTypes = [...new Set(region.map(r=>r.incident_type))];
  const regionData = region.reduce((acc, r) => {
    const ex = acc.find(a=>a.region===r.region);
    if (ex) ex[r.incident_type] = parseInt(r.incident_count);
    else acc.push({ region: r.region, [r.incident_type]: parseInt(r.incident_count) });
    return acc;
  }, []);

  const trendData = trend.map(t => ({
    date: new Date(t.period).toLocaleDateString('en-GH',{month:'short',day:'numeric'}),
    count: parseInt(t.count),
  }));

  const noData = (
    <p style={{ color:'#94a3b8', fontSize:13, padding:'20px 0' }}>
      No data yet — create and resolve some incidents first.
    </p>
  );

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <h1>Analytics</h1>
          <p>Operational insights and performance metrics</p>
        </div>
      </div>

      {/* response time stats */}
      <div className="stats-grid mb-6">
        {[
          { label:'Total Resolved',  value: rt?.total_resolved || 0,                color:'#0f172a' },
          { label:'Avg Response',    value: fmtTime(rt?.avg_response_seconds),       color:'#3b82f6' },
          { label:'Fastest',         value: fmtTime(rt?.min_response_seconds),       color:'#10b981' },
          { label:'Median',          value: fmtTime(rt?.median_response_seconds),    color:'#f59e0b' },
        ].map(({ label, value, color }) => (
          <div key={label} className="stat-card">
            <div className="stat-label">{label}</div>
            <div className="stat-value" style={{ fontSize:22, color }}>{value}</div>
          </div>
        ))}
      </div>

      <div className="grid-2 mb-6">
        {/* incidents by region */}
        <div className="card">
          <div className="card-header"><h3>Incidents by Region</h3></div>
          <div className="card-body">
            {regionData.length === 0 ? noData : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={regionData} margin={{top:5,right:10,left:-10,bottom:5}}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="region" tick={{fontSize:10, fill:'#94a3b8'}} />
                  <YAxis tick={{fontSize:11, fill:'#94a3b8'}} />
                  <Tooltip content={<Tip />} />
                  {incidentTypes.map((t,i)=>(
                    <Bar key={t} dataKey={t} fill={COLORS[i%COLORS.length]} radius={[3,3,0,0]} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* incident trend */}
        <div className="card">
          <div className="card-header"><h3>Incident Trend</h3></div>
          <div className="card-body">
            {trendData.length === 0 ? noData : (
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={trendData} margin={{top:5,right:10,left:-10,bottom:5}}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="date" tick={{fontSize:10, fill:'#94a3b8'}} />
                  <YAxis tick={{fontSize:11, fill:'#94a3b8'}} />
                  <Tooltip content={<Tip />} />
                  <Line type="monotone" dataKey="count" stroke="#3b82f6" strokeWidth={2} dot={{r:3, fill:'#3b82f6'}} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      <div className="grid-2 mb-6">
        {/* top responders */}
        <div className="card">
          <div className="card-header"><h3>Most Deployed Units</h3></div>
          <div className="card-body">
            {top.length === 0 ? noData : (
              <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
                {top.slice(0,6).map((r,i)=>(
                  <div key={r.assigned_unit_id} style={{ display:'flex', alignItems:'center', gap:12 }}>
                    <span style={{ width:22, height:22, borderRadius:'50%', background:COLORS[i%COLORS.length], display:'flex', alignItems:'center', justifyContent:'center', fontSize:10, fontWeight:700, color:'#fff', flexShrink:0 }}>{i+1}</span>
                    <div style={{ flex:1 }}>
                      <div style={{ display:'flex', justifyContent:'space-between', fontSize:12, marginBottom:3 }}>
                        <span style={{ fontWeight:500, textTransform:'capitalize' }}>{r.assigned_unit_type?.replace(/_/g,' ')}</span>
                        <span style={{ color:'#94a3b8' }}>{r.total_dispatches} dispatches</span>
                      </div>
                      <div style={{ height:5, background:'#f1f5f9', borderRadius:3 }}>
                        <div style={{ width:`${(r.total_dispatches/top[0].total_dispatches)*100}%`, height:'100%', background:COLORS[i%COLORS.length], borderRadius:3 }} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* resource utilisation */}
        <div className="card">
          <div className="card-header"><h3>Resource Utilization</h3></div>
          <div className="card-body" style={{ padding:0 }}>
            {util.length === 0 ? (
              <div style={{ padding:20 }}>{noData}</div>
            ) : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>Type</th><th>Dispatches</th><th>Avg Distance</th><th>Last Dispatch</th></tr></thead>
                  <tbody>
                    {util.slice(0,6).map(u=>(
                      <tr key={u.assigned_unit_id}>
                        <td style={{ textTransform:'capitalize', fontWeight:500 }}>{u.assigned_unit_type?.replace(/_/g,' ')}</td>
                        <td style={{ color:'#3b82f6', fontWeight:600 }}>{u.total_dispatches}</td>
                        <td>{u.avg_distance_km ? `${u.avg_distance_km} km` : '—'}</td>
                        <td style={{ color:'#94a3b8' }}>{u.last_dispatch ? new Date(u.last_dispatch).toLocaleDateString() : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* hospital capacity */}
      {hosp.length > 0 && (
        <div className="card">
          <div className="card-header"><h3>Hospital Bed Capacity</h3></div>
          <div className="card-body">
            <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))', gap:12 }}>
              {hosp.map(h=>(
                <div key={h.responder_id} style={{ padding:'14px 16px', background:'#f8fafc', borderRadius:8, border:'1px solid #e2e8f0' }}>
                  <div style={{ fontSize:26, fontWeight:700, color: h.hospital_bed_capacity>10?'#10b981': h.hospital_bed_capacity>0?'#f59e0b':'#ef4444' }}>
                    {h.hospital_bed_capacity}
                  </div>
                  <div style={{ fontSize:12, color:'#64748b', marginTop:2 }}>beds available</div>
                  <div style={{ fontSize:11, color:'#94a3b8', marginTop:4 }}>{new Date(h.recorded_at).toLocaleString()}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
