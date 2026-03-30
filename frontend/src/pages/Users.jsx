import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { authUsers, authRegister } from '../services/api';

const ROLE_LABEL = {
  system_admin:     'System Admin',
  hospital_admin:   'Hospital Admin',
  police_admin:     'Police Admin',
  fire_admin:       'Fire Admin',
  ambulance_driver: 'Ambulance Driver',
};
const ROLE_COLOR = {
  system_admin:     '#ef4444',
  hospital_admin:   '#10b981',
  police_admin:     '#3b82f6',
  fire_admin:       '#f59e0b',
  ambulance_driver: '#8b5cf6',
};

// Which roles each actor can register
const CREATABLE_ROLES = {
  system_admin:   ['system_admin','hospital_admin','police_admin','fire_admin','ambulance_driver'],
  hospital_admin: ['ambulance_driver'],
};

function AddUserModal({ onClose, onDone, creatableRoles }) {
  const [form, setForm] = useState({ name:'', email:'', password:'', role: creatableRoles[0] || 'ambulance_driver', station_id:'' });
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState('');
  const set = (k,v) => setForm(f=>({...f,[k]:v}));

  const submit = async (e) => {
    e.preventDefault(); setError(''); setLoading(true);
    try { await authRegister(form); onDone(); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  return (
    <div className="modal-overlay" onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div className="modal">
        <div className="modal-header">
          <h2>Register New User</h2>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <form onSubmit={submit}>
          <div className="modal-body">
            {error && <div className="alert alert-error">{error}</div>}
            <div className="form-group">
              <label className="form-label">Full Name *</label>
              <input className="form-control" required value={form.name} onChange={e=>set('name',e.target.value)} placeholder="Kwame Asante" />
            </div>
            <div className="form-group">
              <label className="form-label">Email *</label>
              <input className="form-control" required type="email" value={form.email} onChange={e=>set('email',e.target.value)} placeholder="user@emergency.gh" />
            </div>
            <div className="form-group">
              <label className="form-label">Password *</label>
              <input className="form-control" required type="password" value={form.password} onChange={e=>set('password',e.target.value)} placeholder="••••••••" />
            </div>
            <div className="form-group">
              <label className="form-label">Role *</label>
              <select className="form-control" value={form.role} onChange={e=>set('role',e.target.value)}>
                {creatableRoles.map(r=><option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Station ID <span style={{ color:'#94a3b8', fontWeight:400 }}>(optional)</span></label>
              <input className="form-control" value={form.station_id} onChange={e=>set('station_id',e.target.value)} placeholder="UUID of their station/hospital" />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>{loading?'Registering...':'Register User'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Users() {
  const { user } = useAuth();
  const creatableRoles = CREATABLE_ROLES[user?.role] || [];

  const [users,     setUsers]     = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [showModal, setShowModal] = useState(false);

  const isHospitalAdmin = user?.role === 'hospital_admin';

  const load = () => {
    setLoading(true);
    authUsers().then(setUsers).catch(console.error).finally(()=>setLoading(false));
  };
  useEffect(()=>{ load(); },[]);

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <h1>{isHospitalAdmin ? 'Ambulance Drivers' : 'Users'}</h1>
          <p>
            {isHospitalAdmin
              ? 'Manage ambulance drivers assigned to your hospital'
              : 'Manage platform access, roles and staff accounts'}
          </p>
        </div>
        {creatableRoles.length > 0 && (
          <button className="btn btn-primary" onClick={()=>setShowModal(true)}>+ Register User</button>
        )}
      </div>

      <div className="card">
        {loading ? (
          <div className="empty-state">Loading users...</div>
        ) : users.length === 0 ? (
          <div className="empty-state">No users found</div>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Registered</th></tr>
              </thead>
              <tbody>
                {users.map(u=>(
                  <tr key={u.user_id}>
                    <td style={{ fontWeight:600, color:'#0f172a' }}>{u.name}</td>
                    <td>{u.email}</td>
                    <td>
                      <span style={{
                        padding:'3px 10px', borderRadius:20, fontSize:11, fontWeight:600,
                        background: `${ROLE_COLOR[u.role]}18`,
                        color: ROLE_COLOR[u.role],
                      }}>
                        {ROLE_LABEL[u.role]||u.role}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${u.is_active?'badge-available':'badge-busy'}`}>
                        {u.is_active?'Active':'Inactive'}
                      </span>
                    </td>
                    <td style={{ color:'#94a3b8' }}>{new Date(u.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <AddUserModal
          creatableRoles={creatableRoles}
          onClose={()=>setShowModal(false)}
          onDone={()=>{ setShowModal(false); load(); }}
        />
      )}
    </div>
  );
}
