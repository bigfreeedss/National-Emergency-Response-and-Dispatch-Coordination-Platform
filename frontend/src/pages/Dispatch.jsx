import { useEffect, useState, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { incidentOpen, vehicleList } from '../services/api';
import { io } from 'socket.io-client';

// Fix Leaflet default icon paths broken by webpack
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const TYPE_COLOR = { medical:'#10b981', fire:'#ef4444', crime:'#3b82f6', accident:'#f59e0b', other:'#94a3b8' };
const ACCRA = [5.6037, -0.1870];

// Custom div icons using L.divIcon
function makeIncidentIcon(color) {
  return L.divIcon({
    className: '',
    html: `<div style="width:14px;height:14px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 0 6px rgba(0,0,0,0.3)"></div>`,
    iconSize: [14,14], iconAnchor: [7,7],
  });
}

const VEHICLE_ICON = L.divIcon({
  className: '',
  html: `<div style="width:22px;height:22px;background:#3b82f6;border-radius:50%;border:3px solid #fff;display:flex;align-items:center;justify-content:center;font-size:11px;box-shadow:0 0 8px rgba(59,130,246,0.5)">🚑</div>`,
  iconSize: [22,22], iconAnchor: [11,11],
});

// Component to imperatively pan/zoom the map
function MapController({ viewTarget }) {
  const map = useMap();
  useEffect(() => {
    if (viewTarget) {
      map.setView(viewTarget.center, viewTarget.zoom, { animate: true });
    }
  }, [viewTarget, map]);
  return null;
}

// Renders all incident markers
function IncidentMarkers({ incidents }) {
  return incidents.map(inc => (
    <Marker
      key={`inc_${inc.incident_id}`}
      position={[parseFloat(inc.latitude), parseFloat(inc.longitude)]}
      icon={makeIncidentIcon(TYPE_COLOR[inc.incident_type] || '#94a3b8')}
    >
      <Popup>
        <strong>{inc.incident_type.toUpperCase()}</strong><br />
        {inc.citizen_name}<br />
        <span style={{ color:'#64748b' }}>{inc.status}</span>
      </Popup>
    </Marker>
  ));
}

// Renders live vehicle markers — updated via parent state
function VehicleMarkers({ vehicles }) {
  return Object.values(vehicles).map(v => (
    <Marker
      key={`veh_${v.vehicle_id}`}
      position={[v.latitude, v.longitude]}
      icon={VEHICLE_ICON}
    >
      <Popup>
        🚑 Vehicle {v.vehicle_id?.slice(0,8)}<br />
        {v.speed_kmh != null ? `${v.speed_kmh} km/h` : ''}<br />
        <span style={{ color:'#64748b', fontSize:11 }}>{new Date(v.timestamp).toLocaleTimeString()}</span>
      </Popup>
    </Marker>
  ));
}

export default function Dispatch() {
  const socketRef    = useRef(null);
  const [incidents,  setIncidents]  = useState([]);
  const [selected,   setSelected]   = useState(null);
  const [liveLog,    setLiveLog]    = useState([]);
  const [viewTarget, setViewTarget] = useState(null);
  // live vehicle positions keyed by vehicle_id
  const [liveVehicles, setLiveVehicles] = useState({});

  // Load open incidents
  useEffect(() => {
    incidentOpen().then(setIncidents).catch(console.error);
  }, []);

  // Subscribe to WebSocket when an incident is selected
  useEffect(() => {
    if (!selected) return;
    if (socketRef.current) socketRef.current.disconnect();

    const token = localStorage.getItem('token');
    const socket = io('http://localhost:3003', { auth: { token } });
    socketRef.current = socket;
    socket.emit('subscribe:incident', selected.incident_id);

    socket.on('location:update', (data) => {
      setLiveLog(prev => [data, ...prev.slice(0, 19)]);
      setLiveVehicles(prev => ({
        ...prev,
        [data.vehicle_id]: {
          vehicle_id: data.vehicle_id,
          latitude:   data.latitude,
          longitude:  data.longitude,
          speed_kmh:  data.speed_kmh,
          timestamp:  data.timestamp,
        },
      }));
      // Pan map to latest vehicle position
      setViewTarget({ center: [data.latitude, data.longitude], zoom: 14 });
    });

    return () => { socket.disconnect(); };
  }, [selected]);

  const selectIncident = (inc) => {
    setSelected(inc);
    setLiveLog([]);
    setLiveVehicles({});
    setViewTarget({
      center: [parseFloat(inc.latitude), parseFloat(inc.longitude)],
      zoom: 14,
    });
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <h1>Live Dispatch Tracking</h1>
          <p>Real-time vehicle locations — click an incident to track</p>
        </div>
      </div>

      <div style={{ display:'grid', gridTemplateColumns:'300px 1fr', gap:20, height:'calc(100vh - 200px)' }}>

        {/* ── Left panel ───────────────────────────────────────── */}
        <div style={{ display:'flex', flexDirection:'column', gap:14, overflow:'hidden' }}>

          {/* Incident list */}
          <div className="card" style={{ flex:'0 0 auto', maxHeight:'55%', display:'flex', flexDirection:'column' }}>
            <div className="card-header">
              <h3>Active Incidents</h3>
              <span style={{ fontSize:12, color:'#94a3b8' }}>{incidents.length} open</span>
            </div>
            <div style={{ overflowY:'auto', flex:1 }}>
              {incidents.length === 0 ? (
                <div className="empty-state" style={{ padding:20 }}>No active incidents</div>
              ) : incidents.map(inc => (
                <div key={inc.incident_id}
                  onClick={() => selectIncident(inc)}
                  style={{
                    padding:'12px 16px', cursor:'pointer', borderBottom:'1px solid #e2e8f0',
                    background: selected?.incident_id === inc.incident_id ? '#eff6ff' : '#fff',
                    borderLeft: selected?.incident_id === inc.incident_id ? '3px solid #3b82f6' : '3px solid transparent',
                  }}>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:3 }}>
                    <span style={{ fontWeight:600, fontSize:12, textTransform:'capitalize', color: TYPE_COLOR[inc.incident_type] }}>
                      {inc.incident_type}
                    </span>
                    <span className={`badge badge-${inc.status}`} style={{ fontSize:10 }}>{inc.status}</span>
                  </div>
                  <div style={{ fontSize:12, color:'#0f172a' }}>{inc.citizen_name}</div>
                  {inc.responder_name && (
                    <div style={{ fontSize:11, color:'#94a3b8', marginTop:2 }}>→ {inc.responder_name}</div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Live GPS log */}
          <div className="card" style={{ flex:1, display:'flex', flexDirection:'column', overflow:'hidden' }}>
            <div className="card-header">
              <h3>GPS Feed</h3>
              {selected && <span style={{ fontSize:11, color:'#10b981', fontWeight:600 }}>● LIVE</span>}
            </div>
            <div style={{ overflowY:'auto', flex:1, padding:'0 16px' }}>
              {!selected && (
                <div style={{ padding:'16px 0', color:'#94a3b8', fontSize:12 }}>
                  Select an incident above to start tracking
                </div>
              )}
              {liveLog.length === 0 && selected && (
                <div style={{ padding:'16px 0', color:'#94a3b8', fontSize:12 }}>Waiting for GPS updates...</div>
              )}
              {liveLog.map((u, i) => (
                <div key={i} style={{ padding:'8px 0', borderBottom:'1px solid #f1f5f9' }}>
                  <div style={{ fontFamily:'monospace', fontSize:12, color:'#3b82f6', fontWeight:500 }}>
                    {parseFloat(u.latitude).toFixed(5)}, {parseFloat(u.longitude).toFixed(5)}
                  </div>
                  <div style={{ fontSize:11, color:'#94a3b8', marginTop:2 }}>
                    {u.speed_kmh ? `${u.speed_kmh} km/h · ` : ''}{new Date(u.timestamp).toLocaleTimeString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ── Map ──────────────────────────────────────────────── */}
        <div style={{ borderRadius:'var(--radius-lg)', overflow:'hidden', border:'1px solid var(--border)', boxShadow:'var(--shadow)' }}>
          <MapContainer center={ACCRA} zoom={12} style={{ width:'100%', height:'100%' }}>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapController viewTarget={viewTarget} />
            <IncidentMarkers incidents={incidents} />
            <VehicleMarkers vehicles={liveVehicles} />
          </MapContainer>
        </div>
      </div>
    </div>
  );
}
