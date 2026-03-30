import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { authLogout } from '../services/api';

const ROLE_LABEL = {
  system_admin:     'System Admin',
  hospital_admin:   'Hospital Admin',
  police_admin:     'Police Admin',
  fire_admin:       'Fire Admin',
  ambulance_driver: 'Ambulance Driver',
};

// Nav items per role — each role only sees what they need
const NAV_BY_ROLE = {
  system_admin: [
    { to: '/dashboard',  icon: '▦',  label: 'Dashboard' },
    { to: '/incidents',  icon: '⚡', label: 'Incidents' },
    { to: '/dispatch',   icon: '📍', label: 'Live Tracking' },
    { to: '/responders', icon: '🛡', label: 'Responders' },
    { to: '/analytics',  icon: '◈',  label: 'Analytics' },
    { to: '/users',      icon: '◎',  label: 'Users' },
  ],
  hospital_admin: [
    { to: '/dashboard',  icon: '▦',  label: 'Dashboard' },
    { to: '/responders', icon: '🚑', label: 'Ambulances & Hospitals' },
    { to: '/dispatch',   icon: '📍', label: 'Live Tracking' },
    { to: '/analytics',  icon: '◈',  label: 'Analytics' },
    { to: '/users',      icon: '◎',  label: 'Drivers' },
  ],
  police_admin: [
    { to: '/dashboard',  icon: '▦',  label: 'Dashboard' },
    { to: '/responders', icon: '🚔', label: 'Police Stations' },
    { to: '/dispatch',   icon: '📍', label: 'Live Tracking' },
    { to: '/analytics',  icon: '◈',  label: 'Analytics' },
  ],
  fire_admin: [
    { to: '/dashboard',  icon: '▦',  label: 'Dashboard' },
    { to: '/responders', icon: '🚒', label: 'Fire Stations' },
    { to: '/dispatch',   icon: '📍', label: 'Live Tracking' },
    { to: '/analytics',  icon: '◈',  label: 'Analytics' },
  ],
  ambulance_driver: [
    { to: '/dashboard',  icon: '▦',  label: 'Dashboard' },
    { to: '/tracker',    icon: '📡', label: 'GPS Tracker' },
  ],
};

export default function Sidebar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try { await authLogout(); } catch (_) {}
    logout();
    navigate('/login');
  };

  const navItems = NAV_BY_ROLE[user?.role] || [];

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <div className="sidebar-logo-icon">🚨</div>
        <div className="sidebar-logo-text">
          <strong>EMERGENCY</strong>
          <span>RESPONSE PLATFORM</span>
        </div>
      </div>

      <nav className="sidebar-nav">
        {navItems.map(({ to, icon, label }) => (
          <NavLink
            key={to} to={to}
            className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
          >
            <span className="icon">{icon}</span>
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-user-name">{user?.name}</div>
        <div className="sidebar-user-role">{ROLE_LABEL[user?.role] || user?.role}</div>
        <button
          onClick={handleLogout}
          className="btn btn-ghost"
          style={{ width:'100%', marginTop:10, justifyContent:'center', color:'#94a3b8', borderColor:'rgba(255,255,255,0.1)', fontSize:12 }}
        >
          Sign out
        </button>
      </div>
    </aside>
  );
}
