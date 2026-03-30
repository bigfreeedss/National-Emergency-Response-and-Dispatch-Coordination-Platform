import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Sidebar    from './components/Sidebar';
import Login      from './pages/Login';
import Dashboard  from './pages/Dashboard';
import Incidents  from './pages/Incidents';
import Dispatch   from './pages/Dispatch';
import Responders from './pages/Responders';
import Analytics  from './pages/Analytics';
import Users      from './pages/Users';
import Setup      from './pages/Setup';
import GpsTracker from './pages/GpsTracker';

function AppLayout() {
  return (
    <div className="app-shell">
      <Sidebar />
      <div className="main-area">
        <div className="page-body">
          <Outlet />
        </div>
      </div>
    </div>
  );
}

function RequireAuth() {
  const { user, loading } = useAuth();
  if (loading) return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'100vh', color:'#94a3b8' }}>
      Loading...
    </div>
  );
  return user ? <AppLayout /> : <Navigate to="/login" replace />;
}

// Guard: only these roles can access this route
function RoleGuard({ roles, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login"  element={<Login />} />
          <Route path="/setup"  element={<Setup />} />
          <Route element={<RequireAuth />}>
            {/* All authenticated roles see the dashboard */}
            <Route path="/dashboard"  element={<Dashboard />} />

            {/* Incident logging + management — system_admin only (receives citizen calls) */}
            <Route path="/incidents"  element={
              <RoleGuard roles={['system_admin']}>
                <Incidents />
              </RoleGuard>
            } />

            {/* Live dispatch map — everyone except ambulance drivers (they use GpsTracker) */}
            <Route path="/dispatch"   element={
              <RoleGuard roles={['system_admin','hospital_admin','police_admin','fire_admin']}>
                <Dispatch />
              </RoleGuard>
            } />

            {/* Responder management — admins manage their own type */}
            <Route path="/responders" element={
              <RoleGuard roles={['system_admin','hospital_admin','police_admin','fire_admin']}>
                <Responders />
              </RoleGuard>
            } />

            {/* Analytics — admin roles */}
            <Route path="/analytics"  element={
              <RoleGuard roles={['system_admin','hospital_admin','police_admin','fire_admin']}>
                <Analytics />
              </RoleGuard>
            } />

            {/* User management — system_admin and hospital_admin (to manage drivers) */}
            <Route path="/users"      element={
              <RoleGuard roles={['system_admin','hospital_admin']}>
                <Users />
              </RoleGuard>
            } />

            {/* GPS tracker — ambulance_driver interface only */}
            <Route path="/tracker"    element={
              <RoleGuard roles={['ambulance_driver']}>
                <GpsTracker />
              </RoleGuard>
            } />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
