import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, User, AlertCircle, Sparkles, ChevronDown } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { Button, Card, Field, inputClass } from '../components/ui';
import { ApiError } from '../lib/api';
import { BrandMark } from '../components/BrandMark';

export default function Login() {
  const { session, profile, loading, login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showDemo, setShowDemo] = useState(false);

  if (!loading && session && profile) {
    return <Navigate to={profile.role === 'admin' ? '/admin' : '/trainee'} replace />;
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!username.trim()) {
      setError('Please enter your username.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    setBusy(true);
    try {
      await login(username.trim(), password, remember);
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError(err instanceof Error ? err.message : 'Could not sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <BrandMark className="h-16 w-16" />
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50">
            Online Internship Program
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Sign in with the username and password from your Admin Officer
          </p>
        </div>

        <Card className="p-6">
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            <Field label="Username" required>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  className={`${inputClass} pl-11`}
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="e.g. ali"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>
            </Field>

            <Field label="Password" required>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  className={`${inputClass} pl-11 pr-12`}
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Your password"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </Field>

            <label className="flex cursor-pointer items-center gap-3 rounded-xl px-1 py-1">
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
                className="h-5 w-5 rounded-md border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Remember me on this device
              </span>
            </label>

            <Button type="submit" size="lg" block loading={busy}>
              Sign in
            </Button>
          </form>

          <p className="mt-5 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            No account? Your Admin Officer creates every trainee account. Ask them for your
            username and password.
          </p>
        </Card>

        {import.meta.env.DEV ? (
          <div className="mt-4">
            <button
              type="button"
              onClick={() => setShowDemo((v) => !v)}
              className="mx-auto flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Demo accounts for this preview
              <ChevronDown className={`h-3.5 w-3.5 transition ${showDemo ? 'rotate-180' : ''}`} />
            </button>
            {showDemo ? (
              <div className="mt-2 rounded-2xl border border-slate-200 bg-white/70 p-4 text-xs dark:border-slate-800 dark:bg-slate-900/60">
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      setUsername('admin');
                      setPassword('admin12345');
                    }}
                    className="rounded-xl border border-slate-200 p-3 text-left hover:border-teal-400 dark:border-slate-700"
                  >
                    <p className="font-bold text-slate-800 dark:text-slate-100">Admin Officer</p>
                    <p className="font-mono text-slate-500">admin / admin12345</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUsername('ali');
                      setPassword('trainee123');
                    }}
                    className="rounded-xl border border-slate-200 p-3 text-left hover:border-teal-400 dark:border-slate-700"
                  >
                    <p className="font-bold text-slate-800 dark:text-slate-100">Trainee</p>
                    <p className="font-mono text-slate-500">ali / trainee123</p>
                  </button>
                </div>
                <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
                  Tap a card to fill the form. Other sample trainees: sara, hamza (same password).
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
