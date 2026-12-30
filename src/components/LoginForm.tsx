'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { AlertCircle, Eye, EyeOff, Lock, LogIn, ShieldCheck } from 'lucide-react';

export function LoginForm({
  allowDemoLogin,
  oidcEnabled,
}: {
  allowDemoLogin: boolean;
  oidcEnabled: boolean;
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? 'Sign in failed.');
        return;
      }
      router.replace('/');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleOidcSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      await signIn('oidc', { callbackUrl: '/' });
    } catch {
      setError('Could not initiate SSO sign in.');
      setBusy(false);
    }
  };

  return (
    <main className="login-page">
      <div className="login-card">
        <div className="login-header">
          <div className="login-brand-mark">CU</div>
          <h1 className="login-title">EDMO 360 Campaign Planner</h1>
          <p className="login-subtitle">Connected University · Admissions Marketing Portal</p>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 18 }}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>{error}</div>
          </div>
        )}

        {oidcEnabled && (
          <button
            type="button"
            className="btn btn-primary login-submit"
            onClick={handleOidcSignIn}
            disabled={busy}
          >
            <Lock size={15} />
            Sign in with Connected University SSO
          </button>
        )}

        {oidcEnabled && allowDemoLogin && (
          <div className="login-divider">or continue with email</div>
        )}

        {allowDemoLogin ? (
          <form onSubmit={handleSubmit} className="login-form">
            <div className="field">
              <label className="field-label" htmlFor="login-email">
                University Email
              </label>
              <input
                id="login-email"
                type="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@connected.example.edu"
                autoComplete="email"
                required
                disabled={busy}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="login-password">
                Password
              </label>
              <div className="login-password-wrap">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                  disabled={busy}
                />
                <button
                  type="button"
                  className="login-password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  disabled={busy}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className={`btn ${oidcEnabled ? 'btn-secondary' : 'btn-primary'} login-submit`}
              disabled={busy}
            >
              <LogIn size={15} />
              {busy ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        ) : (
          !oidcEnabled && (
            <div className="alert alert-info">
              <div>
                Demo login is disabled. Configure OpenID Connect or enable demo login for local
                development.
              </div>
            </div>
          )
        )}

        <div className="login-footer">
          <ShieldCheck size={14} />
          <span>Role-based access enforced for Marketing &amp; Admissions</span>
        </div>
      </div>
    </main>
  );
}
