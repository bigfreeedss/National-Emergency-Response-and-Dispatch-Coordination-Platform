import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { authRegister, authLogin } from '../services/api';

export default function Setup() {
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [error,   setError]   = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate  = useNavigate();
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm) {
      setError('Passwords do not match');
      return;
    }
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    setLoading(true);
    try {
      await authRegister({
        name:     form.name,
        email:    form.email,
        password: form.password,
        role:     'system_admin',
      });
      // Auto login after registration
      const data = await authLogin(form.email, form.password);
      login(data.accessToken, data.user);
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', background: '#f1f5f9',
    }}>
      <div style={{ width: '100%', maxWidth: 440, padding: 24 }}>

        {/* header */}
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{
            width: 52, height: 52, background: '#ef4444', borderRadius: 12,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 24, margin: '0 auto 16px',
          }}>🚨</div>
          <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 6 }}>
            Emergency Response Platform
          </h1>
          <p style={{ color: '#64748b', fontSize: 13 }}>
            Ghana National Emergency Coordination System
          </p>
        </div>

        {/* setup card */}
        <div className="card" style={{ padding: 28 }}>
          <div style={{
            background: '#eff6ff', border: '1px solid #bfdbfe',
            borderRadius: 8, padding: '10px 14px', marginBottom: 20,
          }}>
            <p style={{ fontSize: 13, color: '#1d4ed8', fontWeight: 500, marginBottom: 2 }}>
              First-time setup
            </p>
            <p style={{ fontSize: 12, color: '#3b82f6' }}>
              No administrator account exists yet. Create the first system admin account to get started.
            </p>
          </div>

          <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 20 }}>
            Create System Administrator
          </h2>

          {error && <div className="alert alert-error mb-4">{error}</div>}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-group">
              <label className="form-label">Full Name *</label>
              <input
                className="form-control" required
                placeholder="Kwame Asante"
                value={form.name}
                onChange={e => set('name', e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Email Address *</label>
              <input
                className="form-control" type="email" required
                placeholder="admin@emergency.gh"
                value={form.email}
                onChange={e => set('email', e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Password *</label>
              <input
                className="form-control" type="password" required
                placeholder="Minimum 8 characters"
                value={form.password}
                onChange={e => set('password', e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Confirm Password *</label>
              <input
                className="form-control" type="password" required
                placeholder="Re-enter your password"
                value={form.confirm}
                onChange={e => set('confirm', e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading}
              style={{ justifyContent: 'center', padding: 10, marginTop: 4 }}
            >
              {loading ? 'Creating account...' : 'Create Admin Account'}
            </button>
          </form>
        </div>

        <p style={{ textAlign: 'center', color: '#94a3b8', fontSize: 12, marginTop: 20 }}>
          This page will not appear again once an admin account is created
        </p>
      </div>
    </div>
  );
}
