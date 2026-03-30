import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { authLogin } from '../services/api';

export default function Login() {
  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [error,    setError]    = useState('');
  const [loading,  setLoading]  = useState(false);
  const [checking, setChecking] = useState(true);
  const { login } = useAuth();
  const navigate  = useNavigate();

  // Check if any users exist — if not, redirect to setup
  useEffect(() => {
    fetch('http://localhost:3001/auth/check-setup')
      .then(r => r.json())
      .then(data => { if (data.needsSetup) navigate('/setup'); })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, [navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await authLogin(email, password);
      login(data.accessToken, data.user);
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (checking) return null;

  return (
    <div style={{ minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center', background:'#f1f5f9' }}>
      <div style={{ width:'100%', maxWidth:400, padding:24 }}>
        <div style={{ textAlign:'center', marginBottom:32 }}>
          <div style={{ width:52, height:52, background:'#ef4444', borderRadius:12, display:'flex', alignItems:'center', justifyContent:'center', fontSize:24, margin:'0 auto 16px' }}>🚨</div>
          <h1 style={{ fontSize:22, fontWeight:700, marginBottom:6 }}>Emergency Response Platform</h1>
          <p style={{ color:'#64748b', fontSize:13 }}>Ghana National Emergency Coordination System</p>
        </div>
        <div className="card" style={{ padding:28 }}>
          <h2 style={{ fontSize:16, fontWeight:600, marginBottom:20 }}>Sign in to your account</h2>
          {error && <div className="alert alert-error mb-4">{error}</div>}
          <form onSubmit={handleSubmit} style={{ display:'flex', flexDirection:'column', gap:14 }}>
            <div className="form-group">
              <label className="form-label">Email address</label>
              <input className="form-control" type="email" required placeholder="admin@emergency.gh" value={email} onChange={e=>setEmail(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Password</label>
              <input className="form-control" type="password" required placeholder="••••••••" value={password} onChange={e=>setPassword(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary" disabled={loading} style={{ justifyContent:'center', padding:10, marginTop:4 }}>
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        </div>
        <p style={{ textAlign:'center', marginTop:16, fontSize:12, color:'#94a3b8' }}>
          First time?{' '}
          <Link to="/setup" style={{ color:'#3b82f6', textDecoration:'underline' }}>Create admin account</Link>
        </p>
      </div>
    </div>
  );
}
