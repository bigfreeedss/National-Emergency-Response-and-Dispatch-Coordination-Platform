import { useEffect, useState, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { driverPushGPS } from '../services/api';

// Fix Leaflet default icon paths broken by webpack
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

// Custom ambulance marker (blue-shifted)
const AMBULANCE_ICON = new L.Icon({
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
  className: 'ambulance-marker',
});

const GHANA_CENTER = { lat: 5.6037, lng: -0.1870 };
const TRAIL_MAX    = 80;

// Auto-pan the map to the latest position
function MapFollower({ position, follow }) {
  const map = useMap();
  useEffect(() => {
    if (follow && position) map.panTo(position, { animate: true, duration: 0.8 });
  }, [position, follow, map]);
  return null;
}

// Click handler for picking a starting location on the mini map
function StartMapClickHandler({ onPick }) {
  useMapEvents({ click(e) { onPick(e.latlng.lat, e.latlng.lng); } });
  return null;
}

export default function GpsTracker() {
  const [tracking,  setTracking]  = useState(false);
  const [simMode,   setSimMode]   = useState(false);
  const [lastPos,   setLastPos]   = useState(null);
  const [trail,     setTrail]     = useState([]);
  const [follow,    setFollow]    = useState(true);
  const [log,       setLog]       = useState([]);
  const [error,     setError]     = useState('');
  const [pushError, setPushError] = useState('');

  const [simLat, setSimLat] = useState(String(GHANA_CENTER.lat));
  const [simLng, setSimLng] = useState(String(GHANA_CENTER.lng));
  const [startMarker, setStartMarker] = useState(null); // [lat, lng] for start pin

  const watchRef = useRef(null);
  const simRef   = useRef(null);
  const posRef   = useRef({ lat: GHANA_CENTER.lat, lng: GHANA_CENTER.lng });

  const geoAvailable = typeof navigator !== 'undefined' && !!navigator.geolocation;

  // ── Push one fix to the server ───────────────────────────────────────
  const pushFix = async (latitude, longitude, speed_kmh = null) => {
    const entry = {
      latitude:  Number(latitude),
      longitude: Number(longitude),
      speed_kmh,
      timestamp: new Date().toISOString(),
    };
    setLastPos(entry);
    setTrail(prev => {
      const next = [...prev, [Number(latitude), Number(longitude)]];
      return next.length > TRAIL_MAX ? next.slice(next.length - TRAIL_MAX) : next;
    });
    setLog(prev => [entry, ...prev.slice(0, 49)]);
    setPushError('');
    try {
      await driverPushGPS({ latitude, longitude, speed_kmh });
    } catch (err) {
      setPushError('Server push failed: ' + err.message);
    }
  };

  // ── Real geolocation tracking ────────────────────────────────────────
  const startRealTracking = () => {
    setError(''); setTracking(true); setSimMode(false); setLog([]); setTrail([]);
    watchRef.current = navigator.geolocation.watchPosition(
      pos => {
        const { latitude, longitude, speed } = pos.coords;
        const speed_kmh = speed != null ? Math.round(speed * 3.6) : null;
        posRef.current = { lat: latitude, lng: longitude };
        pushFix(latitude, longitude, speed_kmh);
      },
      err => {
        setError(`GPS error: ${err.message}. Switching to simulation mode.`);
        stopTracking();
        startSimTracking(posRef.current.lat, posRef.current.lng);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
  };

  // ── Simulated tracking ────────────────────────────────────────────────
  const startSimTracking = (startLat, startLng) => {
    const lat0 = startLat != null ? startLat : (parseFloat(simLat) || GHANA_CENTER.lat);
    const lng0 = startLng != null ? startLng : (parseFloat(simLng) || GHANA_CENTER.lng);
    setError(''); setTracking(true); setSimMode(true); setLog([]); setTrail([]);
    posRef.current = { lat: lat0, lng: lng0 };
    pushFix(lat0, lng0, 0);
    simRef.current = setInterval(() => {
      posRef.current.lat += (Math.random() - 0.5) * 0.0015;
      posRef.current.lng += (Math.random() - 0.5) * 0.0015;
      const speed_kmh = Math.round(15 + Math.random() * 50);
      setSimLat(posRef.current.lat.toFixed(6));
      setSimLng(posRef.current.lng.toFixed(6));
      pushFix(posRef.current.lat, posRef.current.lng, speed_kmh);
    }, 3000);
  };

  const stopTracking = () => {
    setTracking(false); setSimMode(false);
    if (watchRef.current != null) {
      navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
    }
    if (simRef.current) { clearInterval(simRef.current); simRef.current = null; }
  };

  useEffect(() => () => stopTracking(), []);

  const handleStart = () => {
    if (geoAvailable) startRealTracking();
    else startSimTracking();
  };

  // Handle picking a start location from the mini map
  const handleStartMapPick = (lat, lng) => {
    setStartMarker([lat, lng]);
    setSimLat(lat.toFixed(6));
    setSimLng(lng.toFixed(6));
  };

  const handleSimLatInput = (v) => {
    setSimLat(v);
    const lat = parseFloat(v), lng = parseFloat(simLng);
    if (!isNaN(lat) && !isNaN(lng)) setStartMarker([lat, lng]);
  };
  const handleSimLngInput = (v) => {
    setSimLng(v);
    const lat = parseFloat(simLat), lng = parseFloat(v);
    if (!isNaN(lat) && !isNaN(lng)) setStartMarker([lat, lng]);
  };

  const markerPos = lastPos ? [lastPos.latitude, lastPos.longitude] : null;
  const mapCenter = markerPos || [GHANA_CENTER.lat, GHANA_CENTER.lng];
  const startMapCenter = startMarker || [GHANA_CENTER.lat, GHANA_CENTER.lng];

  return (
    <div>
      {/* ── Header ─────────────────────────────────────────────── */}
      <div className="page-header">
        <div className="page-header-left">
          <h1>GPS Tracker</h1>
          <p>Broadcast your live location to the dispatch centre</p>
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          {tracking ? (
            <>
              <span style={{ width:10, height:10, borderRadius:'50%', background:'#10b981',
                display:'inline-block', animation:'gps-pulse 1.4s infinite' }} />
              <span style={{ color:'#10b981', fontWeight:700, fontSize:13 }}>
                {simMode ? 'SIMULATING' : 'LIVE'}
              </span>
              <button onClick={stopTracking}
                style={{ background:'#ef4444', color:'#fff', border:'none',
                  borderRadius:6, padding:'6px 16px', cursor:'pointer', fontWeight:600, marginLeft:6 }}>
                Stop
              </button>
            </>
          ) : (
            <button onClick={handleStart}
              style={{ background:'#3b82f6', color:'#fff', border:'none',
                borderRadius:6, padding:'8px 20px', cursor:'pointer', fontWeight:600, fontSize:14 }}>
              {geoAvailable ? '▶ Start Transmitting' : '▶ Start Demo Simulation'}
            </button>
          )}
        </div>
      </div>

      {/* ── Notices ─────────────────────────────────────────────── */}
      {error     && <div className="alert alert-error mb-4">{error}</div>}
      {pushError && <div style={{ background:'#fef2f2', border:'1px solid #fecaca', borderRadius:8,
        padding:'8px 14px', fontSize:12, color:'#dc2626', marginBottom:12 }}>{pushError}</div>}

      {!geoAvailable && !tracking && (
        <div style={{ background:'#fefce8', border:'1px solid #fde68a', borderRadius:8,
          padding:'10px 16px', fontSize:12, color:'#92400e', marginBottom:16 }}>
          ⚠️ Real GPS is not available in this environment.
          Clicking <strong>Start Demo Simulation</strong> will move the vehicle automatically
          so you can still demonstrate live tracking to your lecturer.
        </div>
      )}

      {/* ── Live Map ─────────────────────────────────────────────── */}
      <div className="card" style={{ marginBottom:16 }}>
        <div className="card-header" style={{ display:'flex', justifyContent:'space-between', alignItems:'center' }}>
          <h3>🗺️ Live Vehicle Map</h3>
          <div style={{ display:'flex', gap:8, alignItems:'center' }}>
            {trail.length > 1 && (
              <span style={{ fontSize:11, color:'#64748b' }}>
                Trail: {trail.length} points
              </span>
            )}
            <label style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, cursor:'pointer', fontWeight:500 }}>
              <input type="checkbox" checked={follow} onChange={e => setFollow(e.target.checked)} />
              Auto-follow
            </label>
          </div>
        </div>
        <div style={{ borderRadius:'0 0 8px 8px', overflow:'hidden' }}>
          <MapContainer center={mapCenter} zoom={14}
            style={{ height:420, width:'100%' }}>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapFollower position={markerPos} follow={follow} />

            {/* Breadcrumb trail */}
            {trail.length > 1 && (
              <Polyline
                positions={trail}
                pathOptions={{ color: simMode ? '#f59e0b' : '#3b82f6', weight: 3, opacity: 0.7 }}
              />
            )}

            {/* Vehicle marker */}
            {markerPos && (
              <Marker position={markerPos} icon={AMBULANCE_ICON} />
            )}
          </MapContainer>
        </div>

        {/* Map legend */}
        <div style={{ padding:'8px 16px', display:'flex', gap:20, fontSize:11, color:'#64748b', borderTop:'1px solid #f1f5f9' }}>
          <span style={{ display:'flex', alignItems:'center', gap:5 }}>
            <span style={{ width:20, height:3, background: simMode ? '#f59e0b' : '#3b82f6', display:'inline-block', borderRadius:2 }} />
            Route trail
          </span>
          <span style={{ display:'flex', alignItems:'center', gap:5 }}>
            📍 Current position
          </span>
          {lastPos && (
            <span style={{ marginLeft:'auto', fontFamily:'monospace', fontWeight:600, color:'#3b82f6' }}>
              {Number(lastPos.latitude).toFixed(5)}, {Number(lastPos.longitude).toFixed(5)}
              {lastPos.speed_kmh != null && ` · ${lastPos.speed_kmh} km/h`}
            </span>
          )}
        </div>
      </div>

      <div className="grid-2">
        {/* ── Control panel ──────────────────────────────────────── */}
        <div className="card">
          <div className="card-header"><h3>Tracker Controls</h3></div>
          <div className="card-body">
            {!geoAvailable && !tracking && (
              <div style={{ marginBottom:16 }}>
                <div style={{ fontSize:12, fontWeight:600, color:'#64748b', marginBottom:8 }}>
                  📍 Pick a starting location for simulation:
                </div>

                {/* Mini map to pick starting coordinates */}
                <div style={{ borderRadius:8, overflow:'hidden', border: startMarker ? '2px solid #22c55e' : '2px solid #e2e8f0', position:'relative', marginBottom:8 }}>
                  <MapContainer center={startMapCenter} zoom={13}
                    style={{ height:200, width:'100%', cursor:'crosshair' }}>
                    <TileLayer
                      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    <StartMapClickHandler onPick={handleStartMapPick} />
                    {startMarker && <Marker position={startMarker} />}
                  </MapContainer>
                  {!startMarker && (
                    <div style={{
                      position:'absolute', top:'50%', left:'50%',
                      transform:'translate(-50%,-50%)',
                      background:'rgba(0,0,0,0.55)', color:'#fff',
                      padding:'6px 12px', borderRadius:6,
                      fontSize:12, fontWeight:600, pointerEvents:'none',
                      zIndex:1000, textAlign:'center',
                    }}>
                      🖱️ Click to set start location
                    </div>
                  )}
                </div>

                {startMarker && (
                  <div style={{ display:'flex', gap:8, alignItems:'center', marginBottom:8, fontSize:12, color:'#16a34a', fontWeight:600 }}>
                    ✅ Start location set
                    <button type="button"
                      onClick={() => { setStartMarker(null); setSimLat(String(GHANA_CENTER.lat)); setSimLng(String(GHANA_CENTER.lng)); }}
                      style={{ fontSize:11, color:'#ef4444', background:'none', border:'none', cursor:'pointer', textDecoration:'underline', padding:0 }}>
                      Reset
                    </button>
                  </div>
                )}

                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label" style={{ fontSize:11 }}>Latitude</label>
                    <input className="form-control" style={{ fontSize:12 }}
                      value={simLat} onChange={e => handleSimLatInput(e.target.value)} placeholder="5.6037" />
                  </div>
                  <div className="form-group">
                    <label className="form-label" style={{ fontSize:11 }}>Longitude</label>
                    <input className="form-control" style={{ fontSize:12 }}
                      value={simLng} onChange={e => handleSimLngInput(e.target.value)} placeholder="-0.1870" />
                  </div>
                </div>
                <div style={{ fontSize:11, color:'#94a3b8', marginTop:4 }}>
                  Default: Accra, Ghana. Click the map or type to change start location.
                </div>
              </div>
            )}

            {lastPos ? (
              <div style={{ padding:16, background: simMode ? '#fefce8' : '#f0fdf4',
                borderRadius:8, border:`1px solid ${simMode ? '#fde68a' : '#bbf7d0'}` }}>
                <div style={{ fontSize:11, fontWeight:700, color: simMode ? '#92400e' : '#16a34a', marginBottom:10, letterSpacing:'0.05em' }}>
                  {simMode ? '🔄 SIMULATED POSITION' : '📍 LIVE POSITION'}
                </div>
                <div style={{ fontFamily:'monospace', fontSize:18, fontWeight:700, color: simMode ? '#78350f' : '#15803d' }}>
                  {Number(lastPos.latitude).toFixed(6)}
                </div>
                <div style={{ fontFamily:'monospace', fontSize:18, fontWeight:700, color: simMode ? '#78350f' : '#15803d' }}>
                  {Number(lastPos.longitude).toFixed(6)}
                </div>
                {lastPos.speed_kmh != null && (
                  <div style={{ fontSize:13, color: simMode ? '#92400e' : '#16a34a', marginTop:8, fontWeight:500 }}>
                    🚀 {lastPos.speed_kmh} km/h
                  </div>
                )}
                <div style={{ fontSize:11, color:'#94a3b8', marginTop:6 }}>
                  Last update: {new Date(lastPos.timestamp).toLocaleTimeString()}
                </div>
              </div>
            ) : (
              <div style={{ padding:16, background:'#f8fafc', borderRadius:8, border:'1px solid #e2e8f0',
                fontSize:13, color:'#64748b', textAlign:'center' }}>
                {tracking ? 'Acquiring position…' : `Press ▶ to begin.`}
              </div>
            )}

            <div style={{ marginTop:16, display:'flex', alignItems:'center', gap:8 }}>
              <span style={{ width:8, height:8, borderRadius:'50%',
                background: tracking ? '#10b981' : '#94a3b8', display:'inline-block' }} />
              <span style={{ fontSize:12, color: tracking ? '#10b981' : '#94a3b8', fontWeight:600 }}>
                {tracking
                  ? (simMode ? 'Simulating — dispatch can see this vehicle' : 'Broadcasting — dispatch can see your live location')
                  : 'Offline — not transmitting'}
              </span>
            </div>
          </div>
        </div>

        {/* ── Location log ───────────────────────────────────────── */}
        <div className="card" style={{ display:'flex', flexDirection:'column' }}>
          <div className="card-header">
            <h3>Location Log</h3>
            {tracking && (
              <span style={{ fontSize:11, color:'#10b981', fontWeight:600 }}>
                ● {simMode ? 'SIMULATING' : 'BROADCASTING'} · {log.length} fixes sent
              </span>
            )}
          </div>
          <div style={{ flex:1, overflowY:'auto', maxHeight:320, padding:'0 16px' }}>
            {log.length === 0 ? (
              <div style={{ padding:'20px 0', color:'#94a3b8', fontSize:13, textAlign:'center' }}>
                Updates will appear here once you start.
              </div>
            ) : log.map((entry, i) => (
              <div key={i} style={{ padding:'8px 0', borderBottom:'1px solid #f1f5f9',
                opacity: i === 0 ? 1 : Math.max(0.4, 1 - i * 0.04) }}>
                <div style={{ fontFamily:'monospace', fontSize:12, color:'#3b82f6', fontWeight:600 }}>
                  {Number(entry.latitude).toFixed(6)}, {Number(entry.longitude).toFixed(6)}
                </div>
                <div style={{ fontSize:11, color:'#94a3b8', marginTop:2 }}>
                  {entry.speed_kmh != null ? `${entry.speed_kmh} km/h · ` : ''}
                  {new Date(entry.timestamp).toLocaleTimeString()}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <style>{`
        @keyframes gps-pulse {
          0%,100% { opacity:1; transform:scale(1); }
          50%      { opacity:0.3; transform:scale(1.5); }
        }
        .ambulance-marker { filter: hue-rotate(140deg); }
      `}</style>
    </div>
  );
}
