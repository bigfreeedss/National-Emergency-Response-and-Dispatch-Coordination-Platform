import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useAuth } from '../context/AuthContext';
import { responderList, responderCreate, responderUpdate, responderSetAvailability, responderSetCapacity, vehicleList, vehicleRegister } from '../services/api';

// Fix Leaflet default icon paths broken by webpack
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const ALL_TYPES = ['ambulance','police_station','fire_station'];
const REGIONS   = ['Greater Accra','Ashanti','Western','Central','Eastern','Volta','Northern','Upper East','Upper West','Bono'];
const ICON      = { ambulance:'🚑', police_station:'🚔', fire_station:'🚒' };
const ACCRA     = [5.6037, -0.1870];

const ROLE_TYPES = {
  system_admin:  ALL_TYPES,
  hospital_admin:['ambulance'],
  police_admin:  ['police_station'],
  fire_admin:    ['fire_station'],
};

const ROLE_LABELS = {
  system_admin:  'Responders',
  hospital_admin:'Hospitals & Ambulances',
  police_admin:  'Police Stations',
  fire_admin:    'Fire Stations',
};

const ROLE_SUB = {
  system_admin:  'Manage all responder units across all services',
  hospital_admin:'Update ambulance availability and hospital bed capacity',
  police_admin:  'Manage police station information and availability',
  fire_admin:    'Manage fire station information and availability',
};

function MapClickHandler({ onPick }) {
  useMapEvents({ click(e) { onPick(e.latlng.lat, e.latlng.lng); } });
  return null;
}

function ResponderForm({ initial, onClose, onDone, title, allowedTypes }) {
  const [form, setForm] = useState(initial || {
    name:'', type: allowedTypes[0] || 'ambulance', latitude:'', longitude:'',
    region:'Greater Accra', hospital_bed_capacity:''
  });
  const [markerPos, setMarkerPos] = useState(
    initial?.latitude && initial?.longitude
      ? [parseFloat(initial.latitude), parseFloat(initial.longitude)]
      : null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const set = (k,v) => setForm(f => ({ ...f, [k]:v }));

  const handleMapPick = (lat, lng) => {
    setMarkerPos([lat, lng]);
    setForm(f => ({ ...f, latitude: lat.toFixed(6), longitude: lng.toFixed(6) }));
  };

  const handleLatInput = (v) => {
    set('latitude', v);
    const lat = parseFloat(v), lng = parseFloat(form.longitude);
    if (!isNaN(lat) && !isNaN(lng)) setMarkerPos([lat, lng]);
  };
  const handleLngInput = (v) => {
    set('longitude', v);
    const lat = parseFloat(form.latitude), lng = parseFloat(v);
    if (!isNaN(lat) && !isNaN(lng)) setMarkerPos([lat, lng]);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.latitude || !form.longitude) {
      setError('Please click a location on the map or enter coordinates manually.');
      return;
    }
    setError(''); setLoading(true);
    try {
      const body = {
        ...form,
        latitude: parseFloat(form.latitude),
        longitude: parseFloat(form.longitude),
        hospital_bed_capacity: form.hospital_bed_capacity ? parseInt(form.hospital_bed_capacity) : 0,
      };
      if (initial?.responder_id) await responderUpdate(initial.responder_id, body);
      else await responderCreate(body);
      onDone();
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  const mapCenter = markerPos || ACCRA;

  return (
    <div className="modal-overlay" onClick={e => e.target===e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth:680, width:'95vw' }}>
        <div className="modal-header">
          <h2>{title}</h2>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <form onSubmit={submit}>
          <div className="modal-body" style={{ padding:'16px 20px' }}>
            {error && <div className="alert alert-error">{error}</div>}

            <div className="form-group">
              <label className="form-label">Station / Unit Name *</label>
              <input className="form-control" required value={form.name}
                onChange={e=>set('name',e.target.value)} placeholder="Accra Central Hospital" />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Type *</label>
                <select className="form-control" value={form.type} onChange={e=>set('type',e.target.value)}>
                  {allowedTypes.map(t=><option key={t} value={t}>{t.replace(/_/g,' ')}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Region *</label>
                <select className="form-control" value={form.region} onChange={e=>set('region',e.target.value)}>
                  {REGIONS.map(r=><option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" style={{ marginBottom:6 }}>
                📍 Station Location *
                <span style={{ fontWeight:400, color:'#64748b', marginLeft:6 }}>
                  — click the map to pin the exact location
                </span>
              </label>
              <div style={{ borderRadius:8, overflow:'hidden', border: markerPos ? '2px solid #22c55e' : '2px solid #e2e8f0', position:'relative' }}>
                <MapContainer center={mapCenter} zoom={13}
                  style={{ height:260, width:'100%', cursor:'crosshair' }}>
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <MapClickHandler onPick={handleMapPick} />
                  {markerPos && <Marker position={markerPos} />}
                </MapContainer>
                {!markerPos && (
                  <div style={{
                    position:'absolute', top:'50%', left:'50%',
                    transform:'translate(-50%,-50%)',
                    background:'rgba(0,0,0,0.55)', color:'#fff',
                    padding:'8px 16px', borderRadius:6,
                    fontSize:13, fontWeight:600, pointerEvents:'none',
                    zIndex:1000, textAlign:'center',
                  }}>
                    🖱️ Click anywhere to drop a pin
                  </div>
                )}
              </div>
              {markerPos && (
                <div style={{ display:'flex', gap:8, alignItems:'center', marginTop:6, fontSize:12, color:'#16a34a', fontWeight:600 }}>
                  ✅ Location pinned
                  <button type="button"
                    onClick={() => { setMarkerPos(null); set('latitude',''); set('longitude',''); }}
                    style={{ fontSize:11, color:'#ef4444', background:'none', border:'none', cursor:'pointer', textDecoration:'underline', padding:0 }}>
                    Clear
                  </button>
                </div>
              )}
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label" style={{ fontSize:11, color:'#64748b' }}>Latitude (auto-filled by map)</label>
                <input className="form-control" required type="number" step="any"
                  value={form.latitude} onChange={e => handleLatInput(e.target.value)}
                  placeholder="5.5502" style={{ fontSize:12 }} />
              </div>
              <div className="form-group">
                <label className="form-label" style={{ fontSize:11, color:'#64748b' }}>Longitude (auto-filled by map)</label>
                <input className="form-control" required type="number" step="any"
                  value={form.longitude} onChange={e => handleLngInput(e.target.value)}
                  placeholder="-0.2174" style={{ fontSize:12 }} />
              </div>
            </div>

            {form.type === 'ambulance' && (
              <div className="form-group" style={{ marginTop:4 }}>
                <label className="form-label">Hospital Bed Capacity</label>
                <input className="form-control" type="number" value={form.hospital_bed_capacity}
                  onChange={e=>set('hospital_bed_capacity',e.target.value)} placeholder="50" />
              </div>
            )}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Saving...' : initial?.responder_id ? 'Save Changes' : 'Add Responder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CapacityModal({ responder, onClose, onDone }) {
  const [capacity, setCapacity] = useState(responder.hospital_bed_capacity || 0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault(); setError(''); setLoading(true);
    try { await responderSetCapacity(responder.responder_id, parseInt(capacity)); onDone(); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target===e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth:360 }}>
        <div className="modal-header">
          <h2>Update Bed Capacity</h2>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <form onSubmit={submit}>
          <div className="modal-body">
            {error && <div className="alert alert-error">{error}</div>}
            <p style={{ fontSize:13, color:'#64748b', marginBottom:12 }}>{responder.name}</p>
            <div className="form-group">
              <label className="form-label">Available Bed Capacity</label>
              <input className="form-control" type="number" min="0" required
                value={capacity} onChange={e=>setCapacity(e.target.value)} />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Saving...' : 'Update Capacity'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function VehicleModal({ onClose, onDone }) {
  const [form, setForm] = useState({ plate_number:'', vehicle_type:'ambulance', driver_user_id:'' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const set = (k,v) => setForm(f=>({...f,[k]:v}));

  const submit = async (e) => {
    e.preventDefault(); setError(''); setLoading(true);
    try {
      await vehicleRegister({
        plate_number:   form.plate_number,
        vehicle_type:   form.vehicle_type,
        driver_user_id: form.driver_user_id || undefined,
      });
      onDone();
    } catch(err) { setError(err.message); }
    finally { setLoading(false); }
  };

  return (
    <div className="modal-overlay" onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div className="modal" style={{ maxWidth:420 }}>
        <div className="modal-header">
          <h2>Register Vehicle</h2>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <form onSubmit={submit}>
          <div className="modal-body">
            {error && <div className="alert alert-error">{error}</div>}
            <div className="form-group">
              <label className="form-label">Plate Number *</label>
              <input className="form-control" required value={form.plate_number}
                onChange={e=>set('plate_number',e.target.value)} placeholder="GR-1234-22" />
            </div>
            <div className="form-group">
              <label className="form-label">Vehicle Type *</label>
              <select className="form-control" value={form.vehicle_type} onChange={e=>set('vehicle_type',e.target.value)}>
                <option value="ambulance">Ambulance</option>
                <option value="police_car">Police Car</option>
                <option value="fire_truck">Fire Truck</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Driver User ID <span style={{color:'#94a3b8',fontWeight:400}}>(optional — paste from Users page)</span></label>
              <input className="form-control" value={form.driver_user_id}
                onChange={e=>set('driver_user_id',e.target.value)} placeholder="UUID of assigned driver" />
            </div>
            <div style={{background:'#eff6ff',border:'1px solid #bfdbfe',borderRadius:8,padding:'10px 14px',fontSize:12,color:'#1e40af'}}>
              💡 If you leave Driver User ID blank, the ambulance driver can still use the GPS Tracker —
              the system will auto-link their account the first time they transmit.
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Registering...' : 'Register Vehicle'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Responders() {
  const { user } = useAuth();
  const allowedTypes = ROLE_TYPES[user?.role] || ALL_TYPES;

  const [responders,   setResponders]   = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [showAdd,      setShowAdd]      = useState(false);
  const [editing,      setEditing]      = useState(null);
  const [capacityFor,  setCapacityFor]  = useState(null);
  const [filterType,   setFilterType]   = useState('all');
  const [activeTab,    setActiveTab]    = useState('responders');
  const [vehicles,     setVehicles]     = useState([]);
  const [vLoading,     setVLoading]     = useState(false);
  const [showVehicle,  setShowVehicle]  = useState(false);

  const showVehicleTab = user?.role === 'system_admin' || user?.role === 'hospital_admin';

  const load = () => {
    setLoading(true);
    responderList().then(setResponders).catch(console.error).finally(()=>setLoading(false));
  };

  const loadVehicles = () => {
    setVLoading(true);
    vehicleList().then(setVehicles).catch(console.error).finally(()=>setVLoading(false));
  };

  useEffect(()=>{ load(); loadVehicles(); },[]);

  const toggleAvail = async (r) => {
    try { await responderSetAvailability(r.responder_id, !r.is_available); load(); }
    catch (err) { alert(err.message); }
  };

  const filtered = filterType === 'all'
    ? responders
    : responders.filter(r=>r.type===filterType);

  const availCount = responders.filter(r=>r.is_available).length;

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <h1>{ROLE_LABELS[user?.role] || 'Responders'}</h1>
          <p>{ROLE_SUB[user?.role] || ''} — {availCount} of {responders.length} available</p>
        </div>
        <div style={{ display:'flex', gap:8 }}>
          {activeTab === 'responders' && (
            <button className="btn btn-primary" onClick={()=>setShowAdd(true)}>+ Add Responder</button>
          )}
          {activeTab === 'vehicles' && showVehicleTab && (
            <button className="btn btn-primary" onClick={()=>setShowVehicle(true)}>+ Register Vehicle</button>
          )}
        </div>
      </div>

      <div className={`grid-${allowedTypes.length} mb-6`}>
        {allowedTypes.map(type => {
          const units = responders.filter(r=>r.type===type);
          const a = units.filter(r=>r.is_available).length;
          return (
            <div key={type} className="stat-card" style={{ display:'flex', alignItems:'center', gap:16 }}>
              <span style={{ fontSize:28 }}>{ICON[type]}</span>
              <div>
                <div className="stat-label" style={{ textTransform:'capitalize' }}>{type.replace(/_/g,' ')}</div>
                <div className="stat-value" style={{ fontSize:22, color: a>0?'#10b981':'#ef4444' }}>{a}/{units.length}</div>
                <div className="stat-sub">available</div>
              </div>
            </div>
          );
        })}
      </div>

      {showVehicleTab && (
        <div style={{ display:'flex', gap:4, marginBottom:16, borderBottom:'2px solid #e2e8f0', paddingBottom:0 }}>
          {[
            { key:'responders', label:'🛡 Responder Stations' },
            { key:'vehicles',   label:'🚑 Vehicles' },
          ].map(tab => (
            <button key={tab.key} onClick={()=>setActiveTab(tab.key)}
              style={{
                padding:'8px 20px', border:'none', background:'none', cursor:'pointer',
                fontWeight: activeTab===tab.key ? 700 : 400,
                color:      activeTab===tab.key ? '#3b82f6' : '#64748b',
                borderBottom: activeTab===tab.key ? '2px solid #3b82f6' : '2px solid transparent',
                marginBottom: -2, fontSize:13,
              }}>
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {activeTab === 'responders' && (<>
        {allowedTypes.length > 1 && (
          <div className="filter-bar">
            {['all',...allowedTypes].map(t=>(
              <button key={t} onClick={()=>setFilterType(t)}
                className={`btn btn-sm ${filterType===t?'btn-primary':'btn-ghost'}`}
                style={{textTransform:'capitalize'}}>
                {t.replace(/_/g,' ')}
              </button>
            ))}
          </div>
        )}

        <div className="card">
          {loading ? (
            <div className="empty-state">Loading...</div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">No responders found. Click + Add Responder to get started.</div>
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Unit</th><th>Type</th><th>Region</th><th>Coordinates</th>
                    {allowedTypes.includes('ambulance') && <th>Beds</th>}
                    <th>Status</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(r=>(
                    <tr key={r.responder_id}>
                      <td style={{ fontWeight:600, color:'#0f172a' }}>{ICON[r.type]} {r.name}</td>
                      <td style={{ textTransform:'capitalize' }}>{r.type.replace(/_/g,' ')}</td>
                      <td>{r.region}</td>
                      <td style={{ fontFamily:'monospace', fontSize:11 }}>
                        {parseFloat(r.latitude).toFixed(4)}, {parseFloat(r.longitude).toFixed(4)}
                      </td>
                      {allowedTypes.includes('ambulance') && (
                        <td>
                          {r.type === 'ambulance' ? (
                            <span style={{ fontWeight:600, color: r.hospital_bed_capacity > 0 ? '#10b981' : '#ef4444' }}>
                              {r.hospital_bed_capacity}
                            </span>
                          ) : '—'}
                        </td>
                      )}
                      <td>
                        <span className={`badge ${r.is_available?'badge-available':'badge-busy'}`}>
                          {r.is_available ? 'Available' : 'Busy'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
                          <button onClick={()=>setEditing({ responder_id:r.responder_id, name:r.name, type:r.type, latitude:r.latitude, longitude:r.longitude, region:r.region, hospital_bed_capacity:r.hospital_bed_capacity })}
                            className="btn btn-sm btn-secondary">Edit</button>
                          <button onClick={()=>toggleAvail(r)} className="btn btn-sm btn-ghost">
                            {r.is_available ? 'Mark Busy' : 'Mark Available'}
                          </button>
                          {r.type === 'ambulance' && (user?.role === 'hospital_admin' || user?.role === 'system_admin') && (
                            <button onClick={()=>setCapacityFor(r)} className="btn btn-sm btn-ghost">
                              Update Beds
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </>)}

      {activeTab === 'vehicles' && showVehicleTab && (
        <div className="card">
          {vehicles.length === 0 && !vLoading && (
            <div style={{ background:'#eff6ff', border:'1px solid #bfdbfe', borderRadius:8,
                          padding:'14px 18px', margin:'16px', fontSize:13, color:'#1e40af' }}>
              <strong>No vehicles registered yet.</strong> Click <strong>+ Register Vehicle</strong> to add one.
              Ambulance drivers can also use the GPS Tracker without a pre-registered vehicle — the system
              will auto-create a record on their first transmission.
            </div>
          )}
          {vLoading ? (
            <div className="empty-state">Loading vehicles...</div>
          ) : vehicles.length > 0 && (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Plate</th><th>Type</th><th>Status</th>
                    <th>Driver Linked</th><th>Last Seen</th>
                  </tr>
                </thead>
                <tbody>
                  {vehicles.map(v=>(
                    <tr key={v.vehicle_id}>
                      <td style={{ fontWeight:700, color:'#0f172a' }}>
                        {v.vehicle_type==='ambulance' ? '🚑' : v.vehicle_type==='police_car' ? '🚔' : '🚒'} {v.plate_number}
                      </td>
                      <td style={{ textTransform:'capitalize' }}>{v.vehicle_type.replace(/_/g,' ')}</td>
                      <td>
                        <span style={{
                          padding:'3px 10px', borderRadius:20, fontSize:11, fontWeight:600,
                          background: v.status==='idle' ? '#f1f5f9' : v.status==='en_route' ? '#eff6ff' : '#f0fdf4',
                          color:      v.status==='idle' ? '#64748b' : v.status==='en_route' ? '#3b82f6'  : '#10b981',
                        }}>
                          {v.status}
                        </span>
                      </td>
                      <td style={{ fontSize:12 }}>
                        {v.driver_user_id
                          ? <span style={{ fontFamily:'monospace', fontSize:11, color:'#10b981' }}>✓ linked</span>
                          : <span style={{ color:'#94a3b8' }}>not linked</span>}
                      </td>
                      <td style={{ fontSize:12, color:'#94a3b8' }}>
                        {v.last_location_at
                          ? new Date(v.last_location_at).toLocaleString()
                          : 'Never'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {showAdd && (
        <ResponderForm title="Add Responder" allowedTypes={allowedTypes}
          onClose={()=>setShowAdd(false)} onDone={()=>{ setShowAdd(false); load(); }} />
      )}
      {editing && (
        <ResponderForm title="Edit Responder" initial={editing} allowedTypes={allowedTypes}
          onClose={()=>setEditing(null)} onDone={()=>{ setEditing(null); load(); }} />
      )}
      {capacityFor && (
        <CapacityModal responder={capacityFor}
          onClose={()=>setCapacityFor(null)} onDone={()=>{ setCapacityFor(null); load(); }} />
      )}
      {showVehicle && (
        <VehicleModal
          onClose={()=>setShowVehicle(false)}
          onDone={()=>{ setShowVehicle(false); loadVehicles(); }} />
      )}
    </div>
  );
}
