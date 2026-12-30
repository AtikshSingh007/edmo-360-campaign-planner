'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { AlertCircle, Lock, LogIn } from 'lucide-react';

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
    <div className="app-shell" style={{ maxWidth: 460, paddingTop: 72 }}>
      <div className="card">
        <div className="brand" style={{ marginBottom: 20 }}>
          <div className="brand-mark">CU</div>
          <div>
            <div className="brand-title">EDMO 360 Campaign Planner</div>
            <div className="brand-subtitle">Connected University · Sign In</div>
          </div>
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: 16 }}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>{error}</div>
          </div>
        )}

        {oidcEnabled && (
          <div style={{ marginBottom: allowDemoLogin ? 20 : 0 }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleOidcSignIn}
              disabled={busy}
            >
              <Lock size={15} />
              Sign in with Connected University SSO
            </button>
          </div>
        )}

        {allowDemoLogin ? (
          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 14 }}>
            <div className="field">
              <label className="label" htmlFor="login-email">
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
              <label className="label" htmlFor="login-password">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
                disabled={busy}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', justifyContent: 'center', marginTop: 4 }}
              disabled={busy}
            >
              <LogIn size={15} />
              {busy ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        ) : (
          !oidcEnabled && (
            <p className="card-subtitle">
              Demo login is disabled. Configure OpenID Connect or enable demo login for local development.
            </p>
          )
        )}
      </div>
    </div>
  );
}
